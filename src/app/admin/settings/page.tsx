import { desc, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { Clip } from "@/components/ui";
import { GeoForm } from "@/components/SettingsForms";
import { geoDefault } from "@/domain/settings";
import { requireAdmin } from "@/lib/adminGuard";
import { allProjects } from "@/lib/queries";
import { SITE_RADIUS_M } from "@/lib/config";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Geo-tag settings" };

/* Super admin (Configuration > Geo-tag settings): the geo-tag radius. Every project keeps the radius it was created with, unless changed for that project. */
export default async function Page() {
  const a = await requireAdmin("settings");
  const [geo, ps, log] = await Promise.all([
    geoDefault(), allProjects(),
    db.select().from(schema.auditLog).where(like(schema.auditLog.action, "Geo-tag radius changed%")).orderBy(desc(schema.auditLog.at)).limit(20),
  ]);
  return (
    <AdminShell a={a} title="Geo-tag settings" current="/admin/settings">
      <section className="card"><h2>Geo-tag radius</h2>
        <p className="sm mute">New projects use <b>{geo} m</b>{geo === SITE_RADIUS_M ? " (the default)" : ` (the default is ${SITE_RADIUS_M} m)`}.</p>
        <GeoForm current={geo} projects={ps.map((p) => ({ id: p.id, code: p.code, name: p.name, geoRadiusM: p.geoRadiusM }))} />
      </section>
      <section className="card"><h2>Radius changes</h2>
        {log.length ? <div className="scroll"><table className="list"><thead><tr><th>When</th><th>By</th><th>Change</th><th>Detail</th></tr></thead><tbody>
          {log.map((l) => <tr key={l.id}><td data-l="When" className="sm num">{when(l.at)}</td><td data-l="By" className="sm">{l.actorLabel}</td><td data-l="Change">{l.action}</td><td data-l="Detail" className="sm g"><Clip t={l.detail} w="w" /></td></tr>)}
        </tbody></table></div> : <p className="sm mute">No changes yet. The {SITE_RADIUS_M} m radius is the default.</p>}
      </section>
    </AdminShell>
  );
}
