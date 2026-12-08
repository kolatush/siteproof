import { desc, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { Clip } from "@/components/ui";
import { PricingForm } from "@/components/SettingsForms";
import { currentPrices } from "@/domain/settings";
import { requireAdmin } from "@/lib/adminGuard";
import { allProjects } from "@/lib/queries";
import { PLANS, type PlanKey } from "@/lib/config";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan pricing" };

/* Super admin (Configuration > Plan pricing). Every project keeps the prices it was created with. */
export default async function Page() {
  const a = await requireAdmin("settings");
  const [prices, ps, log] = await Promise.all([
    currentPrices(), allProjects(),
    db.select().from(schema.auditLog).where(like(schema.auditLog.action, "Plan pricing changed%")).orderBy(desc(schema.auditLog.at)).limit(20),
  ]);
  const plans = (Object.keys(PLANS) as PlanKey[]).filter((k) => !PLANS[k].hidden).map((k) => ({ key: k, name: PLANS[k].name, ...prices[k] }));
  return (
    <AdminShell a={a} title="Plan pricing" current="/admin/pricing">
      <section className="card"><h2>Plan pricing</h2>
        <p className="sm mute">The setup fee and per-inspection fee for each plan. Owners prepay one inspection per stage with the setup fee. Spot-checks cost the per-inspection fee, and a dispute re-inspection costs half of it.</p>
        <PricingForm plans={plans} projects={ps.length} />
      </section>
      <section className="card"><h2>Price changes</h2>
        {log.length ? <div className="scroll"><table className="list"><thead><tr><th>When</th><th>By</th><th>Detail</th></tr></thead><tbody>
          {log.map((l) => <tr key={l.id}><td data-l="When" className="sm num">{when(l.at)}</td><td data-l="By" className="sm">{l.actorLabel}</td><td data-l="Detail" className="sm g"><Clip t={l.detail} w="w" /></td></tr>)}
        </tbody></table></div> : <p className="sm mute">No changes yet. Prices are the defaults.</p>}
      </section>
    </AdminShell>
  );
}
