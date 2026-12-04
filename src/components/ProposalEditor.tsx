"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { submitProposalAction } from "@/app/actions";

/** A stage as the editor holds it. Amount in naira (text, as typed). */
export type EdStage = { name: string; means: string; amount: string; adv: number; start: string; end: string };
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-GB");
const num = (s: string) => Number(s.replace(/[^\d]/g, "")) || 0;

/** The contractor's proposal: stages with a price, dates and an advance % each, sent to the owner to agree. */
export function ProposalEditor({ projectId, initial, options, max, cap, notes, templates }: {
  projectId: string; initial: EdStage[]; options: number[]; max: number; cap: number | null; notes?: Record<string, string> | null;
  templates: Record<string, { name: string; means: string; days: number }[]>;
}) {
  const [rows, setRows] = useState<EdStage[]>(initial.length ? initial : [{ name: "", means: "", amount: "", adv: 0, start: "", end: "" }]);
  const set = (i: number, k: keyof EdStage, v: string | number) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const fromTemplate = (k: string) => {
    let cur = add(new Date().toISOString().slice(0, 10), 7);
    setRows(templates[k].map((t) => { const e = add(cur, t.days - 1), r = { name: t.name, means: t.means, amount: "", adv: 0, start: cur, end: e }; cur = add(e, 1); return r; }));
  };
  const total = rows.reduce((t, r) => t + num(r.amount), 0), advTotal = rows.reduce((t, r) => t + (num(r.amount) * r.adv) / 100, 0);
  const full = cap != null && rows.length >= cap;
  return (
    <ActionForm action={submitProposalAction} hidden={{ projectId }}>
      {!initial.length ? <div className="row" style={{ marginBottom: 8 }}><span className="sm mute">Start from</span>{Object.keys(templates).map((k) => <button type="button" key={k} className="btn alt small" onClick={() => fromTemplate(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div> : null}
      {rows.map((r, i) => (
        <div className="pstage" key={i}>
          <div className="row between"><b>Stage {i + 1}</b>{rows.length > 1 ? <button type="button" className="btn alt small" aria-label={`Remove stage ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button> : null}</div>
          {notes?.[String(i)] ? <p className="sm bad" style={{ margin: "6px 0" }}><b>Owner asked:</b> {notes[String(i)]}</p> : null}
          <div className="field"><label htmlFor={`n${i}`}>Stage name</label><input id={`n${i}`} name="pName" value={r.name} onChange={(e) => set(i, "name", e.target.value)} required /></div>
          <div className="field"><label htmlFor={`m${i}`}>Complete means</label><input id={`m${i}`} name="pMeans" value={r.means} onChange={(e) => set(i, "means", e.target.value)} required /></div>
          <div className="pf">
            <div className="field" style={{ margin: 0 }}><label htmlFor={`a${i}`}>Price (₦)</label><input id={`a${i}`} name="pAmount" inputMode="numeric" value={r.amount} onChange={(e) => set(i, "amount", e.target.value)} required /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor={`v${i}`}>Advance when funded</label>
              <select id={`v${i}`} name="pAdv" value={r.adv} onChange={(e) => set(i, "adv", Number(e.target.value))}>{options.map((o) => <option key={o} value={o}>{o ? `${o}%${num(r.amount) ? ` · ${naira((num(r.amount) * o) / 100)}` : ""}` : "No advance"}</option>)}</select></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor={`s${i}`}>Start date</label><input id={`s${i}`} type="date" name="pStart" value={r.start} onChange={(e) => set(i, "start", e.target.value)} required /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor={`e${i}`}>End date (due)</label><input id={`e${i}`} type="date" name="pEnd" value={r.end} onChange={(e) => set(i, "end", e.target.value)} required /></div>
          </div>
        </div>
      ))}
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" className="btn alt small" disabled={full} onClick={() => { const l = rows.at(-1); const s = l?.end ? add(l.end, 1) : ""; setRows([...rows, { name: "", means: "", amount: "", adv: 0, start: s, end: s ? add(s, 20) : "" }]); }}>Add a stage</button>
        <span className="sm mute">{rows.length}{cap != null ? ` of ${cap}` : ""} milestones{full ? ". The owner's plan covers no more." : ""}</span>
      </div>
      <div className="capnote sm">Total <b className="num">{naira(total)}</b> · advances <b className="num">{naira(advTotal)}</b> paid as each stage is funded · the rest, <b className="num">{naira(total - advTotal)}</b>, after each inspection passes. The advance is at most {max}% of a stage.</div>
      <Submit>Send to the owner</Submit>
    </ActionForm>
  );
}
