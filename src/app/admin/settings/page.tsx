import { desc, like, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { GeoForm, PricingForm } from "@/components/SettingsForms";
import { currentPrices, geoDefault } from "@/domain/settings";
import { requireAdmin } from "@/lib/adminGuard";
import { allProjects } from "@/lib/queries";
import { PLANS, SITE_RADIUS_M, type PlanKey } from "@/lib/config";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pricing and geo-tag" };

/* Super admin: plan pricing and the geo-tag radius. Every project keeps the prices and radius it was created with. */
export default async function Page() {
  const a = await requireAdmin("settings");
  const [prices, geo, ps, log] = await Promise.all([
    currentPrices(), geoDefault(), allProjects(),
    db.select().from(schema.auditLog).where(or(like(schema.auditLog.action, "Plan pricing changed%"), like(schema.auditLog.action, "Geo-tag radius changed%"))).orderBy(desc(schema.auditLog.at)).limit(20),
  ]);
  const plans = (Object.keys(PLANS) as PlanKey[]).filter((k) => !PLANS[k].hidden).map((k) => ({ key: k, name: PLANS[k].name, ...prices[k] }));
  return (
    <AdminShell a={a} title="Pricing and geo-tag" current="/admin/settings">
      <section className="card"><h2>Plan pricing</h2>
        <p className="sm mute">The setup fee and per-inspection fee for each plan. Owners prepay one inspection per stage with the setup fee. Spot-checks cost the per-inspection fee, and a dispute re-inspection costs half of it.</p>
        <PricingForm plans={plans} projects={ps.length} />
      </section>
      <section className="card"><h2>Geo-tag radius</h2>
        <p className="sm mute">New projects use <b>{geo} m</b>{geo === SITE_RADIUS_M ? " (the default)" : ` (the default is ${SITE_RADIUS_M} m)`}.</p>
        <GeoForm current={geo} projects={ps.map((p) => ({ id: p.id, code: p.code, name: p.name, geoRadiusM: p.geoRadiusM }))} />
      </section>
      <section className="card"><h2>Change history</h2>
        {log.length ? <div className="scroll"><table><thead><tr><th>When</th><th>By</th><th>Change</th><th>Detail</th></tr></thead><tbody>
          {log.map((l) => <tr key={l.id}><td data-l="When" className="sm num">{when(l.at)}</td><td data-l="By" className="sm">{l.actorLabel}</td><td data-l="Change">{l.action}</td><td data-l="Detail" className="sm">{l.detail}</td></tr>)}
        </tbody></table></div> : <p className="sm mute">No changes yet. Prices and the {SITE_RADIUS_M} m radius are the defaults.</p>}
      </section>
    </AdminShell>
  );
}
