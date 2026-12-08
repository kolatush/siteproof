import { inspectorIdleSeconds } from "@/lib/auth";
import { IdleTimer } from "./IdleTimer";

/** Signs owners, contractors and admins out after the Super admin's inactivity limit (5 minutes by default),
 *  the same limit as the inspector app. The server enforces it too (see userForToken). */
export async function IdleSignOut({ kind }: { kind: "owner" | "contractor" | "admin" }) {
  return <IdleTimer kind={kind} idleSeconds={await inspectorIdleSeconds()} />;
}
