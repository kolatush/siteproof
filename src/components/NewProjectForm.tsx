"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { MapView } from "./MapView";
import { createProjectAction } from "@/app/actions";

type Row = { name: string; means: string; amount: string };
export function NewProjectForm({ templates, plans }: { templates: Record<string, { name: string; means: string }[]>; plans: { key: string; label: string }[] }) {
  const [ll, setLl] = useState({ lat: "", lng: "" });
  const [locMsg, setLocMsg] = useState("");
  const pin = ll.lat && ll.lng && isFinite(+ll.lat) && isFinite(+ll.lng) ? { lat: +ll.lat, lng: +ll.lng } : null;
  const here = () => { setLocMsg("Finding your location…"); navigator.geolocation?.getCurrentPosition((p) => { setLl({ lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) }); setLocMsg(""); }, () => setLocMsg("Couldn't get your location. Tap the map instead."), { enableHighAccuracy: true, timeout: 10_000 }); };
  const [rows, setRows] = useState<Row[]>(templates.bungalow.map((t) => ({ name: t.name, means: t.means, amount: "" })));
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = rows.reduce((t, r) => t + (Number(r.amount.replace(/[^\d]/g, "")) || 0), 0);
  return (
    <ActionForm action={createProjectAction}>
      <section className="card"><h2>The project</h2>
        <div className="field"><label htmlFor="name">Project name</label><input id="name" name="name" placeholder="4-bed bungalow, Ajah" required /></div>
        <div className="field"><label htmlFor="address">Site address</label><input id="address" name="address" required /></div>
        <div className="field"><label>Site pin: click or tap the map, then drag the pin to the exact spot</label>
          <MapView className="pick" pin={pin} onPick={(p) => setLl({ lat: String(p.lat), lng: String(p.lng) })} />
          <div className="row" style={{ marginTop: 8 }}><button type="button" className="btn alt small" onClick={here}>Use my current location</button>{locMsg ? <span className="sm mute">{locMsg}</span> : null}</div>
        </div>
        <div className="row" style={{ gap: 12 }}>
          <div className="field" style={{ flex: 1 }}><label htmlFor="lat">Site latitude</label><input id="lat" name="lat" inputMode="decimal" placeholder="6.4698" value={ll.lat} onChange={(e) => setLl({ ...ll, lat: e.target.value })} /></div>
          <div className="field" style={{ flex: 1 }}><label htmlFor="lng">Site longitude</label><input id="lng" name="lng" inputMode="decimal" placeholder="3.5852" value={ll.lng} onChange={(e) => setLl({ ...ll, lng: e.target.value })} /></div>
        </div>
        <p className="sm mute">The site pin lets SiteProof check that inspection photos were taken on site.</p>
      </section>
      <section className="card"><div className="row between"><h2>Build plan</h2>
        <div className="row"><span className="sm mute">Start from</span>{Object.keys(templates).map((k) => <button type="button" key={k} className="btn alt small" onClick={() => setRows(templates[k].map((t) => ({ name: t.name, means: t.means, amount: "" })))}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div></div>
        <p className="sm mute">Each stage is paid only after an inspector confirms it's complete. Say clearly what "complete" means.</p>
        <div className="scroll"><table className="stack"><thead><tr><th>#</th><th>Stage</th><th>Complete means</th><th className="r">Amount (₦)</th><th /></tr></thead><tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td data-l="#">{i + 1}</td>
              <td data-l="Stage"><input aria-label={`Stage ${i + 1} name`} name="stageName" value={r.name} onChange={(e) => set(i, "name", e.target.value)} /></td>
              <td data-l="Complete means"><input aria-label={`Stage ${i + 1} complete means`} name="stageMeans" value={r.means} onChange={(e) => set(i, "means", e.target.value)} /></td>
              <td data-l="Amount" className="r"><input aria-label={`Stage ${i + 1} amount`} name="stageAmount" inputMode="numeric" value={r.amount} onChange={(e) => set(i, "amount", e.target.value)} style={{ textAlign: "right", maxWidth: 160 }} /></td>
              <td><button type="button" className="btn alt small" aria-label={`Remove stage ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button></td>
            </tr>
          ))}
          <tr className="tot"><td data-l="" /><td data-l="Total" colSpan={2}>Total</td><td data-l="Amount" className="r num">₦{total.toLocaleString("en-GB")}</td><td /></tr>
        </tbody></table></div>
        <button type="button" className="btn alt small" style={{ marginTop: 10 }} onClick={() => setRows([...rows, { name: "", means: "", amount: "" }])}>Add a stage</button>
      </section>
      <section className="card"><h2>Your contractor</h2>
        <p className="sm mute">We invite them only after SiteProof accepts the project.</p>
        <div className="field"><label htmlFor="cname">Name or company</label><input id="cname" name="cname" required /></div>
        <div className="field"><label htmlFor="cphone">Phone (WhatsApp)</label><input id="cphone" name="cphone" type="tel" required /></div>
        <div className="field"><label htmlFor="cemail">Email</label><input id="cemail" name="cemail" type="email" required /></div>
      </section>
      <section className="card"><h2>Plan and payment</h2>
        <div className="field"><label htmlFor="plan">Plan</label><select id="plan" name="plan">{plans.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></div>
        <label className="check"><input type="checkbox" name="escrow" defaultChecked /><span>Use the escrow partner for stage payments (recommended)</span></label>
        <div className="field"><label htmlFor="card">Card for SiteProof fees</label><input id="card" name="card" placeholder="Card details are collected by the payment provider" defaultValue="tok_visa" /><span className="hint">Placeholder until the card provider is connected.</span></div>
        <label className="check"><input type="checkbox" name="agree" /><span>I sign the milestone agreement: each stage is paid only after it's inspected and I approve it, or SiteProof decides a dispute.</span></label>
        <Submit>Pay setup fee and submit project</Submit>
      </section>
    </ActionForm>
  );
}
