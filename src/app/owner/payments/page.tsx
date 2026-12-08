import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { OwnerShell } from "@/components/OwnerShell";
import { ProjectPick } from "@/components/ProjectPick";
import { Chip, Clip, Pid, pidHref, PlanTag } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { paymentsOf, projectsForOwner, stagesOf } from "@/lib/queries";
import { feeKobo, money, ngn, when } from "@/lib/format";
import { REPORTING, planOf } from "@/lib/config";

export const metadata = { title: "Payments and fees" };

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const o = await requireUser("owner");
  const ps = await projectsForOwner(o.id);
  const q = (await searchParams).p, p = ps.find((x) => x.id === q) ?? ps[0];
  const [ss, pays, fees] = p ? await Promise.all([stagesOf(p.id), paymentsOf(p.id), db.select().from(schema.fees).where(inArray(schema.fees.projectId, ps.map((x) => x.id)))]) : [[], [], []];
  const ref = (sid: string) => pays.find((x) => x.stageId === sid && x.kind === "release" && x.externalRef)?.externalRef ?? pays.find((x) => x.stageId === sid && x.kind === "fund" && x.externalRef)?.externalRef ?? "–";
  const tot = ss.reduce((t, s) => t + s.amount, 0), rel = ss.filter((s) => s.status === "paid").reduce((t, s) => t + s.amount, 0);
  const own = fees.filter((f) => f.kind !== "escrow");
  return (
    <OwnerShell title="Payments and fees" current="/owner/payments">
      <ProjectPick projects={ps} current={p?.id ?? ""} />
      {p ? <section className="card"><div className="row between"><h2>Stage payments: {p.name}</h2><span className="row" style={{ gap: 8 }}><Pid code={p.code} href={pidHref("owner", p.id)} /><PlanTag name={planOf(p.plan).name} /></span></div><p className="sm mute">You pay the escrow partner directly. SiteProof only tells the partner when to release, after you approve.</p>
        <div className="scroll"><table className="stack list"><thead><tr><th>Stage</th><th className="r">Amount</th><th>Status</th><th>Escrow reference</th></tr></thead><tbody>
          {ss.map((s) => <tr key={s.id}><td data-l="Stage">{s.idx + 1}. {s.name}</td><td data-l="Amount" className="r num">{ngn(s.amount)}</td><td data-l="Status"><Chip c={s.status === "paid" ? "done" : s.status === "unfunded" ? "todo" : s.status === "funding" ? "act" : ""}>{s.status === "paid" ? "Released to contractor" : s.status === "unfunded" ? "Not funded" : s.status === "funding" ? "Sent to partner" : s.status === "advance" ? "Held, advance being paid" : "Held by partner"}</Chip></td><td data-l="Escrow reference" className="sm num">{ref(s.id)}</td></tr>)}
          <tr><td data-l="Stage"><b>Released so far</b></td><td data-l="Amount" className="r num"><b>{ngn(rel)}</b></td><td data-l="Status" className="sm mute">of {ngn(tot)}</td><td /></tr>
        </tbody></table></div></section> : <section className="card"><p className="mute">No projects yet.</p></section>}
      <section className="card"><h2>SiteProof fees, all projects</h2><p className="sm mute">Escrow handling is paid to the partner in naira.</p>
        <div className="scroll"><table className="stack list"><thead><tr><th>Date</th><th>Project</th><th>Plan</th><th>Charge</th><th className="r">Amount</th></tr></thead><tbody>
          {fees.slice().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((f) => <tr key={f.id}><td data-l="Date" className="sm num">{when(f.createdAt)}</td><td data-l="Project" className="sm">{(() => { const x = ps.find((y) => y.id === f.projectId); return x ? <Pid code={x.code} href={pidHref("owner", x.id)} /> : null; })()}</td><td data-l="Plan" className="sm">{planOf(ps.find((y) => y.id === f.projectId)?.plan ?? "").name}</td><td data-l="Charge" className="g"><Clip t={f.label} /></td><td data-l="Amount" className="r num">{money(f.amount, f.currency)}</td></tr>)}
          <tr><td data-l="Date"><b>SiteProof fees</b></td><td /><td /><td /><td data-l="Amount" className="r num"><b>{ngn(own.reduce((t, f) => t + feeKobo(f, REPORTING.ngnPerGbp), 0))}</b></td></tr>
        </tbody></table></div></section>
    </OwnerShell>
  );
}
