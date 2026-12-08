import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { Chip, Clip, Pid, pidHref } from "@/components/ui";
import { requireAdmin } from "@/lib/adminGuard";
import { adminData } from "@/lib/adminData";
import { when } from "@/lib/format";

export const metadata = { title: "Inspections" };
const ST: Record<string, [string, string]> = { assigned: ["Assigned, visit due", "act"], submitted: ["Report submitted", ""], published: ["Published to owner", "done"], aborted: ["Visit aborted", "hold"] };
const KIND: Record<string, string> = { standard: "Standard", spot: "Spot-check", reinspect: "Re-inspection" };

export default async function Page({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const a = await requireAdmin("project");
  const f = (await searchParams).f ?? "all";
  const { ins, P, S, U } = await adminData(a);
  const pick = (k: string) => ins.filter((x) => k === "all" || (k === "open" ? x.status === "assigned" : k === "done" ? x.status === "submitted" || x.status === "published" : x.status === "aborted"));
  const list = pick(f).sort((x, y) => y.assignedAt.getTime() - x.assignedAt.getTime());
  return (
    <AdminShell a={a} title="Inspections" current="/admin/inspections">
      <section className="card"><h2>Inspections</h2><p className="sm mute">Every visit SiteProof has assigned: standard inspections, spot-checks and re-inspections.</p>
        <div className="row" style={{ marginTop: 10 }}>{([["all", "All"], ["open", "In progress"], ["done", "Submitted"], ["aborted", "Aborted"]] as const).map(([k, l]) => <Link key={k} className={`btn small ${k === f ? "" : "alt"}`} href={`?f=${k}`}>{l} {pick(k).length}</Link>)}</div>
      </section>
      <section className="card">
        {list.length ? <div className="scroll"><table className="stack list"><thead><tr><th>Project ID</th><th>Project</th><th>Stage</th><th>Type</th><th>Inspector</th><th>Status</th><th>Due or sent</th><th /></tr></thead><tbody>
          {list.map((x) => { const p = P(x.projectId), s = S(x.stageId); return (
            <tr key={x.id}><td data-l="Project ID">{p ? <Pid code={p.code} href={pidHref("admin", p.id)} /> : null}</td><td data-l="Project" className="g"><Clip t={p?.name} /></td><td data-l="Stage" className="g"><Clip t={s ? `${s.idx + 1}. ${s.name}` : ""} w="n" /></td><td data-l="Type">{KIND[x.kind]}</td><td data-l="Inspector" className="g"><Clip t={U(x.inspectorId)?.name} w="n" /></td>
              <td data-l="Status"><Chip c={ST[x.status][1]}>{ST[x.status][0]}</Chip>{x.verdict ? <span className="sm mute"> · {x.verdict}</span> : null}</td><td data-l="Due or sent" className="sm">{x.submittedAt ? <span title={`Due ${when(x.deadline)}`}>Sent {when(x.submittedAt)}</span> : <>Due {when(x.deadline)}</>}</td>
              <td data-l=""><Link className="btn alt small rowgo" href={`/admin/projects/${x.projectId}${s ? `#s${s.idx + 1}` : ""}`}>View</Link></td></tr>); })}
        </tbody></table></div> : <p className="mute">No inspections in this view.</p>}
      </section>
    </AdminShell>
  );
}
