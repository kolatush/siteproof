import { Fragment } from "react";
import type { ProposedStage } from "@/db/schema";
import { advanceKobo } from "@/lib/config";
import { fd, ngn, when } from "@/lib/format";

export type Round = { id: string; round: number; stages: ProposedStage[]; submittedAt: Date; decision: string | null; notes: Record<string, string> | null; generalNote: string | null; reviewedAt: Date | null };

/** Shows a value, and what it was in the previous round when it changed. */
function Was({ now, was }: { now: string; was?: string }) {
  if (was === undefined || was === now) return <>{now}</>;
  return <><span className="was">{was}</span> <b className="chg">{now}</b></>;
}

/** One round of proposed stages, compared with the round before it, with the owner's notes on each stage. */
export function ProposalTable({ cur, prev, notes }: { cur: ProposedStage[]; prev?: ProposedStage[] | null; notes?: Record<string, string> | null }) {
  const total = (ss: ProposedStage[]) => ss.reduce((t, s) => t + s.amount, 0), advTotal = (ss: ProposedStage[]) => ss.reduce((t, s) => t + advanceKobo(s), 0);
  return (
    <div className="scroll"><table className="stack"><thead><tr><th>Stage</th><th>Dates</th><th className="r">Price</th><th className="r">Advance when funded</th></tr></thead><tbody>
      {cur.map((s, i) => {
        const p = prev?.[i], note = notes?.[String(i)];
        return (
          <Fragment key={i}>
            <tr>
              <td data-l="Stage"><b>{i + 1}. <Was now={s.name} was={p?.name} /></b><div className="sm mute">Complete means: <Was now={s.completeMeans} was={p?.completeMeans} /></div>{prev && !p ? <span className="chip act">New stage</span> : null}</td>
              <td data-l="Dates" className="sm"><Was now={`${fd(s.start)} – ${fd(s.end)}`} was={p ? `${fd(p.start)} – ${fd(p.end)}` : undefined} /></td>
              <td data-l="Price" className="r num"><Was now={ngn(s.amount)} was={p ? ngn(p.amount) : undefined} /></td>
              <td data-l="Advance when funded" className="r num"><Was now={s.advancePct ? `${s.advancePct}% · ${ngn(advanceKobo(s))}` : "None"} was={p ? (p.advancePct ? `${p.advancePct}% · ${ngn(advanceKobo(p))}` : "None") : undefined} /></td>
            </tr>
            {note ? <tr className="dealnote"><td colSpan={4} data-l="Owner's note"><span className="sm"><b>Owner asked:</b> {note}</span></td></tr> : null}
          </Fragment>
        );
      })}
      {prev && prev.length > cur.length ? <tr><td colSpan={4} className="sm mute">Removed since the last round: {prev.slice(cur.length).map((s) => s.name).join(", ")}</td></tr> : null}
      <tr className="tot"><td data-l="Total" colSpan={2}>Total</td><td data-l="Price" className="r num"><Was now={ngn(total(cur))} was={prev ? ngn(total(prev)) : undefined} /></td><td data-l="Advances" className="r num">{ngn(advTotal(cur))}</td></tr>
    </tbody></table></div>
  );
}

/** Every round so far, newest first, for the record. */
export function ProposalHistory({ rounds }: { rounds: Round[] }) {
  if (!rounds.length) return null;
  return (
    <details className="dealhist"><summary className="sm">History: {rounds.length} round{rounds.length === 1 ? "" : "s"}</summary>
      {rounds.slice().reverse().map((r) => {
        const n = Object.keys(r.notes ?? {}).map((k) => Number(k) + 1);
        return (
          <div className="kv" key={r.id}><span>Round {r.round}<div className="sm mute">Sent {when(r.submittedAt)}</div></span>
            <span className="sm">{r.stages.length} stages · {ngn(r.stages.reduce((t, s) => t + s.amount, 0))} · {r.decision === "accepted" ? <b className="ok">Agreed {when(r.reviewedAt)}</b> : r.decision === "changes" ? <><b className="bad">Changes asked {when(r.reviewedAt)}</b>{n.length ? ` on stage${n.length === 1 ? "" : "s"} ${n.join(", ")}` : ""}{r.generalNote ? `: ${r.generalNote}` : ""}</> : "With the owner"}</span></div>
        );
      })}
    </details>
  );
}
