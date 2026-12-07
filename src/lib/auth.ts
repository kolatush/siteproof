import { createHash, randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { INSPECTOR_IDLE_SECONDS, LOCK_MINUTES, LOGIN_CODE_MINUTES, LOGIN_CODE_TRIES, MAX_FAILED_SIGN_INS, RESET_LINK_MINUTES, SESSION_DAYS } from "./config";
import { fail } from "./errors";
import { audit, type User } from "@/domain/common";
import { services } from "./services";

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const hashPassword = (p: string) => bcrypt.hash(p, 11);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

export function passwordProblem(p: string): string | null {
  if (p.length < 8) return "Use at least 8 characters";
  if (!/\d/.test(p)) return "Include at least one number";
  return null;
}

type Kind = User["kind"];

/** Find an account by email (or username for inspectors). */
export async function findAccount(kind: Kind, id: string) {
  const v = id.trim().toLowerCase();
  const rows = await db.select().from(schema.users).where(and(
    eq(schema.users.kind, kind),
    kind === "inspector"
      ? sql`(lower(${schema.users.username}) = ${v} or lower(${schema.users.email}) = ${v})`
      : sql`lower(${schema.users.email}) = ${v}`,
  ));
  return rows[0] ?? null;
}

const hhmm = (t: Date) => t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
type Row = typeof schema.users.$inferSelect;

/** Is this account locked right now? Locks from failed sign-ins end on their own after LOCK_MINUTES. */
export function lockState(u: Pick<Row, "lockedByAdmin" | "lockedUntil">): { locked: false } | { locked: true; by: "admin" | "fails"; until?: Date } {
  if (u.lockedByAdmin) return { locked: true, by: "admin" };
  if (u.lockedUntil && u.lockedUntil.getTime() > Date.now()) return { locked: true, by: "fails", until: u.lockedUntil };
  return { locked: false };
}
export function lockMessage(st: ReturnType<typeof lockState>) {
  if (!st.locked) return "";
  return st.by === "admin"
    ? "This account has been locked by SiteProof. Contact support to unlock it."
    : `This account is locked after ${MAX_FAILED_SIGN_INS} failed sign-ins. Try again after ${hhmm(st.until!)}, reset your password, or ask SiteProof to unlock it.`;
}

/** Count a wrong password (or too many wrong sign-in codes). The third in a row locks the account for LOCK_MINUTES. */
async function failedSignIn(u: Row): Promise<string> {
  const expired = u.lockedUntil && u.lockedUntil.getTime() <= Date.now();
  const fails = (expired ? 0 : u.failedSignIns) + 1;
  if (fails < MAX_FAILED_SIGN_INS) {
    await db.update(schema.users).set({ failedSignIns: fails, ...(expired ? { lockedUntil: null } : {}) }).where(eq(schema.users.id, u.id));
    return "That sign-in and password don't match";
  }
  const until = new Date(Date.now() + LOCK_MINUTES * 60_000);
  await db.update(schema.users).set({ failedSignIns: 0, lockedUntil: until }).where(eq(schema.users.id, u.id));
  await audit(db, null, "Account locked", `${u.name} · ${MAX_FAILED_SIGN_INS} failed sign-ins · unlocks at ${hhmm(until)}`);
  await services.messages.send("Email", u.email,
    `Your SiteProof account was locked after ${MAX_FAILED_SIGN_INS} failed sign-in attempts. It unlocks automatically at ${hhmm(until)} (Lagos time). If this wasn't you, reset your password.`,
    "Your SiteProof account is locked");
  return lockMessage({ locked: true, by: "fails", until });
}

/** Inspector app inactivity limit in seconds: the Super admin's setting, or the default. */
export async function inspectorIdleSeconds() {
  const [r] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, INSPECTOR_IDLE_KEY));
  return typeof r?.value === "number" ? r.value : INSPECTOR_IDLE_SECONDS;
}
export const INSPECTOR_IDLE_KEY = "inspector_idle_seconds";

async function startSession(user: Row, how: string) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.sessions).values({
    id: sha(token),
    userId: user.id,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    idleSeconds: user.kind === "inspector" ? await inspectorIdleSeconds() : null,
  });
  await db.update(schema.users).set({ lastSignInAt: new Date(), failedSignIns: 0, lockedUntil: null }).where(eq(schema.users.id, user.id));
  await audit(db, user, "Signed in", how);
  return token;
}

/** Accounts that sign in on the website use two steps: password, then a 6-digit emailed code.
 *  Inspectors use the phone app, which signs them out after a few minutes without activity (set by the Super admin), and skip the code. */
export const usesLoginCode = (kind: Kind) => kind !== "inspector";

/** Check the password. Inspectors get a session token. Owners, contractors and admins get a pending token
 *  instead and a 6-digit code by email (second step). `newAccount` is for the sign-in right after someone
 *  creates their account (owner sign-up, contractor joining): an account that has never signed in skips the code. */
export async function signIn(kind: Kind, id: string, password: string, opts: { newAccount?: boolean } = {}): Promise<{ token: string; pending?: undefined } | { pending: string; token?: undefined }> {
  const u = await findAccount(kind, id);
  const st = u ? lockState(u) : { locked: false as const };
  if (st.locked) fail(lockMessage(st));
  // Same message whether the account exists or not.
  if (!u || !u.passwordHash) fail("That sign-in and password don't match");
  const user = u!;
  if (!(await checkPassword(password, user.passwordHash!))) fail(await failedSignIn(user));
  if (user.status === "disabled") fail("This account is disabled. Contact SiteProof.");
  if (kind === "inspector" && user.status !== "active") fail("Your account is waiting for SiteProof to validate it");
  if (opts.newAccount && !user.lastSignInAt) return { token: await startSession(user, "New account") };
  if (usesLoginCode(kind)) return { pending: await sendLoginCode(user) };
  return { token: await startSession(user, "Email and password") };
}

/** Second step (owners, contractors, admins): email a fresh 6-digit code. Returns the pending token (kept in a short-lived cookie). */
export async function sendLoginCode(user: Row, oldPending?: string) {
  if (oldPending) await db.delete(schema.loginCodes).where(eq(schema.loginCodes.id, sha(oldPending)));
  const pending = randomBytes(24).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(schema.loginCodes).values({ id: sha(pending), userId: user.id, codeHash: sha(code), expiresAt: new Date(Date.now() + LOGIN_CODE_MINUTES * 60_000) });
  await services.messages.send("Email", user.email,
    `Your SiteProof ${user.kind === "admin" ? "admin " : ""}sign-in code is ${code}. It expires in ${LOGIN_CODE_MINUTES} minutes. Never share it with anyone.`, "Your SiteProof sign-in code");
  await audit(db, user, "Two-step code sent", "Password accepted");
  return pending;
}

export async function resendLoginCode(pending: string | undefined) {
  const [r] = pending ? await db.select().from(schema.loginCodes).where(eq(schema.loginCodes.id, sha(pending))) : [];
  if (!r || r.usedAt) fail("Start again: enter your email and password");
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, r!.userId));
  const st = lockState(u);
  if (st.locked) fail(lockMessage(st));
  return sendLoginCode(u, pending);
}

/** Check the emailed code. Three wrong codes end the attempt and count as a failed sign-in. */
export async function verifyLoginCode(pending: string | undefined, code: string): Promise<{ token: string; kind: Kind }> {
  const [r] = pending ? await db.select().from(schema.loginCodes).where(eq(schema.loginCodes.id, sha(pending))) : [];
  if (!r || r.usedAt) fail("Start again: enter your email and password");
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, r!.userId));
  const st = lockState(u);
  if (st.locked || u.status === "disabled") { await db.delete(schema.loginCodes).where(eq(schema.loginCodes.id, r!.id)); fail(st.locked ? lockMessage(st) : "This account is disabled. Contact SiteProof."); }
  if (r!.expiresAt.getTime() < Date.now()) fail("That code has expired. Send a new code.");
  if (r!.codeHash !== sha(code.trim())) {
    const tries = r!.tries + 1;
    if (tries >= Math.min(3, LOGIN_CODE_TRIES)) {
      await db.delete(schema.loginCodes).where(eq(schema.loginCodes.id, r!.id));
      const msg = await failedSignIn(u);
      fail(msg.startsWith("That sign-in") ? "Too many wrong codes. Sign in again." : msg);
    }
    await db.update(schema.loginCodes).set({ tries }).where(eq(schema.loginCodes.id, r!.id));
    fail(`That code is not right. ${3 - tries} ${3 - tries === 1 ? "try" : "tries"} left.`);
  }
  await db.update(schema.loginCodes).set({ usedAt: new Date() }).where(eq(schema.loginCodes.id, r!.id));
  return { token: await startSession(u, "Password and two-step code"), kind: u.kind };
}

/** Resolve a session token. Inspector sessions end after the inactivity limit stored on the session. */
export async function userForToken(token: string | undefined, touch = true): Promise<User | null> {
  if (!token) return null;
  const id = sha(token);
  const [s] = await db.select().from(schema.sessions).where(eq(schema.sessions.id, id));
  if (!s) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() < now || (s.idleSeconds && now - s.lastSeenAt.getTime() > s.idleSeconds * 1000)) {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, id));
    return null;
  }
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, s.userId));
  if (!u || u.status === "disabled" || u.lockedByAdmin) return null;
  if (touch) await db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.id, id));
  return u;
}

export async function signOut(token: string | undefined) {
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha(token)));
}

/** Email a one-time link to choose a new password. Always looks successful, so it can't be used to discover accounts.
 *  `by` is set when a Super admin sends it for someone. */
export async function sendResetLink(kind: Kind, id: string, origin: string) {
  const u = await findAccount(kind, id);
  if (!u || u.status === "disabled") return;
  await emailResetLink(u, origin, null);
}

export async function emailResetLink(u: Row, origin: string, by: User | null) {
  const token = randomBytes(32).toString("base64url");
  await db.update(schema.passwordResets).set({ usedAt: new Date() })
    .where(and(eq(schema.passwordResets.userId, u.id), isNull(schema.passwordResets.usedAt)));
  await db.insert(schema.passwordResets).values({
    userId: u.id, codeHash: sha(token), expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * 60_000),
  });
  await services.messages.send("Email", u.email,
    `${by ? "A SiteProof administrator started a password reset for your account. " : ""}Choose a new password here: ${origin}/reset/new?t=${token} . The link works once and expires in ${RESET_LINK_MINUTES} minutes. If you didn't expect this, ignore this email.`,
    "Reset your SiteProof password");
  await audit(db, by ?? u, "Password reset link emailed", `${u.name} · ${u.email}`);
}

/** Who a reset link is for, if it's still good. */
export async function resetLinkUser(token: string | undefined) {
  if (!token) return { error: "That link has expired or is not valid. Request a new one." };
  const [r] = await db.select().from(schema.passwordResets).where(eq(schema.passwordResets.codeHash, sha(token)));
  if (!r) return { error: "That link has expired or is not valid. Request a new one." };
  if (r.usedAt) return { error: "That link has already been used or replaced by a newer one. Request a new one." };
  if (r.expiresAt.getTime() < Date.now()) return { error: "That link has expired. Request a new one." };
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, r.userId));
  return u && u.status !== "disabled" ? { user: u, reset: r } : { error: "That link has expired or is not valid. Request a new one." };
}

/** Set a new password from a reset link. Clears failed sign-ins and time locks (not a lock set by an admin). */
export async function resetWithLink(token: string, newPassword: string, again: string) {
  const r = await resetLinkUser(token);
  if (!("user" in r) || !r.user) fail(r.error!);
  const { user, reset } = r as { user: Row; reset: typeof schema.passwordResets.$inferSelect };
  const p = passwordProblem(newPassword);
  if (p) fail(p);
  if (newPassword !== again) fail("The two passwords don't match");
  await db.transaction(async (tx) => {
    await tx.update(schema.passwordResets).set({ usedAt: new Date() }).where(eq(schema.passwordResets.id, reset.id));
    await tx.update(schema.users).set({ passwordHash: await hashPassword(newPassword), failedSignIns: 0, lockedUntil: null }).where(eq(schema.users.id, user.id));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, user.id)); // sign out everywhere
    await audit(tx, user, "Password changed with emailed link");
  });
  await services.messages.send("Email", user.email, "Your SiteProof password was changed. If this wasn't you, contact SiteProof support now.", "Your SiteProof password was changed");
  return user.kind;
}

/** Change your own password from your profile. Other devices are signed out; this one stays signed in. */
export async function changePassword(user: User, current: string, next: string, again: string, keepToken?: string) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!u?.passwordHash || !(await checkPassword(current, u.passwordHash))) fail('Your current password is not right. Use "Email me a reset link" if you have forgotten it.');
  if (current === next) fail("Choose a password you haven't used here before");
  const p = passwordProblem(next);
  if (p) fail(p);
  if (next !== again) fail("The two passwords don't match");
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash: await hashPassword(next), failedSignIns: 0 }).where(eq(schema.users.id, u.id));
    await tx.delete(schema.sessions).where(keepToken ? and(eq(schema.sessions.userId, u.id), sql`${schema.sessions.id} <> ${sha(keepToken)}`) : eq(schema.sessions.userId, u.id));
    await audit(tx, u, "Password changed from profile");
  });
  await services.messages.send("Email", u.email, "Your SiteProof password was changed from your profile. If this wasn't you, reset it now or contact SiteProof support.", "Your SiteProof password was changed");
}

/** When this account's password was last changed, from the audit log. */
export async function passwordChangedAt(userId: string) {
  const [r] = await db.select({ at: schema.auditLog.at }).from(schema.auditLog)
    .where(and(eq(schema.auditLog.actorId, userId), sql`${schema.auditLog.action} like 'Password changed%'`)).orderBy(sql`${schema.auditLog.at} desc`).limit(1);
  return r?.at ?? null;
}
