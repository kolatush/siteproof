import { Due } from "./ui";
import { fd, ngn } from "@/lib/format";
import { advanceKobo } from "@/lib/config";
import type { Stage } from "@/domain/common";

/** Milestone agreement with planned dates and due dates: shown on every project record. */
export function StageTable({ stages, approved }: { stages: Stage[]; approved: boolean }) {
  // Advance plan: show the agreed advance and when the rest is paid.
  const adv = stages.some((s) => s.advancePct > 0);
  return (
    <div className="scroll"><table className="stack"><thead><tr><th>Stage</th><th>Complete means</th><th>Planned dates</th><th className="r">Amount</th>{adv ? <th className="r">Advance when funded</th> : null}</tr></thead><tbody>
      {stages.map((s) => (
        <tr key={s.id}>
          <td data-l="Stage">{s.idx + 1}. {s.name}</td>
          <td data-l="Complete means" className="sm">{s.completeMeans}</td>
          <td data-l="Planned dates" className="sm">{s.plannedStart ? `${fd(s.plannedStart)} – ${fd(s.plannedEnd)}` : "–"}{approved && s.plannedEnd ? <div style={{ marginTop: 4 }}><Due end={s.plannedEnd} done={s.status === "paid"} /></div> : null}</td>
          <td data-l="Amount" className="r num">{ngn(s.amount)}</td>
          {adv ? <td data-l="Advance when funded" className="r num">{s.advancePct ? <>{ngn(advanceKobo(s))} <span className="sm mute">({s.advancePct}%)</span></> : "None"}</td> : null}
        </tr>
      ))}
      <tr className="tot"><td data-l="Total" colSpan={3}>Total</td><td data-l="Amount" className="r num">{ngn(stages.reduce((t, s) => t + s.amount, 0))}</td>{adv ? <td data-l="Advance when funded" className="r num">{ngn(stages.reduce((t, s) => t + advanceKobo(s), 0))}</td> : null}</tr>
    </tbody></table></div>
  );
}
