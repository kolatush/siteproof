import Link from "next/link";
import { planOf } from "@/lib/config";
import { AdminShell } from "@/components/AdminShell";
import { Chip, Due, PROJ, Pid, pidHref, SCHED, STAGE } from "@/components/ui";
import { requireAdmin } from "@/lib/adminGuard";
import { allProjects, stagesFor, usersOfKind } from "@/lib/queries";
import { fd, ngn } from "@/lib/format";

export const metadata = { title: "Projects" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; st?: string; dt?: string; sg?: string }> }) {
  const a = await requireAdmin(["project", "accept"]);
  const { q = "", st = "", dt = "", sg = "" } = await searchParams;
  const [ps, owners] = await Promise.all([allProjects(), usersOfKind("owner")]);
  const ss = await stagesFor(ps.map((p) => p.id));
  const O = (id: string) => owners.find((o) => o.id === id);
  const needle = q.trim().toLowerCase();
  const SG: Record<string, [string, string[]]> = { funding: ["Awaiting funding", ["unfunded", "funding", "advance"]], building: ["Building", ["funded"]], inspection: ["Inspection under way", ["requested", "inspecting"]], review: ["SiteProof review", ["review"]], owner: ["With owner", ["report"]], disputed: ["Disputed or on hold", ["disputed", "reinspect", "decision", "hold"]], approved: ["Approved, releasing", ["approved"]], paid: ["Paid", ["paid"]] };
  const sgOk = (pid: string) => !SG[sg] || (sg === "paid" ? ss.some((s) => s.projectId === pid && s.status === "paid") : ss.some((s) => s.projectId === pid && SG[sg][1].includes(s.status)));
  const list = ps.filter((p) => sgOk(p.id) && (!st || p.status === st) && (!dt || p.scheduleStatus === dt) &&
    (!needle || [p.code, p.name, p.address, O(p.ownerId)?.name ?? "", p.contractorInviteName ?? ""].some((x) => x.toLowerCase().includes(needle))));
  return (
    <AdminShell a={a} title="Projects" current="/admin/projects">
      <section className="card">
        <form className="row" style={{ alignItems: "end" }}>
          <div className="field" style={{ flex: "2 1 240px", margin: 0 }}><label htmlFor="q">Search</label><input id="q" name="q" type="search" defaultValue={q} placeholder="Project ID, name, owner, contractor or address" /></div>
          <div className="field" style={{ flex: "1 1 160px", margin: 0 }}><label htmlFor="st">Status</label><select id="st" name="st" defaultValue={st}><option value="">All statuses</option>{Object.entries(PROJ).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="field" style={{ flex: "1 1 160px", margin: 0 }}><label htmlFor="dt">Dates</label><select id="dt" name="dt" defaultValue={dt}><option value="">Any</option>{Object.entries(SCHED).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <button className="btn alt">Filter</button>{SG[sg] ? <input type="hidden" name="sg" value={sg} /> : null}{q || st || dt || sg ? <Link className="btn alt" href="/admin/projects">Clear</Link> : null}
        </form>
      </section>
      <section className="card">
        <p className="sm mute">{list.length} of {ps.length} projects{SG[sg] ? <> · stages: <b>{SG[sg][0]}</b></> : null}</p>
        <div className="scroll"><table className="stack"><thead><tr><th>Project ID</th><th>Project</th><th>Owner</th><th>Plan</th><th>Status</th><th>Current stage</th><th className="r">Released</th><th /></tr></thead><tbody>
          {list.map((p) => {
            const mine = ss.filter((s) => s.projectId === p.id), cur = mine.find((s) => s.status !== "paid");
            return (
              <tr key={p.id}>
                <td data-l="Project ID"><Pid code={p.code} href={pidHref("admin", p.id)} /></td>
                <td data-l="Project">{p.name}<div className="sm mute">{p.address}</div>{p.startDate ? <div className="sm">{fd(p.startDate)} – {fd(p.endDate)}</div> : null}{p.scheduleStatus === "approved" ? <Due end={p.endDate} done={p.status === "complete"} label="Project due" /> : null}</td>
                <td data-l="Owner">{O(p.ownerId)?.name}</td>
                <td data-l="Plan">{planOf(p.plan).name}{p.extraMilestones ? <div className="sm mute">+{p.extraMilestones} extra milestones</div> : null}</td>
                <td data-l="Status"><Chip c={PROJ[p.status][1]}>{p.status === "submitted" && !p.setupFeeConfirmedAt ? "Setup fee to confirm" : PROJ[p.status][0]}</Chip><div style={{ marginTop: 4 }}><Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></div></td>
                <td data-l="Current stage">{cur ? <>{cur.idx + 1}. {cur.name}<div><Chip c={STAGE[cur.status][1]}>{STAGE[cur.status][0]}</Chip></div></> : "–"}</td>
                <td data-l="Released" className="r num">{ngn(mine.filter((s) => s.status === "paid").reduce((t, s) => t + s.amount, 0))}</td>
                <td><Link className="btn alt small" href={`/admin/projects/${p.id}`}>View</Link></td>
              </tr>
            );
          })}
        </tbody></table></div>
      </section>
    </AdminShell>
  );
}
