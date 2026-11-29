"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { submitScheduleAction } from "@/app/actions";

type St = { id: string; idx: number; name: string; amount: string; start: string; end: string; days: number };
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const span = (a: string, b: string) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1 : 0);

export function ScheduleEditor({ projectId, start: s0, end: e0, stages: st0, editable }: { projectId: string; start: string; end: string; stages: St[]; editable: boolean }) {
  const [start, setStart] = useState(s0), [end, setEnd] = useState(e0), [stages, setStages] = useState(st0);
  const set = (i: number, k: "start" | "end", v: string) => setStages(stages.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const suggest = () => {
    const s = add(new Date().toISOString().slice(0, 10), 7);
    let cur = s;
    const next = stages.map((x) => { const e = add(cur, (x.days || 21) - 1); const r = { ...x, start: cur, end: e }; cur = add(e, 1); return r; });
    setStages(next); setStart(s); setEnd(add(cur, -1));
  };
  return (
    <ActionForm action={submitScheduleAction} hidden={{ projectId }}>
      <h3 style={{ margin: "6px 0" }}>Overall project</h3>
      <div className="row" style={{ gap: 12 }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="start">Start date</label><input id="start" name="start" type="date" value={start} onChange={(e) => setStart(e.target.value)} disabled={!editable} /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="end">End date (project due)</label><input id="end" name="end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} disabled={!editable} /></div>
        {span(start, end) ? <span className="sm mute">{span(start, end)} days</span> : null}
      </div>
      <h3 style={{ margin: "18px 0 6px" }}>Stages</h3>
      <div className="scroll"><table className="stack"><thead><tr><th>Stage</th><th>Start date</th><th>End date (due)</th><th className="r">Days</th></tr></thead><tbody>
        {stages.map((x, i) => (
          <tr key={x.id}>
            <td data-l="Stage">{x.idx + 1}. {x.name}<div className="sm mute">{x.amount}</div></td>
            <td data-l="Start date"><input type="date" aria-label={`Stage ${x.idx + 1} start`} name={`s:start:${x.id}`} value={x.start} onChange={(e) => set(i, "start", e.target.value)} disabled={!editable} /></td>
            <td data-l="End date"><input type="date" aria-label={`Stage ${x.idx + 1} end`} name={`s:end:${x.id}`} value={x.end} onChange={(e) => set(i, "end", e.target.value)} disabled={!editable} /></td>
            <td data-l="Days" className="r num">{span(x.start, x.end) || "–"}</td>
          </tr>
        ))}
      </tbody></table></div>
      {editable ? (
        <>
          <div className="row" style={{ marginTop: 14 }}><button type="button" className="btn alt" onClick={suggest}>Suggest dates from today</button><Submit>Send to owner for approval</Submit></div>
          <p className="sm mute" style={{ marginTop: 8 }}>Each stage must sit inside the overall dates and start no earlier than the stage before it.</p>
        </>
      ) : null}
    </ActionForm>
  );
}
