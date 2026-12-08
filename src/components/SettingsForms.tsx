"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { setGeoRadiusAction, setInspectorIdleAction, setPricingAction } from "@/app/actions";

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-GB");
type PlanRow = { key: string; name: string; setupKobo: number; perInspectionKobo: number };

/** Super admin: change plan prices. New projects only, and the admin must tick that they understand. */
export function PricingForm({ plans, projects }: { plans: PlanRow[]; projects: number }) {
  const [v, setV] = useState(() => Object.fromEntries(plans.map((p) => [p.key, { setup: String(p.setupKobo / 100), per: String(p.perInspectionKobo / 100) }])));
  const changed = plans.filter((p) => Number(v[p.key].setup) * 100 !== p.setupKobo || Number(v[p.key].per) * 100 !== p.perInspectionKobo);
  return (
    <ActionForm action={setPricingAction} hidden={{ plans: plans.map((p) => p.key).join(",") }}>
      <div className="scroll"><table><thead><tr><th>Plan</th><th className="r">Setup fee now</th><th>New setup fee (₦)</th><th className="r">Per inspection now</th><th>New per inspection (₦)</th></tr></thead><tbody>
        {plans.map((p) => (
          <tr key={p.key}>
            <td data-l="Plan"><b>{p.name}</b></td>
            <td data-l="Setup now" className="r num">{naira(p.setupKobo)}</td>
            <td data-l="New setup"><input aria-label={`${p.name} setup fee in naira`} name={`setup:${p.key}`} inputMode="numeric" value={v[p.key].setup} onChange={(e) => setV({ ...v, [p.key]: { ...v[p.key], setup: e.target.value.replace(/[^\d]/g, "") } })} /></td>
            <td data-l="Per inspection now" className="r num">{naira(p.perInspectionKobo)}</td>
            <td data-l="New per inspection"><input aria-label={`${p.name} per-inspection fee in naira`} name={`per:${p.key}`} inputMode="numeric" value={v[p.key].per} onChange={(e) => setV({ ...v, [p.key]: { ...v[p.key], per: e.target.value.replace(/[^\d]/g, "") } })} /></td>
          </tr>
        ))}
      </tbody></table></div>
      <div className="alert err" style={{ marginTop: 12 }}>
        Only new projects are affected. The {projects} existing project{projects === 1 ? "" : "s"} keep the prices they were set up with, including their spot-check and dispute re-inspection fees.
      </div>
      {changed.length ? <p className="sm">Changing: {changed.map((p) => `${p.name} (setup ${naira(p.setupKobo)} → ₦${Number(v[p.key].setup).toLocaleString("en-GB")}, inspection ${naira(p.perInspectionKobo)} → ₦${Number(v[p.key].per).toLocaleString("en-GB")})`).join("; ")}.</p> : <p className="sm mute">Edit a price to change it.</p>}
      <label className="check"><input type="checkbox" name="ack" /><span>I understand this applies to new projects only. Existing projects continue on their current pricing.</span></label>
      <Submit>Confirm price change</Submit>
    </ActionForm>
  );
}

/** Super admin: change the geo-tag radius, for all new projects or for one chosen project. */
export function GeoForm({ current, projects }: { current: number; projects: { id: string; code: string; name: string; geoRadiusM: number }[] }) {
  const [scope, setScope] = useState<"" | "all" | "one">("");
  const [pid, setPid] = useState("");
  const sel = projects.find((p) => p.id === pid);
  // React resets the form after a successful save; clear the choice with it.
  return (
    <div onReset={() => { setScope(""); setPid(""); }}><ActionForm action={setGeoRadiusAction}>
      <div className="field"><label htmlFor="metres">Radius in metres</label><input id="metres" name="metres" type="number" min={10} max={1000} defaultValue={current} /><span className="hint">Photos and video must be taken within this distance of the owner&apos;s site pin. Between 10 and 1,000 m.</span></div>
      <fieldset style={{ border: 0, padding: 0, margin: "0 0 12px" }}><legend className="sm"><b>Apply this to all projects, or just one?</b></legend>
        <label className="check"><input type="radio" name="scope" value="all" checked={scope === "all"} onChange={() => setScope("all")} /><span>All projects: new projects only. Existing projects keep their radius.</span></label>
        <label className="check"><input type="radio" name="scope" value="one" checked={scope === "one"} onChange={() => setScope("one")} /><span>Just one project: choose it below. It changes straight away for that project.</span></label>
      </fieldset>
      {scope === "one" ? <div className="field"><label htmlFor="projectId">Project</label>
        <select id="projectId" name="projectId" value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choose a project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name} ({p.geoRadiusM} m)</option>)}</select>
        {sel ? <span className="hint">{sel.code} uses {sel.geoRadiusM} m now.</span> : null}</div> : null}
      <Submit>Confirm geo-tag radius</Submit>
    </ActionForm></div>
  );
}

/** Super admin: how long the inspector app waits without activity before it signs the inspector out. */
export function IdleForm({ current, min, max, def }: { current: number; min: number; max: number; def: number }) {
  return (
    <ActionForm action={setInspectorIdleAction}>
      <div className="field" style={{ maxWidth: 320 }}><label htmlFor="minutes">Sign out after (minutes)</label><input id="minutes" name="minutes" type="number" min={min} max={max} step={1} defaultValue={current} /><span className="hint">Between {min} and {max} minutes. SiteProof&apos;s default is {def} minutes.</span></div>
      <Submit>Save the timeout</Submit>
    </ActionForm>
  );
}
