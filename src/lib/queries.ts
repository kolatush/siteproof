import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

export const projectsForOwner = (id: string) => db.select().from(schema.projects).where(eq(schema.projects.ownerId, id)).orderBy(desc(schema.projects.createdAt));
export const projectsForContractor = (id: string) => db.select().from(schema.projects).where(eq(schema.projects.contractorId, id)).orderBy(desc(schema.projects.createdAt));
export const allProjects = () => db.select().from(schema.projects).orderBy(desc(schema.projects.createdAt));
export const project = async (id: string) => (await db.select().from(schema.projects).where(eq(schema.projects.id, id)))[0] ?? null;
export const stagesOf = (pid: string) => db.select().from(schema.stages).where(eq(schema.stages.projectId, pid)).orderBy(asc(schema.stages.idx));
export async function stagesFor(pids: string[]) {
  if (!pids.length) return [];
  return db.select().from(schema.stages).where(inArray(schema.stages.projectId, pids)).orderBy(asc(schema.stages.idx));
}
/** When Finance confirmed each stage's funding, keyed by stage id. */
export async function fundedAt(pids: string[]) {
  const m = new Map<string, Date>();
  if (!pids.length) return m;
  const rows = await db.select().from(schema.payments).where(and(inArray(schema.payments.projectId, pids), eq(schema.payments.kind, "fund"), eq(schema.payments.status, "confirmed")));
  for (const r of rows) if (r.stageId && r.confirmedAt) m.set(r.stageId, r.confirmedAt);
  return m;
}
export const user = async (id: string | null | undefined) => (id ? (await db.select().from(schema.users).where(eq(schema.users.id, id)))[0] ?? null : null);
export const notesFor = (id: string, limit = 20) => db.select().from(schema.notifications).where(eq(schema.notifications.userId, id)).orderBy(desc(schema.notifications.createdAt)).limit(limit);
export const inspectionsOf = (pid: string) => db.select().from(schema.inspections).where(eq(schema.inspections.projectId, pid)).orderBy(asc(schema.inspections.assignedAt));
export const mediaOf = (iid: string) => db.select().from(schema.inspectionMedia).where(eq(schema.inspectionMedia.inspectionId, iid));
export const feesOf = (pid: string) => db.select().from(schema.fees).where(eq(schema.fees.projectId, pid)).orderBy(desc(schema.fees.createdAt));
export const paymentsOf = (pid: string) => db.select().from(schema.payments).where(eq(schema.payments.projectId, pid)).orderBy(desc(schema.payments.createdAt));
export const usersOfKind = (kind: "owner" | "contractor" | "inspector" | "admin") => db.select().from(schema.users).where(eq(schema.users.kind, kind)).orderBy(asc(schema.users.name));
export const activeInspectors = () => db.select().from(schema.users).where(and(eq(schema.users.kind, "inspector"), eq(schema.users.status, "active"))).orderBy(asc(schema.users.name));
