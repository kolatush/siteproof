"use client";
/* Interactive bits of the public site: photo slideshows, the sign-in menu, the fees currency picker and Apply to inspect. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { applyToInspectAction } from "@/app/actions";

export const PH: Record<string, [string, string][]> = {
  hero: [["/img/hero-team.jpg", "An engineer and a contractor reviewing a two-storey house under construction"], ["/img/hero-build.jpg", "A house going up behind scaffolding"]],
  owner: [["/img/owner-1.jpg", "A woman in an Ankara dress smiling at her laptop at home"], ["/img/owner-2.jpg", "A woman on a sofa checking her laptop"], ["/img/owner-3.jpg", "A woman with coffee using a laptop at home"], ["/img/bg/own-1.webp", "A modern two-storey house lit up at dusk"], ["/img/bg/own-2.webp", "A new apartment block at dusk"], ["/img/bg/own-3.webp", "A glass-fronted building at dusk"], ["/img/bg/own-4.webp", "A modern office building with palm trees"], ["/img/bg/own-5.webp", "Residential towers at dusk"], ["/img/bg/own-6.webp", "A new school building"], ["/img/bg/own-7.webp", "A modern warehouse at night"], ["/img/bg/own-8.webp", "A new shopping mall at dusk"], ["/img/bg/own-9.webp", "A cable-stayed bridge lit up over the water"]],
  contractor: [["/img/bg/con-2.webp", "Workers checking a reinforced column with a spirit level on site"], ["/img/login/web-contractor.jpg", "Builders at work on a block house"], ["/img/contractor-1.jpg", "A bricklayer laying blocks on a building site"], ["/img/hero-build.jpg", "A house going up behind scaffolding"]],
  inspector: [["/img/bg/con-1.webp", "An inspector with a tablet checking a building at sunrise"], ["/img/inspector-1.jpg", "An engineer in a hard hat checking a tablet on site"], ["/img/inspector-2.jpg", "An inspector photographing a building with his phone"], ["/img/login/app-login.jpg", "A site engineer in a hard hat on a building site"]],
  app: [["/img/app-phone.jpg", "A site engineer in a hard hat using his phone"]],
};

/** Crossfades every 5 seconds; stays still for people who prefer reduced motion. */
export function Slides({ k, cls = "" }: { k: string; cls?: string }) {
  const list = PH[k];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (list.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % list.length), 8000);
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
  const el = document.getElementById("getapp");
  if (!el) return; // on other pages the link's href (/#getapp) takes over
  e?.preventDefault();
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
        <a href="/#getapp" onClick={(e) => { setOpen(false); goApp(e); }}>Inspector app (download)</a>
      </div> : null}
      <Link className="btn act" href="/register">Get started</Link>
    </span>
  );
}

export function GetAppLink({ children = "Get the app" }: { children?: React.ReactNode }) {
  return <a className="linkbtn" href="#getapp" onClick={goApp}>{children}</a>;
}

type Plan = { key: string; name: string; who: string; setup: number; per: number; extra?: number };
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

const FEAT: Record<string, string[]> = {
  starter: ["Up to 5 project milestones", "Independent inspection of every stage", "Geotagged photo and video reports", "Escrow-held stage payments", "Due-date alerts for every stage", "Re-inspection if you dispute a report"],
  standard: ["Up to 10 project milestones", "Everything in Starter"],
  engineer: ["Unlimited project milestones", "A COREN-registered engineer on every visit", "Structural checks on every report", "Everything in Standard"],
};

/** The Pricing page body: currency picker and plan cards. Prices are set in naira; other currencies are a guide. */
export function PricingPlans({ plans, fx }: { plans: Plan[]; fx: Fx }) {
  const [c, setCur] = useCurrency();
  const cur = c in fx.rates ? c : "NGN";
  return (
    <>
      <div className="curpick"><label htmlFor="lp-cur">Show prices in</label>
        <select id="lp-cur" value={cur} onChange={(e) => setCur(e.target.value)}>{Object.entries(fx.names).map(([k, [sym, name]]) => <option key={k} value={k}>{sym} {k} · {name}</option>)}</select></div>
      <div className="plans3">
        {plans.map((p) => (
          <article key={p.key} className={"pcard" + (p.key === "standard" ? " featured" : "")}>
            {p.key === "standard" ? <span className="popbadge">Most popular</span> : null}
            <h2>{p.name}</h2><p className="sm mute pwho">{p.who}</p>
            <div className="pprice"><span className="amt">{fmt(p.setup, cur, fx)}</span><span className="sm mute">one-off setup</span></div>
            <div className="pper"><b>{fmt(p.per, cur, fx)}</b> <span className="sm mute">per inspection</span></div>
            <ul className="pfeat">{(FEAT[p.key] ?? []).map((f) => <li key={f}>{f}</li>)}</ul>
            {p.extra ? <p className="sm mute">Need more? Extra milestones are {fmt(p.extra, cur, fx)} each.</p> : null}
            <Link className={"btn " + (p.key === "standard" ? "act" : "alt")} href="/register">Get started</Link>
          </article>
        ))}
      </div>
      <p className="sm mute pnote" style={{ textAlign: "center" }}>Each plan covers one project. Starting another project? Choose a plan and pay its setup fee again.</p>
      {cur !== "NGN" ? <p className="sm mute pnote">Amounts in {cur} use the CBN official rate of {fx.asOf} and are a guide; the naira price is what counts.</p> : null}
    </>
  );
}

/** Top links of the public site; on other pages they point back to the home page sections. */
export function SiteNavLinks({ current }: { current?: "pricing" }) {
  const h = current ? "/" : "";
  return (
    <>
      <Link href={`${h}#how`}>How it works</Link><Link href={`${h}#who`}>Who it&apos;s for</Link>
      <Link href="/pricing" aria-current={current === "pricing" ? "page" : undefined}>Pricing</Link>
      <Link href={`${h}#faq`}>FAQs</Link><Link href={`${h}#contact`}>Contact</Link>
    </>
  );
}

export function SiteFooter() {
  return <footer className="lpfoot sm mute"><div className="row between"><span>© 2026 SiteProof. SiteProof is not a bank and never holds customer money. Stage payments are held by a licensed escrow partner.</span><span><Link href="/#contact">Contact</Link> · Privacy · Terms</span></div></footer>;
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
        <div className="field"><label htmlFor="ap-certName">Certification name (e.g. COREN, NIQS, BSc Civil Engineering)</label><input id="ap-certName" name="certName" required /></div>
        <div className="field"><label htmlFor="ap-coren">Certification number (optional)</label><input id="ap-coren" name="coren" /></div>
        <div className="row"><Submit>Send application</Submit><button type="button" className="btn alt" onClick={() => setOpen(false)}>Cancel</button></div>
      </>
    )} />
  );
}
