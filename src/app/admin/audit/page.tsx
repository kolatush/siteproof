import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { Clip } from "@/components/ui";
import { ActionForm, Submit } from "@/components/ActionForm";
import { dueScanAction } from "@/app/actions";
import { requireAdmin } from "@/lib/adminGuard";
import { when } from "@/lib/format";

export const metadata = { title: "Audit log" };

export default async function Page() {
  const a = await requireAdmin("audit");
  const rows = await db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.id)).limit(300);
  return (
    <AdminShell a={a} title="Audit log" current="/admin/audit">
      <section className="card"><div className="row between"><p className="sm mute" style={{ margin: 0 }}>Append-only. Entries can't be edited or deleted, by anyone.</p><ActionForm action={dueScanAction}><Submit small cls="alt">Run due-date alerts now</Submit></ActionForm></div>
        <div className="scroll"><table className="stack list"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>
          {rows.map((r) => <tr key={r.id}><td data-l="When" className="sm num">{when(r.at)}</td><td data-l="Who" className="sm">{r.actorLabel}</td><td data-l="Action"><b>{r.action}</b></td><td data-l="Detail" className="sm g"><Clip t={r.detail} w="w" /></td></tr>)}
        </tbody></table></div>
      </section>
    </AdminShell>
  );
}
