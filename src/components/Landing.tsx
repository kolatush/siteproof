"use client";
/* Interactive bits of the public site: photo slideshows, the sign-in menu, the fees currency picker and Apply to inspect. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { applyToInspectAction } from "@/app/actions";

export const PH: Record<string, [string, string][]> = {
  hero: [["/img/hero-team.jpg", "An engineer and a contractor reviewing a two-storey house under construction"], ["/img/hero-build.jpg", "A house going up behind scaffolding"]],
  owner: [["/img/owner-1.jpg", "A woman in an Ankara dress smiling at her laptop at home"], ["/img/owner-2.jpg", "A woman on a sofa checking her laptop"], ["/img/owner-3.jpg", "A woman with coffee using a laptop at home"]],
  contractor: [["/img/contractor-1.jpg", "A bricklayer laying blocks on a building site"]],
  inspector: [["/img/inspector-1.jpg", "An engineer in a hard hat checking a tablet on site"], ["/img/inspector-2.jpg", "An inspector photographing a building with his phone"]],
  app: [["/img/app-phone.jpg", "A site engineer in a hard hat using his phone"]],
};

/** Crossfades every 5 seconds; stays still for people who prefer reduced motion. */
export function Slides({ k, cls = "" }: { k: string; cls?: string }) {
  const list = PH[k];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (list.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % list.length), 5000);
    return () => clearInterval(t);
  }, [list.length]);
  return (
    <div className={"slides " + cls}>
      {list.map(([src, alt], j) => <img key={src} src={src} alt={j === i ? alt : ""} aria-hidden={j === i ? "false" : "true"} className={j === i ? "on" : ""} loading={j ? "lazy" : "eager"} decoding="async" />)}
      {list.length > 1 ? <div className="dots" role="group" aria-label="Choose photo">{list.map((_, j) => <button type="button" key={j} aria-label={`Photo ${j + 1} of ${list.length}`} aria-pressed={j === i} onClick={() => setI(j)} />)}</div> : null}
    </div>
  );
}

function goApp(e?: { preventDefault(): void }) {
  e?.preventDefault();
  const el = document.getElementById("getapp");
  el?.scrollIntoView({ behavior: "smooth", block: "center" });
  el?.querySelector(".getapp")?.classList.add("flash");
  setTimeout(() => el?.querySelector(".getapp")?.classList.remove("flash"), 2200);
}

export function SignInMenu() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".lpnav .sp")) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("click", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <span className="sp">
      <button type="button" className="btn alt" aria-expanded={open} aria-controls="lp-signin" onClick={() => setOpen(!open)}>Sign in</button>
      {open ? <div className="lpmenu" id="lp-signin">
        <Link href="/signin/owner">Owner sign in</Link>
        <Link href="/signin/contractor">Contractor sign in</Link>
        <a href="#getapp" onClick={(e) => { setOpen(false); goApp(e); }}>Inspector app (download)</a>
      </div> : null}
      <Link className="btn act" href="/register">Get started</Link>
    </span>
  );
}

export function GetAppLink({ children = "Get the app" }: { children?: React.ReactNode }) {
  return <a className="linkbtn" href="#getapp" onClick={goApp}>{children}</a>;
}

type Plan = { key: string; name: string; who: string; setup: number; per: number };
type Fx = { asOf: string; rates: Record<string, number>; names: Record<string, [string, string]> };

const fmt = (naira: number, cur: string, fx: Fx) => {
  const [sym] = fx.names[cur];
  const v = naira / fx.rates[cur];
  return sym + (cur === "NGN" ? Math.round(v).toLocaleString("en-GB") : v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
};

/** Fees are set in naira; other currencies are shown at an indicative rate. The choice is shared by the hero line and the fees table. */
export function useCurrency() {
  const [cur, setCur] = useState("NGN");
  useEffect(() => {
    const saved = localStorage.getItem("sp-cur");
    if (saved) setCur(saved);
    const on = (e: Event) => setCur((e as CustomEvent<string>).detail);
    window.addEventListener("sp-cur", on);
    return () => window.removeEventListener("sp-cur", on);
  }, []);
  const set = (c: string) => { localStorage.setItem("sp-cur", c); window.dispatchEvent(new CustomEvent("sp-cur", { detail: c })); };
  return [cur, set] as const;
}

export function FromPrice({ naira, fx }: { naira: number; fx: Fx }) {
  const [cur] = useCurrency();
  return <>{fmt(naira, cur in fx.rates ? cur : "NGN", fx)}</>;
}

export function Fees({ plans, fx, marginPct }: { plans: Plan[]; fx: Fx; marginPct: number }) {
  const [c, setCur] = useCurrency();
  const cur = c in fx.rates ? c : "NGN";
  return (
    <>
      <div className="row between"><h2>Fees</h2>
        <div className="field" style={{ margin: 0, minWidth: "14rem" }}><label htmlFor="lp-cur">Show prices in</label>
          <select id="lp-cur" value={cur} onChange={(e) => setCur(e.target.value)}>{Object.entries(fx.names).map(([k, [sym, name]]) => <option key={k} value={k}>{sym} {k} · {name}</option>)}</select></div>
      </div>
      <p className="freebadge"><span aria-hidden="true">✓</span> Free for contractors and inspectors. They never pay SiteProof anything. Only owners pay.</p>
      <p className="mute">Prices are set in naira. Pay by card in naira or in your own currency; we charge the same value at the day&apos;s exchange rate.</p>
      <div className="scroll" style={{ marginTop: 14 }}><table className="stack"><thead><tr><th>Plan</th><th>For</th><th className="r">Setup</th><th className="r">Per inspection</th></tr></thead><tbody>
        {plans.map((p) => <tr key={p.key}><td data-l="Plan"><b>{p.name}</b></td><td data-l="For" className="sm">{p.who}</td><td data-l="Setup" className="r num">{fmt(p.setup, cur, fx)}</td><td data-l="Per inspection" className="r num">{fmt(p.per, cur, fx)}</td></tr>)}
      </tbody></table></div>
      <p className="sm mute" style={{ marginTop: 10 }}>Escrow handling on each stage you fund: the partner&apos;s fee plus a SiteProof margin of {marginPct}%, shown before you pay.{cur !== "NGN" ? ` Amounts in ${cur} use the CBN official rate of ${fx.asOf} and are a guide; the naira price is what counts.` : ""}</p>
    </>
  );
}

const BACKGROUNDS = ["Civil engineering graduate", "Quantity surveyor", "Site supervisor", "NYSC corps member (civil eng.)", "COREN-registered engineer"];
const ZONES = ["Lekki–Ajah", "Sangotedo", "Ikorodu", "Yaba–Surulere", "Ikeja", "Ogun side (Mowe–Ibafo)", "Lagos-wide"];

export function ApplyToInspect() {
  const [open, setOpen] = useState(false);
  if (!open) return <div className="row"><button type="button" className="btn alt" onClick={() => setOpen(true)}>Apply to inspect</button><GetAppLink /></div>;
  return (
    <ActionForm action={applyToInspectAction} render={(st) => st?.data?.done ? <p className="ok" role="status">Thanks. We&apos;ve got your application and will email you about next steps.</p> : (
      <>
        <div className="field"><label htmlFor="ap-name">Full name</label><input id="ap-name" name="name" required autoComplete="name" /></div>
        <div className="field"><label htmlFor="ap-email">Email</label><input id="ap-email" name="email" type="email" required autoComplete="email" /></div>
        <div className="field"><label htmlFor="ap-phone">Phone</label><input id="ap-phone" name="phone" type="tel" required autoComplete="tel" /></div>
        <div className="field"><label htmlFor="ap-type">Background</label><select id="ap-type" name="background">{BACKGROUNDS.map((o) => <option key={o}>{o}</option>)}</select></div>
        <div className="field"><label htmlFor="ap-zone">Where you can work</label><select id="ap-zone" name="zone">{ZONES.map((o) => <option key={o}>{o}</option>)}</select></div>
        <div className="field"><label htmlFor="ap-coren">COREN number (if you have one)</label><input id="ap-coren" name="coren" /></div>
        <div className="row"><Submit>Send application</Submit><button type="button" className="btn alt" onClick={() => setOpen(false)}>Cancel</button></div>
      </>
    )} />
  );
}
