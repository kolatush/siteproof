import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { GEO_RADIUS_MAX, GEO_RADIUS_MIN, INSPECTOR_IDLE_MAX_MINUTES, INSPECTOR_IDLE_MIN_MINUTES, INSPECTOR_IDLE_SECONDS, PLANS, SITE_RADIUS_M, type PlanKey } from "@/lib/config";
import { INSPECTOR_IDLE_KEY } from "@/lib/auth";
import { fail } from "@/lib/errors";
import { ngn } from "@/lib/format";
import { N } from "@/lib/notices/catalog";
import { audit, notify, notifyAdmins, type Executor, type User } from "./common";
import { getProject, requireCap } from "./guards";

/* Plan pricing and the geo-tag radius, set by the Super admin.
   Every project freezes its prices and radius when it is created, so a change here applies to new projects only.
   The radius of one chosen project can also be changed on its own. */

export type Prices = Record<string, { setupKobo: number; perInspectionKobo: number }>;
const PRICING = "pricing", GEO = "geo_radius_m";

async function read<T>(x: Executor, key: string): Promise<T | null> {
  const [r] = await x.select().from(schema.appSettings).where(eq(schema.appSettings.key, key));
  return (r?.value as T) ?? null;
}
async function write(x: Executor, key: string, value: unknown, by: string) {
  await x.insert(schema.appSettings).values({ key, value, updatedBy: by, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedBy: by, updatedAt: new Date() } });
}

/** Current prices for new projects, for every plan that can be chosen. */
export async function currentPrices(x: Executor = db): Promise<Prices> {
  const saved = (await read<Prices>(x, PRICING)) ?? {};
  return Object.fromEntries(Object.entries(PLANS).map(([k, p]) => [k, {
    setupKobo: saved[k]?.setupKobo ?? p.setupKobo, perInspectionKobo: saved[k]?.perInspectionKobo ?? p.perInspectionKobo,
  }]));
}
/** A plan as charged to a new project today: config limits with the current prices. */
export async function planNow(key: PlanKey, x: Executor = db) {
  const pr = (await currentPrices(x))[key];
  return { ...PLANS[key], setupKobo: pr.setupKobo, perInspectionKobo: pr.perInspectionKobo };
}
/** Geo-tag radius for new projects, in metres. */
export async function geoDefault(x: Executor = db) {
  return (await read<number>(x, GEO)) ?? SITE_RADIUS_M;
}

/** Super admin changes plan prices. They must acknowledge that only new projects are affected. */
export async function setPricing(actor: User | null, changes: Record<string, { setupNaira: number; perInspectionNaira: number }>, acknowledged: boolean) {
  const a = requireCap(actor, "settings");
  if (!acknowledged) fail("Tick the box to confirm only new projects are affected. Existing projects keep their current pricing.");
  return db.transaction(async (tx) => {
    const now = await currentPrices(tx), next: Prices = { ...now }, lines: string[] = [];
    for (const [k, v] of Object.entries(changes)) {
      if (!(k in PLANS) || PLANS[k as PlanKey].hidden) fail("Unknown plan");
      const setup = Math.round(v.setupNaira * 100), per = Math.round(v.perInspectionNaira * 100);
      if (!(setup > 0) || !(per > 0)) fail(`Enter a setup fee and a per-inspection fee above zero for ${PLANS[k as PlanKey].name}`);
      if (setup === now[k].setupKobo && per === now[k].perInspectionKobo) continue;
      const parts = [setup !== now[k].setupKobo ? `setup ${ngn(now[k].setupKobo)} → ${ngn(setup)}` : "", per !== now[k].perInspectionKobo ? `inspection ${ngn(now[k].perInspectionKobo)} → ${ngn(per)}` : ""];
      lines.push(`${PLANS[k as PlanKey].name}: ${parts.filter(Boolean).join(", ")}`);
      next[k] = { setupKobo: setup, perInspectionKobo: per };
    }
    if (!lines.length) fail("No price has changed");
    await write(tx, PRICING, next, a.id);
    const txt = lines.join("; ");
    await audit(tx, a, "Plan pricing changed (new projects only)", txt);
    await notifyAdmins(tx, "any", N.adminPricingChanged({ by: a.name, change: txt }));
    return lines.length;
  });
}

/** Super admin changes the geo-tag radius: for all new projects, or for one chosen project (which changes straight away). */
export async function setGeoRadius(actor: User | null, input: { metres: number; scope: "all" | "one" | ""; projectId?: string }) {
  const a = requireCap(actor, "settings");
  const m = Math.round(input.metres);
  if (!(m >= GEO_RADIUS_MIN && m <= GEO_RADIUS_MAX)) fail(`Enter a radius between ${GEO_RADIUS_MIN} and ${GEO_RADIUS_MAX.toLocaleString("en-GB")} metres`);
  if (input.scope !== "all" && input.scope !== "one") fail("Choose whether this applies to all new projects or just one project");
  return db.transaction(async (tx) => {
    if (input.scope === "all") {
      const from = await geoDefault(tx);
      if (from === m) fail(`New projects already use ${m} m`);
      await write(tx, GEO, m, a.id);
      await audit(tx, a, "Geo-tag radius changed for new projects", `${from} m → ${m} m · existing projects unchanged`);
      return { scope: "all" as const, from, to: m };
    }
    if (!input.projectId) fail("Choose the project");
    const p = await getProject(tx, input.projectId!);
    if (p.geoRadiusM === m) fail(`${p.code} already uses ${m} m`);
    await tx.update(schema.projects).set({ geoRadiusM: m }).where(eq(schema.projects.id, p.id));
    await audit(tx, a, "Geo-tag radius changed for one project", `${p.code} · ${p.geoRadiusM} m → ${m} m`, p.id);
    const open = await tx.select().from(schema.inspections).where(eq(schema.inspections.projectId, p.id));
    for (const i of open.filter((x) => x.status === "assigned")) await notify(tx, i.inspectorId, N.inspectorRadius({ p, metres: m }), ["Push"]);
    return { scope: "one" as const, code: p.code, from: p.geoRadiusM, to: m };
  });
}

/** Super admin changes how long any account (owners, contractors, admins, inspectors) waits without activity before signing out.
 *  It applies straight away: new sign-ins and everyone already signed in. */
export async function setInspectorIdle(actor: User | null, minutes: number) {
  const a = requireCap(actor, "settings");
  const m = Math.round(minutes);
  if (!(m >= INSPECTOR_IDLE_MIN_MINUTES && m <= INSPECTOR_IDLE_MAX_MINUTES)) fail(`Enter a timeout between ${INSPECTOR_IDLE_MIN_MINUTES} and ${INSPECTOR_IDLE_MAX_MINUTES} minutes`);
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(schema.appSettings).where(eq(schema.appSettings.key, INSPECTOR_IDLE_KEY));
    const from = Math.round((typeof r?.value === "number" ? r.value : INSPECTOR_IDLE_SECONDS) / 60);
    if (from === m) fail(`Accounts already sign out after ${mins(m)}`);
    await write(tx, INSPECTOR_IDLE_KEY, m * 60, a.id);
    await tx.update(schema.sessions).set({ idleSeconds: m * 60 });
    await audit(tx, a, IDLE_AUDIT, `${mins(from)} → ${mins(m)} · applies to everyone already signed in`);
    return { from, to: m };
  });
}
/** Audit action for a timeout change. The old name is kept so earlier changes still show on the Configuration page. */
export const IDLE_AUDIT = "Inactivity timeout changed", IDLE_AUDIT_OLD = "Inspector app timeout changed";
export const mins = (m: number) => `${m} minute${m === 1 ? "" : "s"}`;
