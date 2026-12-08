import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/session";

/** Unread push notifications for the signed-in user (polled by the inspector app). Doesn't extend the session. */
export async function GET() {
  const u = await currentUser(false);
  if (!u) return Response.json({ signedIn: false, notes: [] }, { status: 401 });
  const notes = await db.select().from(schema.notifications)
    .where(and(eq(schema.notifications.userId, u.id), isNull(schema.notifications.readAt))).orderBy(desc(schema.notifications.createdAt)).limit(5);
  return Response.json({ signedIn: true, notes: notes.filter((n) => n.channels.includes("Push")).map((n) => ({ id: n.id, title: n.title ?? "SiteProof", text: n.text })) });
}

export async function POST(req: Request) {
  const u = await currentUser(false);
  if (!u) return new Response(null, { status: 401 });
  const { id, all } = (await req.json()) as { id?: string; all?: boolean };
  /* all: the bell was opened, so every alert counts as read and its counter clears. */
  if (all) await db.update(schema.notifications).set({ readAt: new Date() }).where(and(eq(schema.notifications.userId, u.id), isNull(schema.notifications.readAt)));
  else if (id) await db.update(schema.notifications).set({ readAt: new Date() }).where(and(eq(schema.notifications.id, id), eq(schema.notifications.userId, u.id)));
  return Response.json({ ok: true });
}
