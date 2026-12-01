/* Accounts and sign-in: the Super admin can lock, unlock and send reset links. Nobody sees or sets another person's password. */
import { and, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { emailResetLink, lockState } from "@/lib/auth";
import { fail } from "@/lib/errors";
import { audit, label, type User } from "./common";
import { requireCap } from "./guards";

const isSuper = (u: User) => u.kind === "admin" && u.adminRole === "super";

async function target(id: string) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!u) fail("That account no longer exists");
  return u!;
}

export async function lockAccount(actor: User | null, id: string) {
  const a = requireCap(actor, "admins");
  const u = await target(id);
  if (u.id === a.id) fail("You can't lock your own account");
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ lockedByAdmin: true }).where(eq(schema.users.id, u.id));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, u.id));
    await audit(tx, a, "Account locked", label(u) + " · " + u.email);
  });
  return u.name;
}

export async function unlockAccount(actor: User | null, id: string) {
  const a = requireCap(actor, "admins");
  const u = await target(id);
  await db.update(schema.users).set({ lockedByAdmin: false, lockedUntil: null, failedSignIns: 0 }).where(eq(schema.users.id, u.id));
  await audit(db, a, "Account unlocked", label(u) + " · " + u.email);
  return u.name;
}

export async function unlockAll(actor: User | null) {
  const a = requireCap(actor, "admins");
  const locked = await db.select({ id: schema.users.id }).from(schema.users)
    .where(or(eq(schema.users.lockedByAdmin, true), gt(schema.users.lockedUntil, new Date())));
  await db.update(schema.users).set({ lockedByAdmin: false, lockedUntil: null, failedSignIns: 0 });
  await audit(db, a, "All accounts unlocked", `${locked.length} accounts`);
  return locked.length;
}

/** Lock every account except Super admins (so someone can always get back in). Signs them all out. */
export async function lockAll(actor: User | null) {
  const a = requireCap(actor, "admins");
  const notSuper = or(ne(schema.users.kind, "admin"), isNull(schema.users.adminRole), ne(schema.users.adminRole, "super"));
  return db.transaction(async (tx) => {
    const ids = (await tx.select({ id: schema.users.id }).from(schema.users).where(notSuper)).map((r) => r.id);
    if (ids.length) {
      await tx.update(schema.users).set({ lockedByAdmin: true }).where(notSuper);
      await tx.delete(schema.sessions).where(sql`${schema.sessions.userId} in (select id from users where not (kind = 'admin' and admin_role = 'super'))`);
    }
    await audit(tx, a, "All accounts locked", `${ids.length} accounts (Super admins excluded)`);
    return ids.length;
  });
}

/** Email a one-time reset link to the account's own address. Not for Super admins: only they can reset their own password. */
export async function adminSendResetLink(actor: User | null, id: string, origin: string) {
  const a = requireCap(actor, "admins");
  const u = await target(id);
  if (isSuper(u)) fail("Super admin passwords can't be reset by another admin");
  if (u.id === a.id) fail("Use Forgot password to reset your own password");
  await emailResetLink(u, origin, a);
  return u.email;
}

export async function accountsList(actor: User | null) {
  requireCap(actor, "admins");
  const rows = await db.select().from(schema.users).orderBy(schema.users.kind, schema.users.name);
  return rows.map((u) => ({ ...u, lock: lockState(u) }));
}

/* ---------- "Apply to inspect" from the public site ---------- */
export const applicationIn = z.object({
  name: z.string().trim().min(2, "Add your full name"),
  email: z.string().trim().toLowerCase().email("Add a valid email address"),
  phone: z.string().trim().min(7, "Add your phone number"),
  background: z.string().trim().min(2),
  zone: z.string().trim().min(2),
  coren: z.string().trim().optional(),
  certName: z.string().trim().min(2, "Add your certification name"),
});

export async function applyToInspect(input: z.input<typeof applicationIn>) {
  const d = applicationIn.parse(input);
  await db.insert(schema.inspectorApplications).values({ ...d, coren: d.coren || null });
  await audit(db, null, "Inspector application received", `${d.name} · ${d.background} · ${d.zone}`);
}

export async function openApplications(actor: User | null) {
  requireCap(actor, "onboard");
  return db.select().from(schema.inspectorApplications).where(isNull(schema.inspectorApplications.usedAt)).orderBy(sql`${schema.inspectorApplications.createdAt} desc`);
}
export async function markApplicationUsed(actor: User | null, id: string) {
  requireCap(actor, "onboard");
  await db.update(schema.inspectorApplications).set({ usedAt: new Date() }).where(and(eq(schema.inspectorApplications.id, id)));
}
