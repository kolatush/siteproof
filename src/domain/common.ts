import { eq } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { inAppText, type Notice } from "@/lib/notices/render";
import { emailNotice, sendNotice, whatsappTo, type Channel } from "@/lib/notices/send";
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

/** In-app alert plus delivery over the chosen channels, in the SiteProof design. Write the words in src/lib/notices/catalog.ts. */
/** Where an alert opens when clicked in the bell: the notice's button, when it is a plain path in the app.
 *  Links that carry a one-time token (password reset, invites) are never stored. */
export const inAppHref = (n: Notice) => (n.cta && /^\/[\w\-/#]*$/.test(n.cta.href) ? n.cta.href : null);

/** Every notification also goes to the person's WhatsApp number when they have one, as the alternative to email.
 *  Pass { whatsapp: false } only when the same news already goes to WhatsApp another way (support ticket emails). */
export async function notify(x: Executor, userId: string, n: Notice, channels: Channel[] = ["WhatsApp", "Email"], opt: { whatsapp?: boolean } = {}) {
  const [u] = await x.select().from(schema.users).where(eq(schema.users.id, userId));
  const wa = opt.whatsapp === false ? null : whatsappTo(u?.phone);
  const send: Channel[] = [...channels.filter((c) => c !== "WhatsApp" || wa), ...(wa && !channels.includes("WhatsApp") ? (["WhatsApp"] as Channel[]) : [])];
  await x.insert(schema.notifications).values({ userId, ...inAppText(n), channels: send, href: inAppHref(n) });
  if (!u) return;
  for (const ch of send) {
    if (ch === "Email") await emailNotice(u, n);
    else if (ch === "WhatsApp") await sendNotice("WhatsApp", wa!, n); // no greeting: it must match the approved WhatsApp template
    else await sendNotice(ch, ch === "Push" ? `device:${u.id}` : (u.phone ?? u.email), n);
  }
}

export async function notifyAdmins(x: Executor, role: "super" | "project" | "finance" | "any", n: Notice) {
  const admins = await x.select().from(schema.users).where(eq(schema.users.kind, "admin"));
  for (const a of admins) {
    if (a.status !== "active") continue;
    if (role === "any" || a.adminRole === role || a.adminRole === "super") await notify(x, a.id, n, ["Email"]);
  }
}
