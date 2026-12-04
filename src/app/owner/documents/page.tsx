import { AgreementCard } from "@/components/AgreementCard";
import { OwnerShell } from "@/components/OwnerShell";
import { ProjectPick } from "@/components/ProjectPick";
import { Chip, Due, Pid, pidHref, PlanTag, SCHED } from "@/components/ui";
import { planOf } from "@/lib/config";
import { requireUser } from "@/lib/session";
import { projectsForOwner, stagesOf } from "@/lib/queries";
import { fd, ngn, when } from "@/lib/format";

export const metadata = { title: "Documents" };

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const o = await requireUser("owner");
  const ps = await projectsForOwner(o.id);
  const q = (await searchParams).p, p = ps.find((x) => x.id === q) ?? ps[0];
  const ss = p ? await stagesOf(p.id) : [];
  const tot = ss.reduce((t, s) => t + s.amount, 0);
  return (
    <OwnerShell title="Documents" current="/owner/documents">
      <ProjectPick projects={ps} current={p?.id ?? ""} />
      {p ? <div style={{ maxWidth: "47.5rem", marginBottom: 20 }}><AgreementCard p={p} who="owner" /></div> : null}
      {p ? <section className="card" style={{ maxWidth: "47.5rem" }}><h2>{p.name}</h2>
        <div className="kv"><span>Project ID</span><Pid code={p.code} href={pidHref("owner", p.id)} /></div>
        <div className="kv"><span>Subscribed plan</span><PlanTag name={planOf(p.plan).name} /></div>
        <div className="kv"><span>Owner signed the agreement</span><span className="sm">{p.ownerSignedAt ? when(p.ownerSignedAt) : when(p.createdAt)}</span></div>
        <div className="kv"><span>Contractor signed</span><span className={p.contractorSignedAt ? "sm ok" : "sm bad"}>{p.contractorSignedAt ? when(p.contractorSignedAt) : "Not yet"}</span></div>
        <div className="kv"><span>Project dates</span><span className="sm">{p.startDate ? `${fd(p.startDate)} – ${fd(p.endDate)}` : "Not set yet"} <Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></span></div>
        {p.scheduleStatus === "approved" ? <div className="kv"><span>Project due</span><Due end={p.endDate} done={p.status === "complete"} label="" /></div> : null}
        <div className="kv"><span>SiteProof accepted the project</span><span className={p.acceptedAt ? "sm ok" : "sm bad"}>{p.acceptedAt ? when(p.acceptedAt) : "Waiting"}</span></div>
        <h3 style={{ margin: "14px 0 6px" }}>Milestone agreement</h3>
        <div className="scroll"><table className="stack"><thead><tr><th>Stage</th><th>Complete means</th><th>Planned dates</th><th className="r">Amount</th></tr></thead><tbody>
          {ss.map((s) => <tr key={s.id}><td data-l="Stage">{s.idx + 1}. {s.name}</td><td data-l="Complete means" className="sm">{s.completeMeans}</td><td data-l="Planned dates" className="sm">{s.plannedStart ? `${fd(s.plannedStart)} – ${fd(s.plannedEnd)}` : "–"}</td><td data-l="Amount" className="r num">{ngn(s.amount)}</td></tr>)}
          <tr><td data-l="Stage"><b>Total</b></td><td /><td /><td data-l="Amount" className="r num"><b>{ngn(tot)}</b></td></tr>
        </tbody></table></div>
      </section> : <section className="card"><p className="mute">No projects yet.</p></section>}
    </OwnerShell>
  );
}
