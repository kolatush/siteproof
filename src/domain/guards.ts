import { eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { can, type Cap } from "@/lib/rbac";
import { fail } from "@/lib/errors";
import type { Executor, User } from "./common";

export function requireKind(u: User | null, kind: User["kind"]): User {
  if (!u || u.kind !== kind) fail("Sign in to continue");
  if (u!.status === "disabled") fail("This account is disabled");
  return u!;
}
export function requireCap(u: User | null, cap: Cap): User {
  const a = requireKind(u, "admin");
  if (a.status !== "active") fail("Your admin account isn't active");
  if (!can(a.adminRole, cap)) fail("Your admin role can't do this");
  return a;
}
export async function getProject(x: Executor | Tx, id: string) {
  const [p] = await x.select().from(schema.projects).where(eq(schema.projects.id, id));
  if (!p) fail("Project not found");
  return p!;
}
export async function getStage(x: Executor | Tx, id: string) {
  const [s] = await x.select().from(schema.stages).where(eq(schema.stages.id, id));
  if (!s) fail("Stage not found");
  return s!;
}
export async function lockStage(tx: Tx, id: string) {
  await tx.execute(sql`select id from stages where id = ${id} for update`);
  return getStage(tx, id);
}
