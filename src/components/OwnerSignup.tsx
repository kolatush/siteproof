"use client";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { checkOwnerIdentityAction, registerOwnerAction } from "@/app/actions";

const COUNTRIES = ["United Kingdom", "United States", "Canada", "Ireland", "United Arab Emirates", "Qatar", "Saudi Arabia"];
type Idv = { nin: string; bvn: string } | null;

function CreateBtn({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn act" disabled={disabled || pending}>{pending ? "Working…" : "Create account"}</button>;
}

/* Same two-step flow as the prototype: 1. your details, 2. verify identity (NIN and BVN). */
export function OwnerSignup() {
  const [step, setStep] = useState(0);
  const [d, setD] = useState({ name: "", email: "", phone: "", country: COUNTRIES[0], password: "", consent: false, nin: "", bvn: "" });
  const [msg, setMsg] = useState("");
  const [idv, setIdv] = useState<Idv>(null);
  const [checking, startCheck] = useTransition();
  const [state, formAction] = useActionState(registerOwnerAction, undefined);
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const v = e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setD((x) => ({ ...x, [k]: v }));
    if (k === "nin" || k === "bvn" || k === "name") setIdv(null);
  };
  const check = () => {
    if (!d.name.trim() || !/\S+@\S+\.\S+/.test(d.email) || !d.phone.trim()) return "Add your name, a valid email and a WhatsApp number.";
    if (d.password.length < 8 || !/\d/.test(d.password)) return "Choose a password of at least 8 characters, including a number.";
    if (!d.consent) return "Please accept the privacy notice to continue.";
    return "";
  };
  const next = () => { const e = check(); setMsg(e); if (!e) setStep(1); };
  const verify = () => startCheck(async () => {
    setMsg("");
    const f = new FormData(); f.set("name", d.name); f.set("nin", d.nin); f.set("bvn", d.bvn);
    const r = await checkOwnerIdentityAction(undefined, f);
    if (r?.error) { setMsg(r.error); setIdv(null); } else setIdv((r?.data as Idv) ?? null);
  });
  const ok = !!idv && idv.nin === "Verified" && idv.bvn === "Verified";
  const err = msg || state?.error;
  return (
    <div className="signup">
      <div className="signup-photo" role="img" aria-label="An owner checking her build on a laptop at home"><p>Watch your build in Nigeria from your sofa.<small>Verified stage reports, photos and video, wherever you live.</small></p></div>
      <section className="card">
        <div className="row between"><h1>Create your owner account</h1><Link className="btn alt" href="/signin/owner">Cancel</Link></div>
        <div className="steps wsteps">{["Your details", "Verify identity"].map((x, i) => <span key={x} className={i === step ? "on" : i < step ? "done" : ""}>{i + 1}. {x}</span>)}</div>
        {err ? <div className="alert err" role="alert">{err}</div> : null}
        <form action={formAction} onSubmit={(e) => { if (step === 0 || !ok) { e.preventDefault(); if (step === 0) next(); } }}>
          {Object.entries(d).map(([k, v]) => (step === 0 && k !== "nin" && k !== "bvn") || (step === 1 && (k === "nin" || k === "bvn")) ? null : <input key={k} type="hidden" name={k} value={k === "consent" ? (v ? "on" : "") : String(v)} />)}
          {step === 0 ? (<>
            <div className="two">
              <div className="field"><label htmlFor="s-name">Full name</label><input id="s-name" name="name" autoComplete="name" value={d.name} onChange={set("name")} /></div>
              <div className="field"><label htmlFor="s-email">Email</label><input id="s-email" name="email" type="email" autoComplete="email" value={d.email} onChange={set("email")} /></div>
              <div className="field"><label htmlFor="s-phone">WhatsApp number</label><input id="s-phone" name="phone" type="tel" autoComplete="tel" placeholder="+44 7700 900000" value={d.phone} onChange={set("phone")} /></div>
              <div className="field"><label htmlFor="s-country">Country you live in</label><select id="s-country" name="country" value={d.country} onChange={set("country")}>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></div>
              <div className="field"><label htmlFor="s-password">Password (8+ characters)</label><input id="s-password" name="password" type="password" autoComplete="new-password" value={d.password} onChange={set("password")} /></div>
            </div>
            <label className="row sm"><input type="checkbox" name="consent" checked={d.consent} onChange={set("consent")} style={{ width: 20, height: 20 }} />I agree to the privacy notice (NDPA 2023, GAID 2025, UK/EU GDPR) and to SiteProof processing my identity data for verification.</label>
          </>) : (<>
            <p className="mute">SiteProof verifies every owner once, when the account is created. Enter your National Identification Number and Bank Verification Number; a licensed identity provider checks both.</p>
            <div className="two">
              <div className="field"><label htmlFor="s-nin">NIN (11 digits)</label><input id="s-nin" name="nin" inputMode="numeric" maxLength={11} placeholder="12345678901" value={d.nin} onChange={set("nin")} /></div>
              <div className="field"><label htmlFor="s-bvn">BVN (11 digits)</label><input id="s-bvn" name="bvn" inputMode="numeric" maxLength={11} placeholder="22123456789" value={d.bvn} onChange={set("bvn")} /></div>
            </div>
            <div className="row"><button type="button" className="btn" onClick={verify} disabled={checking}>{checking ? "Checking…" : "Verify identity"}</button>
              {idv ? <><span className={idv.nin === "Verified" ? "ok" : "bad"}>NIN: {idv.nin}</span><span className={idv.bvn === "Verified" ? "ok" : "bad"}>BVN: {idv.bvn}</span></> : null}</div>
          </>)}
          <div className="row between" style={{ marginTop: 18 }}>
            <button type="button" className="btn alt" disabled={!step} onClick={() => { setMsg(""); setStep(0); }}>Back</button>
            {step === 0 ? <button type="button" className="btn" onClick={next}>Continue</button> : <CreateBtn disabled={!ok} />}
          </div>
        </form>
        <p className="sm mute" style={{ marginTop: 10 }}>After sign-up you can start a project. Each project gets its own Project ID; your identity is not checked again.</p>
      </section>
    </div>
  );
}
