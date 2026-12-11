/* Guessing limits kept in the database, so they hold across every server instance. Vercel's firewall rules are the first
   line (per device and network, before the app runs); these are the backup inside the app, plus per-account and
   per-number caps the firewall can't see. */
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { createHash } from "node:crypto";
import { fail } from "./errors";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Count one hit in a window. Returns how many hits the window holds now, this one included. */
export async function hit(bucket: string, key: string, windowSeconds: number): Promise<number> {
  const id = sha(`${bucket}:${key}`);
  const r = await db.execute<{ count: number }>(sql`
    insert into ${schema.rateLimits} (id, count, reset_at) values (${id}, 1, now() + make_interval(secs => ${windowSeconds}))
    on conflict (id) do update set
      count = case when ${schema.rateLimits.resetAt} <= now() then 1 else ${schema.rateLimits.count} + 1 end,
      reset_at = case when ${schema.rateLimits.resetAt} <= now() then now() + make_interval(secs => ${windowSeconds}) else ${schema.rateLimits.resetAt} end
    returning count`);
  return Number(r.rows[0]?.count ?? 1);
}

/** How many hits the window holds, without adding one. */
export async function hits(bucket: string, key: string): Promise<number> {
  const r = await db.execute<{ count: number }>(sql`select count from ${schema.rateLimits} where id = ${sha(`${bucket}:${key}`)} and reset_at > now()`);
  return Number(r.rows[0]?.count ?? 0);
}

/** Count a hit and refuse once the window is over its limit. */
export async function limit(bucket: string, key: string, max: number, windowSeconds: number, message = "Too many tries. Wait a few minutes and try again.") {
  if ((await hit(bucket, key, windowSeconds)) > max) fail(message);
}

/** Limits per device or network (hashed IP address) and per target, in one place so they're easy to tune. */
export const LIMITS = {
  signIn: { max: 30, window: 15 * 60 },          // password attempts from one network
  signInCode: { max: 30, window: 15 * 60 },      // emailed sign-in codes typed from one network
  invite: { max: 10, window: 60 * 60 },          // invite codes typed from one network (contractor and inspector)
  reset: { max: 10, window: 60 * 60 },           // "Forgot password" from one network
  resetPerAccount: { max: 5, window: 24 * 3600 },// reset emails to one address a day
  phoneCode: { max: 5, window: 60 * 60 },        // WhatsApp codes requested from one network
  phoneCodePerNumber: { max: 5, window: 24 * 3600 }, // WhatsApp codes sent to one number a day
  identity: { max: 5, window: 60 * 60 },         // NIN/BVN checks from one network
  signUp: { max: 5, window: 60 * 60 },           // owner sign-ups from one network
  contact: { max: 5, window: 60 * 60 },          // contact form messages from one network
  apply: { max: 5, window: 60 * 60 },            // "Apply to inspect" forms from one network
} as const;
export type LimitName = keyof typeof LIMITS;

export const limitBy = (name: LimitName, key: string, message?: string) => limit(name, key, LIMITS[name].max, LIMITS[name].window, message);
