/**
 * Which copy of SiteProof this is. Set APP_ENV on Vercel for each environment:
 *   production  the live site (www.siteproofsolutions.com), real data
 *   dev         where new changes are checked before they go live (dev.siteproofsolutions.com)
 *   sandbox     a practice copy with demo data and mock payments (sandbox.siteproofsolutions.com)
 * Without APP_ENV, Vercel preview builds count as dev and everything else as local.
 */
export type AppEnv = "production" | "dev" | "sandbox" | "local";

export function appEnv(env: Record<string, string | undefined> = process.env): AppEnv {
  const v = (env.APP_ENV ?? "").trim().toLowerCase();
  if (v === "production" || v === "dev" || v === "sandbox" || v === "local") return v;
  if (env.VERCEL_ENV === "production") return "production";
  if (env.VERCEL_ENV === "preview") return "dev";
  return "local";
}

export const APP_ENV = appEnv();

/** Text for the strip shown at the top of every page outside production. */
export function envBanner(e: AppEnv): string | null {
  if (e === "dev") return "Dev site: for testing changes. Data here is not real and may be reset.";
  if (e === "sandbox") return "Sandbox: practice copy with demo data. No real money, emails or messages.";
  return null;
}

/** Search engines should only index the live site. */
export const indexable = (e: AppEnv) => e === "production" || e === "local";
