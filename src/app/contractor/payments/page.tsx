import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ContractorShell } from "@/components/ContractorShell";
import { Chip, Clip, Pid, pidHref } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { projectsForContractor, stagesFor } from "@/lib/queries";
import { ngn, when } from "@/lib/format";

export const metadata = { title: "Payments" };

export default async function Page() {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.status === "active" || p.status === "complete");
  const ss = (await stagesFor(ps.map((p) => p.id))).sort((a, b) => a.projectId.localeCompare(b.projectId) || a.idx - b.idx);
  const rel = ps.length ? await db.select().from(schema.payments).where(inArray(schema.payments.projectId, ps.map((p) => p.id))) : [];
  const F = (sid: string) => rel.find((x) => x.stageId === sid && x.kind === "fund" && x.status === "confirmed");
  const R = (sid: string) => rel.find((x) => x.stageId === sid && x.kind === "release" && x.status === "confirmed");
  const A = (sid: string) => rel.find((x) => x.stageId === sid && x.kind === "advance" && x.status === "confirmed");
  const paidTotal = rel.filter((x) => (x.kind === "release" || x.kind === "advance") && x.status === "confirmed").reduce((t, x) => t + x.amount, 0);
  return (
    <ContractorShell title="Payments" current="/contractor/payments">
      <section className="card"><h2>Stage payments</h2><p className="sm mute">Paid by the escrow partner after the owner approves the inspection report. On agreed-advance projects, the advance is paid when the stage is funded and the rest after the report is approved.</p>
        <div className="scroll"><table className="stack list"><thead><tr><th>Project</th><th>Stage</th><th className="r">Amount</th><th className="r">Advance</th><th>Status</th><th>Reference</th></tr></thead><tbody>
          {ss.map((s) => { const p = ps.find((x) => x.id === s.projectId)!, r = R(s.id); return (
            <tr key={s.id}><td data-l="Project"><Pid code={p.code} href={pidHref("contractor", p.id)} /></td><td data-l="Stage" className="g"><Clip t={`${s.idx + 1}. ${s.name}`} /></td><td data-l="Amount" className="r num">{ngn(s.amount)}</td><td data-l="Advance" className="r num sm">{A(s.id) ? <span title="Advance paid">{ngn(A(s.id)!.amount)}</span> : s.advancePct ? <span className="mute" title="Advance when funded">{s.advancePct}%</span> : "–"}</td>
              <td data-l="Status"><Chip c={s.status === "paid" || s.status === "funded" ? "done" : s.status === "approved" || s.status === "funding" ? "act" : s.status === "unfunded" ? "todo" : s.status === "hold" ? "hold" : ""}>{s.status === "paid" ? `Paid ${when(r?.confirmedAt)}` : s.status === "approved" ? "Approved, payment on the way" : s.status === "unfunded" ? "Not funded yet" : s.status === "funding" ? "Owner paid in, awaiting escrow confirmation" : s.status === "advance" ? "Funded, advance on the way" : s.status === "hold" ? "Held" : `Funded${F(s.id)?.confirmedAt ? " " + when(F(s.id)!.confirmedAt) : ""}, held by partner`}</Chip></td>
              <td data-l="Reference" className="sm num">{r?.externalRef ?? "–"}</td></tr>); })}
          <tr><td data-l="Project"><b>Paid to you</b></td><td /><td data-l="Amount" className="r num"><b>{ngn(paidTotal)}</b></td><td /><td data-l="Status" className="sm mute">of {ngn(ss.reduce((t, s) => t + s.amount, 0))} contract value</td><td /></tr>
        </tbody></table></div></section>
    </ContractorShell>
  );
}
