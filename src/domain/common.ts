import { eq } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { services } from "@/lib/services";
import { ADMIN_ROLES } from "@/lib/rbac";

export type User = typeof schema.users.$inferSelect;
export type Project = typeof schema.projects.$inferSelect;
export type Stage = typeof schema.stages.$inferSelect;
export type Executor = Tx | typeof db;

export const label = (u: Pick<User, "name" | "kind" | "adminRole">) =>
  u.kind === "admin" && u.adminRole ? `${u.name} (${ADMIN_ROLES[u.adminRole].title})` : `${u.name} (${u.kind})`;

export async function audit(x: Executor, actor: User | null, action: string, detail = "", projectId?: string | null) {
  await x.insert(schema.auditLog).values({
    actorId: actor?.id ?? null,
    actorLabel: actor ? label(actor) : "SiteProof system",
    action,
    detail,
    projectId: projectId ?? null,
  });
}

type Channel = "Email" | "WhatsApp" | "SMS" | "Push";

/** In-app notification plus delivery over the chosen channels. */
export async function notify(x: Executor, userId: string, text: string, channels: Channel[] = ["WhatsApp", "Email"]) {
  await x.insert(schema.notifications).values({ userId, text, channels });
  const [u] = await x.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) return;
  for (const ch of channels) {
    const to = ch === "Email" ? u.email : ch === "Push" ? `device:${u.id}` : (u.phone ?? u.email);
    await services.messages.send(ch, to, text, ch === "Email" ? "SiteProof update" : undefined);
  }
}

export async function notifyAdmins(x: Executor, role: "super" | "project" | "finance" | "any", text: string) {
  const admins = await x.select().from(schema.users).where(eq(schema.users.kind, "admin"));
  for (const a of admins) {
    if (a.status !== "active") continue;
    if (role === "any" || a.adminRole === role || a.adminRole === "super") await notify(x, a.id, text, ["Email"]);
  }
}
