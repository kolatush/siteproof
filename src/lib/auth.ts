import { createHash, randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_ALERT_FAILS, INSPECTOR_IDLE_SECONDS, LOGIN_CODE_MINUTES, LOGIN_CODE_TRIES, MAX_FAILED_SIGN_INS, PASSWORD_MIN, PASSWORD_MIN_ADMIN, RESET_LINK_MINUTES, SESSION_DAYS, slowDownMinutes } from "./config";
import { fail } from "./errors";
import { hit } from "./limits";
import { audit, notifyAdmins, type User } from "@/domain/common";
import { N } from "./notices/catalog";
import { deliverNotice } from "./notices/send";

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const hashPassword = (p: string) => bcrypt.hash(p, 11);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

/** Rules for a new password: at least 10 characters (12 for admins) with a number. Existing passwords keep working until next changed. */
export function passwordProblem(p: string, admin = false): string | null {
  const min = admin ? PASSWORD_MIN_ADMIN : PASSWORD_MIN;
  if (p.length < min) return `Use at least ${min} characters${admin ? " for an admin account" : ""}`;
  if (p.length > 200) return "Use 200 characters or fewer";
  if (!/\d/.test(p)) return "Include at least one number";
  return null;
}

/** Has this password appeared in a public breach list? Uses Have I Been Pwned's range search: only the first 5 characters of
 *  the password's SHA-1 hash leave the server, never the password. If the service can't be reached, the password is allowed. */
export async function passwordBreached(p: string): Promise<boolean> {
  if (process.env.VITEST || process.env.PWNED_CHECK === "off") return false;
  const h = createHash("sha1").update(p).digest("hex").toUpperCase();
  try {
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(2500), cache: "no-store" });
    if (!r.ok) return false;
    return (await r.text()).split("\n").some((l) => { const [suffix, n] = l.trim().split(":"); return suffix === h.slice(5) && Number(n) > 0; });
  } catch { return false; }
}

/** Check a new password against the rules and the breach list. */
export async function checkNewPassword(p: string, admin = false) {
  const prob = passwordProblem(p, admin);
  if (prob) fail(prob);
  if (await passwordBreached(p)) fail("That password has appeared in a public data breach, so it's easy to guess. Choose a different one.");
}

/* bcrypt hash of a random string: compared against when there's no account, so a missing account takes as long as a wrong password. */
const DUMMY_HASH = "$2b$11$g3gAV/77hI/1uFnXsivCWusISkNqInksUwQYnjWwxAzmVTyrwgr.K";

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

/** Is this account locked right now? A lock from wrong passwords is a slow-down that ends on its own (see slowDownMinutes). */
export function lockState(u: Pick<Row, "lockedByAdmin" | "lockedUntil">): { locked: false } | { locked: true; by: "admin" | "fails"; until?: Date } {
  if (u.lockedByAdmin) return { locked: true, by: "admin" };
  if (u.lockedUntil && u.lockedUntil.getTime() > Date.now()) return { locked: true, by: "fails", until: u.lockedUntil };
  return { locked: false };
}
export function lockMessage(st: ReturnType<typeof lockState>) {
  if (!st.locked) return "";
  return st.by === "admin"
    ? "This account has been locked by SiteProof. Contact support to unlock it."
    : `Too many wrong passwords. Try again after ${hhmm(st.until!)}, or reset your password.`;
}

/** Count a wrong password (or too many wrong sign-in codes). From the third in a row, each one slows sign-in down for longer
 *  (1, 2, 5, 10, 15, then 30 minutes). Owners, contractors and admins can still sign in during a slow-down with the right
 *  password and the emailed code, so a stranger typing wrong passwords can't keep them out. Super admins are alerted
 *  when an admin account gets repeated wrong passwords. */
async function failedSignIn(u: Row): Promise<string> {
  const stale = u.lockedUntil && u.lockedUntil.getTime() < Date.now() - 24 * 3600_000; // a day since the last slow-down: start again
  const fails = (stale ? 0 : u.failedSignIns) + 1;
  const until = fails >= MAX_FAILED_SIGN_INS ? new Date(Date.now() + slowDownMinutes(fails) * 60_000) : null;
  await db.update(schema.users).set({ failedSignIns: fails, lockedUntil: until ?? (stale ? null : u.lockedUntil) }).where(eq(schema.users.id, u.id));
  if (fails === MAX_FAILED_SIGN_INS) {
    await audit(db, null, "Sign-in slowed down", `${u.name} · ${fails} wrong passwords · next try after ${hhmm(until!)}`);
    await deliverNotice(u, N.accountLocked({ attempts: fails, until: hhmm(until!), resetHref: `/reset/${u.kind}`, codeStep: usesLoginCode(u.kind) }));
  }
  if (u.kind === "admin" && (fails === ADMIN_ALERT_FAILS || (fails > ADMIN_ALERT_FAILS && fails % 10 === 0))) {
    await audit(db, null, "Repeated wrong passwords on an admin account", `${u.name} · ${fails} in a row`);
    await notifyAdmins(db, "super", N.adminSignInFailures({ name: u.name, email: u.email, attempts: fails }));
  }
  if (until && !usesLoginCode(u.kind)) return lockMessage({ locked: true, by: "fails", until });
  return "That sign-in and password don't match";
}

/** A decoy second step: looks like the real code page, but no code is sent and none will ever match. */
async function decoyPending() {
  const pending = randomBytes(24).toString("base64url");
  await db.insert(schema.loginCodes).values({ id: sha(pending), userId: null, codeHash: "decoy", expiresAt: new Date(Date.now() + LOGIN_CODE_MINUTES * 60_000) });
  return pending;
}

/** Inactivity limit in seconds for every account (owners, contractors, admins and the inspector app): the Super admin's setting, or the default. */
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
    idleSeconds: await inspectorIdleSeconds(),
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
  if (st.locked && st.by === "admin") fail(lockMessage(st));
  // Inspectors have no emailed code, so a slow-down refuses every try until it ends.
  if (st.locked && !usesLoginCode(kind)) fail(lockMessage(st));
  // Same answer, and about the same time, whether the account exists or not.
  if (!u || !u.passwordHash) {
    await checkPassword(password, DUMMY_HASH);
    if (usesLoginCode(kind) && u === null && (await missingAccountSlowed(kind, id))) return { pending: await decoyPending() };
    fail("That sign-in and password don't match");
  }
  const user = u!;
  if (!(await checkPassword(password, user.passwordHash!))) {
    // During a slow-down every password goes on to the code page, so a guesser can't tell a right one from a wrong one.
    const msg = await failedSignIn(user);
    if (st.locked) return { pending: await decoyPending() };
    fail(msg);
  }
  if (user.status === "disabled") fail("This account is disabled. Contact SiteProof.");
  if (kind === "inspector" && user.status !== "active") fail("Your account is waiting for SiteProof to validate it");
  if (opts.newAccount && !user.lastSignInAt) return { token: await startSession(user, "New account") };
  if (usesLoginCode(kind)) return { pending: await sendLoginCode(user) };
  return { token: await startSession(user, "Email and password") };
}

/** Wrong passwords for an email with no account are counted too, so after the third the page behaves just like a real
 *  account that has been slowed down. */
async function missingAccountSlowed(kind: Kind, id: string) {
  return (await hit("missing-account", `${kind}:${id.trim().toLowerCase()}`, 24 * 3600)) > MAX_FAILED_SIGN_INS;
}

/** Second step (owners, contractors, admins): email a fresh 6-digit code. Returns the pending token (kept in a short-lived cookie). */
export async function sendLoginCode(user: Row, oldPending?: string) {
  if (oldPending) await db.delete(schema.loginCodes).where(eq(schema.loginCodes.id, sha(oldPending)));
  const pending = randomBytes(24).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(schema.loginCodes).values({ id: sha(pending), userId: user.id, codeHash: sha(code), expiresAt: new Date(Date.now() + LOGIN_CODE_MINUTES * 60_000) });
  await deliverNotice(user, N.signinCode({ code, minutes: LOGIN_CODE_MINUTES, admin: user.kind === "admin" }));
  await audit(db, user, "Two-step code sent", "Password accepted");
  return pending;
}

export async function resendLoginCode(pending: string | undefined) {
  const [r] = pending ? await db.select().from(schema.loginCodes).where(eq(schema.loginCodes.id, sha(pending))) : [];
  if (!r || r.usedAt) fail("Start again: enter your email and password");
  if (!r!.userId) { await db.delete(schema.loginCodes).where(eq(schema.loginCodes.id, r!.id)); return decoyPending(); }
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, r!.userId));
  const st = lockState(u);
  if ((st.locked && st.by === "admin") || u.status === "disabled") fail(st.locked ? lockMessage(st) : "This account is disabled. Contact SiteProof.");
  return sendLoginCode(u, pending);
}

/** Check the emailed code. Three wrong codes end the attempt and count as a failed sign-in. */
export async function verifyLoginCode(pending: string | undefined, code: string): Promise<{ token: string; kind: Kind }> {
  const [r] = pending ? await db.select().from(schema.loginCodes).where(eq(schema.loginCodes.id, sha(pending))) : [];
  if (!r || r.usedAt) fail("Start again: enter your email and password");
  if (r!.expiresAt.getTime() < Date.now()) fail("That code has expired. Send a new code.");
  if (!r!.userId) { // a decoy: never matches
    const tries = r!.tries + 1;
    if (tries >= 3) { await db.delete(schema.loginCodes).where(eq(schema.loginCodes.id, r!.id)); fail("Too many wrong codes. Sign in again."); }
    await db.update(schema.loginCodes).set({ tries }).where(eq(schema.loginCodes.id, r!.id));
    fail(`That code is not right. ${3 - tries} ${3 - tries === 1 ? "try" : "tries"} left.`);
  }
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, r!.userId!));
  const st = lockState(u);
  if ((st.locked && st.by === "admin") || u.status === "disabled") { await db.delete(schema.loginCodes).where(eq(schema.loginCodes.id, r!.id)); fail(st.locked && st.by === "admin" ? lockMessage(st) : "This account is disabled. Contact SiteProof."); }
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

/** Resolve a session token. Every session ends after the inactivity limit stored on it (sessions started before
 *  the limit covered every account have none stored, so they use the default). */
export async function userForToken(token: string | undefined, touch = true): Promise<User | null> {
  if (!token) return null;
  const id = sha(token);
  const [s] = await db.select().from(schema.sessions).where(eq(schema.sessions.id, id));
  if (!s) return null;
  const now = Date.now();
  const idle = s.idleSeconds ?? INSPECTOR_IDLE_SECONDS;
  if (s.expiresAt.getTime() < now || now - s.lastSeenAt.getTime() > idle * 1000) {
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
  await deliverNotice(u, N.resetLink({ url: `${origin}/reset/new?t=${token}`, minutes: RESET_LINK_MINUTES, byAdmin: !!by }));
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
  if (newPassword !== again) fail("The two passwords don't match");
  await checkNewPassword(newPassword, user.kind === "admin");
  await db.transaction(async (tx) => {
    await tx.update(schema.passwordResets).set({ usedAt: new Date() }).where(eq(schema.passwordResets.id, reset.id));
    await tx.update(schema.users).set({ passwordHash: await hashPassword(newPassword), failedSignIns: 0, lockedUntil: null }).where(eq(schema.users.id, user.id));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, user.id)); // sign out everywhere
    await audit(tx, user, "Password changed with emailed link");
  });
  await deliverNotice(user, N.passwordChanged({ resetHref: `/reset/${user.kind}` }));
  return user.kind;
}

/** Change your own password from your profile. Other devices are signed out; this one stays signed in. */
export async function changePassword(user: User, current: string, next: string, again: string, keepToken?: string) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!u?.passwordHash || !(await checkPassword(current, u.passwordHash))) fail('Your current password is not right. Use "Email me a reset link" if you have forgotten it.');
  if (current === next) fail("Choose a password you haven't used here before");
  if (next !== again) fail("The two passwords don't match");
  await checkNewPassword(next, u.kind === "admin");
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash: await hashPassword(next), failedSignIns: 0 }).where(eq(schema.users.id, u.id));
    await tx.delete(schema.sessions).where(keepToken ? and(eq(schema.sessions.userId, u.id), sql`${schema.sessions.id} <> ${sha(keepToken)}`) : eq(schema.sessions.userId, u.id));
    await audit(tx, u, "Password changed from profile");
  });
  await deliverNotice(u, N.passwordChanged({ fromProfile: true, resetHref: `/reset/${u.kind}` }));
}

/** When this account's password was last changed, from the audit log. */
export async function passwordChangedAt(userId: string) {
  const [r] = await db.select({ at: schema.auditLog.at }).from(schema.auditLog)
    .where(and(eq(schema.auditLog.actorId, userId), sql`${schema.auditLog.action} like 'Password changed%'`)).orderBy(sql`${schema.auditLog.at} desc`).limit(1);
  return r?.at ?? null;
}
