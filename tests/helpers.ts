import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { hashPassword } from "@/lib/auth";

export async function resetDb() {
  await db.execute(sql`truncate table outbox, phone_checks, stage_proposals, audit_log, notifications, disputes, fees, payments, inspection_media, inspections, stages, projects,
    inspector_credentials, inspector_profiles, password_resets, login_codes, inspector_applications, sessions, users, rate_limits, rates, uploads, agreements, archive_files, storage_settings, spot_checks, app_settings, tickets, ticket_messages restart identity cascade`);
}

export async function makeAdmin(name: string, role: "super" | "project" | "finance", password = "Admin#2026") {
  const [u] = await db.insert(schema.users).values({
    kind: "admin", adminRole: role, name, email: `${name.split(" ")[0].toLowerCase()}@siteproof.test`, status: "active", passwordHash: await hashPassword(password),
  }).returning();
  return u;
}

export async function lastEmail(to: string) {
  const [m] = await db.select().from(schema.outbox).where(eq(schema.outbox.to, to)).orderBy(desc(schema.outbox.createdAt)).limit(1);
  return m;
}
export const codeIn = (body: string) => body.match(/\b(\d{6})\b/)![1];
export const reload = async (id: string) => (await db.select().from(schema.users).where(eq(schema.users.id, id)))[0];
