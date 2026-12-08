import { currentUser } from "@/lib/session";

/** Keeps an active session alive (any account). Without activity, the session ends after the inactivity limit (5 minutes by default, set by the Super admin). */
export async function POST() {
  const u = await currentUser(true);
  return Response.json({ ok: !!u });
}
