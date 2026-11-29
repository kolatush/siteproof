import { currentUser } from "@/lib/session";

/** Keeps an active inspector's session alive. Without activity, the session ends after 60 seconds. */
export async function POST() {
  const u = await currentUser(true);
  return Response.json({ ok: !!u });
}
