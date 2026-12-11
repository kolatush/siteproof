"use client";
import Link from "next/link";
import { useActionState, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { checkOwnerIdentityAction, registerOwnerAction, sendPhoneCodeAction, verifyPhoneCodeAction } from "@/app/actions";
import { Turnstile } from "./Turnstile";
import { BY_CODE, COUNTRIES, countryByCode, countryByName, intlNumber } from "@/lib/countries";

type Idv = { nin: string; bvn: string } | null;

function CreateBtn({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn act" disabled={disabled || pending}>{pending ? "Working…" : "Create account"}</button>;
}

/* Same two-step flow as the prototype: 1. your details, 2. verify identity (NIN and BVN). */
export function OwnerSignup() {
  const [step, setStep] = useState(0);
  const [d, setD] = useState({ name: "", email: "", dial: "", local: "", country: "", password: "", consent: false, nin: "", bvn: "" });
  const [dialTouched, setDialTouched] = useState(false);
  const dial = countryByCode(d.dial)?.dial ?? "";
  const phone = dial ? intlNumber(dial, d.local) : "";
  // WhatsApp check: the token from "Send code", the code typed, and the number it confirmed (cleared when the number changes).
  const [wa, setWa] = useState({ token: "", code: "", sentTo: "", ok: "" });
  const [waBusy, startWa] = useTransition();
  const waOk = !!phone && wa.ok === phone;
  const sendCode = () => startWa(async () => {
    setMsg("");
    if (!phone) { setMsg(dial ? `Enter your WhatsApp number after ${dial}, without the country code.` : "Choose the country code for your WhatsApp number."); return; }
    const f = new FormData(); f.set("phone", phone);
    f.set("cf-turnstile-response", (formRef.current?.querySelector<HTMLInputElement>('[name="cf-turnstile-response"]')?.value) ?? "");
    const r = await sendPhoneCodeAction(undefined, f);
    setBot((n) => n + 1); // a bot-check token works once: get a fresh one for "Create account"
    if (r?.error) setMsg(r.error); else setWa({ token: r?.data?.token ?? "", code: "", sentTo: phone, ok: "" });
  });
  const checkCode = () => startWa(async () => {
    setMsg("");
    const f = new FormData(); f.set("token", wa.token); f.set("code", wa.code);
    const r = await verifyPhoneCodeAction(undefined, f);
    if (r?.error) setMsg(r.error); else setWa((x) => ({ ...x, ok: r?.data?.phone ?? "" }));
  });
  const [msg, setMsg] = useState("");
  const [bot, setBot] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [idv, setIdv] = useState<Idv>(null);
  const [checking, startCheck] = useTransition();
  const [state, formAction] = useActionState(registerOwnerAction, undefined);
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const v = e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setD((x) => ({ ...x, [k]: v, ...(k === "country" && !dialTouched ? { dial: countryByName(String(v))?.code ?? x.dial } : {}) }));
    if (k === "dial") setDialTouched(true);
    if (k === "nin" || k === "bvn" || k === "name") setIdv(null);
  };
  const check = () => {
    if (!d.name.trim()) return "Enter your full name.";
    if (!/\S+@\S+\.\S+/.test(d.email)) return "Enter a valid email address.";
    if (!countryByName(d.country)) return "Choose the country you live in.";
    if (!dial) return "Choose the country code for your WhatsApp number.";
    if (!phone) return `Enter your WhatsApp number after ${dial}, without the country code.`;
    if (!waOk) return "Confirm your WhatsApp number: tap Send code, then enter the code from the WhatsApp message.";
    if (d.password.length < 10 || !/\d/.test(d.password)) return "Choose a password of at least 10 characters, including a number.";
    if (!d.consent) return "Please accept the privacy notice to continue.";
    return "";
  };
  const next = () => { const e = check(); setMsg(e); if (!e) setStep(1); };
  const verify = () => startCheck(async () => {
    setMsg("");
    const f = new FormData(); f.set("name", d.name); f.set("nin", d.nin); f.set("bvn", d.bvn); f.set("phone", phone); f.set("phoneCheck", wa.token);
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
        <form ref={formRef} action={formAction} onSubmit={(e) => { if (step === 0 || !ok) { e.preventDefault(); if (step === 0) next(); } }}>
          {Object.entries(d).map(([k, v]) => (step === 0 && k !== "nin" && k !== "bvn") || (step === 1 && (k === "nin" || k === "bvn")) || k === "dial" || k === "local" ? null : <input key={k} type="hidden" name={k} value={k === "consent" ? (v ? "on" : "") : String(v)} />)}
          {step === 1 ? <><input type="hidden" name="phone" value={phone} /><input type="hidden" name="phoneCheck" value={wa.token} /></> : null}
          {step === 0 ? (<>
            <div className="two">
              <div className="field"><label htmlFor="s-name">Full name</label><input id="s-name" name="name" autoComplete="name" required value={d.name} onChange={set("name")} /></div>
              <div className="field"><label htmlFor="s-email">Email</label><input id="s-email" name="email" type="email" autoComplete="email" required value={d.email} onChange={set("email")} /></div>
              <div className="field"><label htmlFor="s-country">Country you live in</label><select id="s-country" name="country" required value={d.country} onChange={set("country")}><option value="" disabled>Choose a country</option>{COUNTRIES.map((c) => <option key={c.code} value={c.name}>{c.name}</option>)}</select></div>
              <div className="field"><label htmlFor="s-password">Password (10+ characters, with a number)</label><input id="s-password" name="password" type="password" autoComplete="new-password" required value={d.password} onChange={set("password")} /></div>
              <div className="field wide"><label htmlFor="s-phone">WhatsApp number</label>
                <div className="tel-row">
                  <select id="s-dial" aria-label="Country code" required value={d.dial} onChange={set("dial")}><option value="" disabled>Code</option>{BY_CODE.map((c) => <option key={c.code} value={c.code}>{c.code} {c.dial}</option>)}</select>
                  <input id="s-phone" type="tel" inputMode="tel" autoComplete="tel-national" required placeholder={d.dial === "NG" ? "803 123 4567" : "7700 900000"} value={d.local} onChange={set("local")} />
                </div>
                <span className="hint">Choose the code, then type the rest of your number. We send a code to it on WhatsApp to confirm it. Every notification comes here as well as by email.</span>
                {waOk ? <span className="ok sm">WhatsApp number confirmed</span> : (
                  <div className="tel-verify">
                    <button type="button" className="btn alt" onClick={sendCode} disabled={waBusy || !phone}>{wa.sentTo === phone ? "Send again" : "Send code"}</button>
                    {wa.sentTo && wa.sentTo === phone ? <>
                      <input aria-label="Code from WhatsApp" className="otp num" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6 digits" value={wa.code} onChange={(e) => setWa((x) => ({ ...x, code: e.target.value.replace(/\D/g, "") }))} />
                      <button type="button" className="btn" onClick={checkCode} disabled={waBusy || wa.code.length !== 6}>Confirm</button>
                    </> : null}
                  </div>)}
              </div>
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
          <Turnstile action="owner-signup" reset={`${bot}-${String(state?.error ?? "")}`} />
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
