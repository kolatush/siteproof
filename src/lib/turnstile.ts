/* Cloudflare Turnstile: a bot check on the public forms that most people never notice. Set NEXT_PUBLIC_TURNSTILE_SITE_KEY
   and TURNSTILE_SECRET_KEY in Vercel to turn it on. Without them (local, tests, a new environment) the check is skipped. */
import { fail, UserError } from "./errors";

export const turnstileOn = () => !!process.env.TURNSTILE_SECRET_KEY && !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const TURNSTILE_FIELD = "cf-turnstile-response";
const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Check the token the widget put in the form. Refuses when it's missing, used or fake. If Cloudflare can't be reached the
 *  form goes through, so an outage doesn't lock people out (the rate limits still apply). */
export async function checkTurnstile(token: string, ip?: string) {
  if (!turnstileOn()) return;
  if (!token) fail("Please wait for the security check under the form to finish, then try again.");
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token });
    if (ip) body.set("remoteip", ip);
    const r = await fetch(VERIFY, { method: "POST", body, signal: AbortSignal.timeout(5000), cache: "no-store" });
    const j = (await r.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!j.success) {
      console.warn("Turnstile refused:", j["error-codes"]?.join(", "));
      fail("The security check didn't pass. Refresh the page and try again.");
    }
  } catch (e) {
    if (e instanceof UserError) throw e;
    console.warn("Turnstile unreachable, letting the form through:", e instanceof Error ? e.message : e);
  }
}
