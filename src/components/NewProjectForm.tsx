"use client";
import { useRef, useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { MapView } from "./MapView";
import { createProjectAction } from "@/app/actions";
import { findAddress } from "@/lib/maps";

type Row = { name: string; means: string; amount: string };
/** A plan as the form needs it. max is null when the plan has no milestone limit. Amounts in kobo. */
export type FormPlan = { key: string; name: string; who: string; setup: number; per: number; max: number | null; extra: number; div: number | null };

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-GB");
const capLine = (p: FormPlan, extra = 0) => p.max == null ? "unlimited project milestones" : `up to ${p.max + extra} project milestones${extra ? ` (${p.max} in the plan + ${extra} extra)` : ""}`;

export type FormModel = { key: "escrow" | "advance"; name: string; short: string };

export function NewProjectForm({ templates, plans, models }: { templates: Record<string, { name: string; means: string }[]>; plans: FormPlan[]; models: FormModel[] }) {
  const [model, setModel] = useState<"escrow" | "advance">("escrow");
  const adv = model === "advance";
  const form = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<"details" | "checkout">("details");
  const [planKey, setPlanKey] = useState(plans.find((p) => p.key === "standard")?.key ?? plans[0].key);
  const plan = plans.find((p) => p.key === planKey)!;
  const [ll, setLl] = useState({ lat: "", lng: "" });
  const [locMsg, setLocMsg] = useState("");
  const [address, setAddress] = useState("");
  const find = async () => {
    if (!address.trim()) { setLocMsg("Type the site address first."); return; }
    setLocMsg("Finding the address…");
    try {
      const r = await findAddress(address);
      if (!r) { setLocMsg("Couldn't find that address. Tap the map instead."); return; }
      setLl({ lat: String(r.lat), lng: String(r.lng) }); setLocMsg(`Pin dropped at ${r.label}. Drag it to the exact spot.`);
    } catch { setLocMsg("Address search isn't working right now. Tap the map instead."); }
  };
  const pin = ll.lat && ll.lng && isFinite(+ll.lat) && isFinite(+ll.lng) ? { lat: +ll.lat, lng: +ll.lng } : null;
  const here = () => { setLocMsg("Finding your location…"); navigator.geolocation?.getCurrentPosition((p) => { setLl({ lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) }); setLocMsg(""); }, () => setLocMsg("Couldn't get your location. Tap the map instead."), { enableHighAccuracy: true, timeout: 10_000 }); };
  const [rows, setRows] = useState<Row[]>(templates.bungalow.map((t) => ({ name: t.name, means: t.means, amount: "" })));
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = rows.reduce((t, r) => t + (Number(r.amount.replace(/[^\d]/g, "")) || 0), 0);
  // Milestone limits: stages beyond the plan's allowance are extra milestones, paid at checkout.
  const needed = plan.max == null || adv ? 0 : Math.max(0, rows.length - plan.max);
  const [wantExtra, setWantExtra] = useState(0);
  const extra = plan.max == null ? 0 : Math.max(wantExtra, needed);
  const cap = plan.max == null ? Infinity : plan.max + extra;
  const atCap = plan.max != null && rows.length >= plan.max;
  // Inspection fees are prepaid: one per stage. On the advance plan they are paid when the owner agrees the stages.
  const nInsp = adv ? 0 : rows.length;
  const due = plan.setup + extra * plan.extra + nInsp * plan.per;
  const toCheckout = () => {
    const el = form.current?.closest("form");
    if (el && !el.reportValidity()) return;
    setStep("checkout"); scrollTo(0, 0);
  };
  const details = step === "details";
  return (
    <ActionForm action={createProjectAction}>
      <div ref={form} />
      <input type="hidden" name="plan" value={planKey} />
      <input type="hidden" name="extra" value={extra} />
      <input type="hidden" name="model" value={model} />
      <div style={details ? undefined : { display: "none" }}>
        <section className="card"><h2>Plan</h2>
          <p className="sm"><b>One plan per project.</b> The plan you choose and pay for covers this project only. Every new project needs its own plan and setup payment.</p>
          <div className="plans" role="radiogroup" aria-label="Plan">
            {plans.map((p) => (
              <button type="button" key={p.key} role="radio" aria-checked={p.key === planKey} className="plan" onClick={() => setPlanKey(p.key)}>
                <b>{p.name}</b>
                <span className="pprc"><span className="num">{naira(p.setup)}</span> setup + <span className="num">{naira(p.per)}</span> per inspection</span>
                <span className="sm mute">{p.who}</span>
                <span className="sm pms"><strong>{p.max == null ? "Unlimited project milestones" : `Up to ${p.max} project milestones`}</strong>{p.max != null ? <span className="mute">Extra milestones <span className="num">{naira(p.extra)}</span> each</span> : null}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="card"><h2>How will your contractor be paid?</h2>
          <div className="plans models" role="radiogroup" aria-label="Payment model">
            {models.map((m) => (
              <button type="button" key={m.key} role="radio" aria-checked={m.key === model} className="plan" onClick={() => setModel(m.key)}>
                <b>{m.name}</b><span className="sm mute">{m.short}</span>
              </button>
            ))}
          </div>
          {adv ? <p className="sm" style={{ marginBottom: 0 }}>You don&apos;t set the stages now. Once SiteProof confirms your setup fee, we invite your contractor to propose them. You review each round and agree it, or send it back with notes. The advance is capped at 60% of a stage.</p> : null}
        </section>
        <section className="card"><h2>The project</h2>
          <div className="field"><label htmlFor="name">Project name</label><input id="name" name="name" placeholder="4-bed bungalow, Ajah" required /></div>
          <div className="field"><label htmlFor="address">Site address</label><input id="address" name="address" required value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(); } }} /></div>
          <div className="field"><label>Site pin: click or tap the map, then drag the pin to the exact spot</label>
            <MapView className="pick" pin={pin} onPick={(p) => setLl({ lat: String(p.lat), lng: String(p.lng) })} />
            <div className="row" style={{ marginTop: 8 }}><button type="button" className="btn alt small" onClick={find}>Find the address on the map</button><button type="button" className="btn alt small" onClick={here}>Use my current location</button>{locMsg ? <span className="sm mute">{locMsg}</span> : null}</div>
          </div>
          <div className="row" style={{ gap: 12 }}>
            <div className="field" style={{ flex: 1 }}><label htmlFor="lat">Site latitude</label><input id="lat" name="lat" inputMode="decimal" placeholder="6.4698" value={ll.lat} onChange={(e) => setLl({ ...ll, lat: e.target.value })} /></div>
            <div className="field" style={{ flex: 1 }}><label htmlFor="lng">Site longitude</label><input id="lng" name="lng" inputMode="decimal" placeholder="3.5852" value={ll.lng} onChange={(e) => setLl({ ...ll, lng: e.target.value })} /></div>
          </div>
          <p className="sm mute">The site pin lets SiteProof check that inspection photos were taken on site.</p>
        </section>
        <section className="card" style={adv ? { display: "none" } : undefined}><fieldset disabled={adv} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}><div className="row between"><h2>Build plan</h2>
          <div className="row"><span className="sm mute">Start from</span>{Object.keys(templates).map((k) => <button type="button" key={k} className="btn alt small" onClick={() => setRows(templates[k].map((t) => ({ name: t.name, means: t.means, amount: "" })))}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div></div>
          <p className="sm mute">Your {plan.name} plan covers {capLine(plan)}. Each stage is paid only after an inspector confirms it&apos;s complete. Say clearly what &quot;complete&quot; means.</p>
          <div className="scroll"><table className="stack"><thead><tr><th>#</th><th>Stage</th><th>Complete means</th><th className="r">Amount (₦)</th><th /></tr></thead><tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td data-l="#">{i + 1}{plan.max != null && i >= plan.max ? <div className="sm" style={{ color: "var(--pin)" }}>Extra</div> : null}</td>
                <td data-l="Stage"><input aria-label={`Stage ${i + 1} name`} name="stageName" value={r.name} onChange={(e) => set(i, "name", e.target.value)} /></td>
                <td data-l="Complete means"><input aria-label={`Stage ${i + 1} complete means`} name="stageMeans" value={r.means} onChange={(e) => set(i, "means", e.target.value)} /></td>
                <td data-l="Amount" className="r"><input aria-label={`Stage ${i + 1} amount`} name="stageAmount" inputMode="numeric" value={r.amount} onChange={(e) => set(i, "amount", e.target.value)} style={{ textAlign: "right", maxWidth: 160 }} /></td>
                <td><button type="button" className="btn alt small" aria-label={`Remove stage ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button></td>
              </tr>
            ))}
            <tr className="tot"><td data-l="" /><td data-l="Total" colSpan={2}>Total</td><td data-l="Amount" className="r num">₦{total.toLocaleString("en-GB")}</td><td /></tr>
          </tbody></table></div>
          {needed ? <div className="capnote sm">You have {rows.length} stages. The {plan.name} plan covers {plan.max}, so {needed} extra milestone{needed === 1 ? "" : "s"} ({naira(needed * plan.extra)}) will be added to your payment at checkout.</div>
            : atCap ? <div className="capnote sm">You&apos;ve used all {plan.max} milestones on the {plan.name} plan. Each extra milestone is <b className="num">{naira(plan.extra)}</b>, paid at checkout.</div> : null}
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className={"btn small " + (atCap ? "act" : "alt")} onClick={() => setRows([...rows, { name: "", means: "", amount: "" }])}>{atCap ? `Add a milestone · ${naira(plan.extra)}` : "Add a stage"}</button>
            <span className="sm mute">{rows.length} of {cap === Infinity ? "unlimited" : cap} milestones</span>
          </div>
        </fieldset></section>
        <section className="card"><h2>Your contractor</h2>
          <p className="sm mute">{adv ? "We invite them once SiteProof confirms your setup fee." : "We invite them only after SiteProof accepts the project."}</p>
          <div className="field"><label htmlFor="cname">Name or company</label><input id="cname" name="cname" required /></div>
          <div className="field"><label htmlFor="cphone">Phone (WhatsApp)</label><input id="cphone" name="cphone" type="tel" required /></div>
          <div className="field"><label htmlFor="cemail">Email</label><input id="cemail" name="cemail" type="email" required /></div>
        </section>
        <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn act" onClick={toCheckout}>Continue to checkout</button></div>
      </div>

      <div style={details ? { display: "none" } : undefined}>
        <section className="card">
          <div className="row between" style={{ alignItems: "flex-start" }}><div><p className="kick">Checkout</p><h2 style={{ margin: 0 }}>{plan.name} plan</h2><p className="mute" style={{ margin: "4px 0 0" }}>One plan for this project only</p></div>
            <button type="button" className="btn alt" onClick={() => { setStep("details"); scrollTo(0, 0); }}>Back to the project</button></div>
          <div className="cogrid">
            <div>
              {plan.max != null ? <div className="cobox"><h3>Do you want to add more milestones?</h3>
                <p className="sm">The {plan.name} plan covers up to {plan.max} project milestones. Each extra milestone is <b className="num">{naira(plan.extra)}</b> (the {naira(plan.setup)} setup fee ÷ {plan.div}).{needed ? ` Your build plan has ${rows.length} stages, so at least ${needed} ${needed === 1 ? "is" : "are"} needed.` : ""}{adv ? " Your contractor can propose up to this many stages." : ""}</p>
                <div className="row" style={{ gap: 14 }}>
                  <div className="stepper" role="group" aria-label="Number of extra milestones">
                    <button type="button" className="btn alt" aria-label="One fewer" disabled={extra <= needed} onClick={() => setWantExtra(Math.max(needed, extra - 1))}>−</button>
                    <span className="num" aria-live="polite">{extra}</span>
                    <button type="button" className="btn alt" aria-label="One more" disabled={extra >= 50} onClick={() => setWantExtra(extra + 1)}>+</button>
                  </div>
                  <span className="sm">This project will allow <b>{capLine(plan, extra)}</b>.</span>
                </div>
                <p className="sm mute" style={{ margin: "8px 0 0" }}>Inspections on extra milestones are prepaid at the plan&apos;s {naira(plan.per)} per inspection, like every other stage.</p></div>
                : <div className="cobox"><h3>Unlimited milestones</h3><p className="sm" style={{ margin: 0 }}>Engineer-grade has no milestone limit, so there&apos;s nothing extra to add.</p></div>}
              <div className="cobox"><h3>Payment</h3>
                <label className="check"><input type="checkbox" name="escrow" defaultChecked /><span>Use the escrow partner for stage payments (recommended)</span></label>
                <div className="field"><label htmlFor="card">Card for SiteProof fees</label><input id="card" name="card" placeholder="Card details are collected by the payment provider" defaultValue="tok_visa" /><span className="hint">Placeholder until the card provider is connected.</span></div>
                <label className="check"><input type="checkbox" name="agree" /><span>{adv ? "I sign the milestone agreement: I'll agree the stages, prices, dates and advances with my contractor. Each stage's agreed advance is paid when it's funded, and the rest only after it's inspected and I approve it, or SiteProof decides a dispute." : "I sign the milestone agreement: each stage is paid only after it's inspected and I approve it, or SiteProof decides a dispute."}</span></label>
              </div>
            </div>
            <aside className="cobox cosum"><h3>Order summary</h3>
              <table><tbody>
                <tr><td className="sm">{plan.name} plan setup fee (covers {capLine(plan)})</td><td className="r num">{naira(plan.setup)}</td></tr>
                {extra ? <tr><td className="sm">Extra project milestones: {extra} × {naira(plan.extra)}</td><td className="r num">{naira(extra * plan.extra)}</td></tr> : null}
                {nInsp ? <tr><td className="sm">Inspection fees, prepaid: {nInsp} stage{nInsp === 1 ? "" : "s"} × {naira(plan.per)}</td><td className="r num">{naira(nInsp * plan.per)}</td></tr> : null}
                <tr className="tot"><td><b>Total</b></td><td className="r num"><b>{naira(due)}</b></td></tr>
              </tbody></table>
              <p className="sm mute">Paid to SiteProof. {adv ? `Inspection fees (${naira(plan.per)} per stage) are prepaid when you agree the stages.` : "One inspection per stage is included."} Spot-checks you ask for cost {naira(plan.per)} each, and a dispute re-inspection {naira(Math.round(plan.per / 2))}. Stage money goes to the escrow partner later, stage by stage.</p>
              <Submit>Pay {naira(due)} and submit project</Submit>
            </aside>
          </div>
        </section>
      </div>
    </ActionForm>
  );
}
