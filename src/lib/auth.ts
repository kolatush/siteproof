import { createHash, randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { INSPECTOR_IDLE_SECONDS, RESET_CODE_MINUTES, RESET_CODE_TRIES, SESSION_DAYS } from "./config";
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

/** Sign in. Returns the raw session token to put in the cookie. */
export async function signIn(kind: Kind, id: string, password: string) {
  const u = await findAccount(kind, id);
  // Same message whether the account exists or not.
  if (!u || !u.passwordHash || !(await checkPassword(password, u.passwordHash))) fail("That sign-in and password don't match");
  const user = u!;
  if (user.status === "disabled") fail("This account is disabled. Contact SiteProof.");
  if (kind === "inspector" && user.status !== "active") fail("Your account is waiting for SiteProof to validate it");
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.sessions).values({
    id: sha(token),
    userId: user.id,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    idleSeconds: kind === "inspector" ? INSPECTOR_IDLE_SECONDS : null,
  });
  await db.update(schema.users).set({ lastSignInAt: new Date() }).where(eq(schema.users.id, user.id));
  await audit(db, user, "Signed in");
  return { token, user };
}

/** Resolve a session token. Inspector sessions end after a minute without activity. */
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
  if (!u || u.status === "disabled") return null;
  if (touch) await db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.id, id));
  return u;
}

export async function signOut(token: string | undefined) {
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha(token)));
}

/** Email a 6-digit reset code. Always looks successful, so it can't be used to discover accounts. */
export async function sendResetCode(kind: Kind, id: string) {
  const u = await findAccount(kind, id);
  if (!u || u.status === "disabled") return;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.update(schema.passwordResets).set({ usedAt: new Date() })
    .where(and(eq(schema.passwordResets.userId, u.id), isNull(schema.passwordResets.usedAt)));
  await db.insert(schema.passwordResets).values({
    userId: u.id, codeHash: sha(code), expiresAt: new Date(Date.now() + RESET_CODE_MINUTES * 60_000),
  });
  await services.messages.send("Email", u.email,
    `Your SiteProof password reset code is ${code}. It expires in ${RESET_CODE_MINUTES} minutes. If you didn't ask for this, ignore this email.`,
    "Your SiteProof reset code");
  await audit(db, u, "Password reset code sent");
}

export async function resetPassword(kind: Kind, id: string, code: string, newPassword: string) {
  const u = await findAccount(kind, id);
  const bad = "That code is wrong or has expired. Ask for a new one.";
  if (!u) fail(bad);
  const user = u!;
  const [r] = await db.select().from(schema.passwordResets)
    .where(and(eq(schema.passwordResets.userId, user.id), isNull(schema.passwordResets.usedAt)))
    .orderBy(sql`${schema.passwordResets.createdAt} desc`).limit(1);
  if (!r || r.expiresAt.getTime() < Date.now() || r.tries >= RESET_CODE_TRIES) fail(bad);
  if (r!.codeHash !== sha(code.trim())) {
    await db.update(schema.passwordResets).set({ tries: r!.tries + 1 }).where(eq(schema.passwordResets.id, r!.id));
    fail(r!.tries + 1 >= RESET_CODE_TRIES ? "Too many wrong codes. Ask for a new one." : "That code is wrong. Check your email and try again.");
  }
  const p = passwordProblem(newPassword);
  if (p) fail(p);
  await db.transaction(async (tx) => {
    await tx.update(schema.passwordResets).set({ usedAt: new Date() }).where(eq(schema.passwordResets.id, r!.id));
    await tx.update(schema.users).set({ passwordHash: await hashPassword(newPassword) }).where(eq(schema.users.id, user.id));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, user.id)); // sign out everywhere
    await audit(tx, user, "Password changed with reset code");
  });
}
