import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ContractorShell } from "@/components/ContractorShell";
import { Chip, Due, Pid, pidHref, SCHED, cStage } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { fundedAt, projectsForContractor, stagesFor } from "@/lib/queries";
import { fd, ngn, when } from "@/lib/format";

export const metadata = { title: "My projects" };

export default async function Page() {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.status === "active" || p.status === "complete");
  const ss = await stagesFor(ps.map((p) => p.id));
  const fat = await fundedAt(ps.map((p) => p.id));
  const owners = ps.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ps.map((p) => p.ownerId))) : [];
  return (
    <ContractorShell title="My projects" current="/contractor/projects">
      {ps.length ? ps.map((p) => {
        const mine = ss.filter((s) => s.projectId === p.id).sort((a, b) => a.idx - b.idx);
        return (
          <section className="card" key={p.id}>
            <div className="row between"><div><div style={{ marginBottom: 6 }}><Pid code={p.code} href={pidHref("contractor", p.id)} /></div><h2>{p.name}</h2><p className="mute">{p.address} · Owner: {owners.find((o) => o.id === p.ownerId)?.name}</p>
              <p className="sm">Project dates: <b>{p.startDate ? `${fd(p.startDate)} – ${fd(p.endDate)}` : "not set"}</b> <Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip> {p.scheduleStatus === "approved" ? <Due end={p.endDate} done={p.status === "complete"} label="Project due" /> : null} <Link className="btn alt small" href={`/contractor/dates?p=${p.id}`}>{p.scheduleStatus === "approved" || p.scheduleStatus === "submitted" ? "View dates" : "Set dates"}</Link></p></div>
              <Chip>{mine.filter((s) => s.status === "paid").length} of {mine.length} stages paid</Chip></div>
            <div className="scroll"><table className="stack"><thead><tr><th>Stage</th><th>Complete means</th><th className="r">Amount</th><th>Status</th></tr></thead><tbody>
              {mine.map((s) => <tr key={s.id}><td data-l="Stage">{s.idx + 1}. {s.name}{s.plannedEnd ? <div><Due end={s.plannedEnd} done={s.status === "paid"} /></div> : null}</td><td data-l="Complete means" className="sm">{s.completeMeans}</td><td data-l="Amount" className="r num">{ngn(s.amount)}</td><td data-l="Status"><Chip c={cStage(s)[1]}>{cStage(s)[0]}</Chip>{s.status === "funded" && fat.get(s.id) ? <div className="sm ok">Funded {when(fat.get(s.id))}</div> : null}</td></tr>)}
            </tbody></table></div>
            <Link className="btn act" href={`/contractor/projects/${p.id}`} style={{ marginTop: 10 }}>Open project</Link>
          </section>
        );
      }) : <section className="card"><p className="mute">No projects yet. You&apos;ll see a project here once you accept an invite.</p></section>}
    </ContractorShell>
  );
}
