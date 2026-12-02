import Link from "next/link";
import { FX, PLANS } from "@/lib/config";
import { ApplyToInspect, FromPrice, SignInMenu, SiteFooter, SiteNavLinks, Slides } from "@/components/Landing";
import { QrPlaceholder, StepIcon } from "@/components/LandingArt";

export const dynamic = "force-dynamic";

const FAQ: [string, string][] = [
  ["Does SiteProof hold my money?", "No. Your stage payments go to a licensed escrow partner, which holds them and pays the contractor only when you approve the stage. SiteProof never holds or moves your money."],
  ["Who are the inspectors?", "Independent engineers, surveyors and site supervisors. We check their identity, credentials and a guarantor before they can take a job, and we spot-check their reports."],
  ["How do I know a report is real?", "Every photo and video is taken in the SiteProof app on site. Each one carries the GPS location, the time and a tamper-proof fingerprint, and we check it against your site pin."],
  ["What if I disagree with a report?", "Raise a dispute. Payment for that stage stays frozen with the escrow partner while a different inspector re-checks the work and SiteProof decides."],
  ["Can my contractor sign up on their own?", "Contractors join by invitation. You add them to your project, and once SiteProof accepts it they get an invite code on WhatsApp."],
  ["Which countries can I build from?", "Anywhere. Our prices are set in naira, and you can pay the setup and inspection fees by card in naira or in your own currency, such as pounds, dollars or euros, at the same value on the day. You fund each stage in naira through the escrow partner."],
  ["Do contractors or inspectors pay anything?", "No. SiteProof is free for contractors and inspectors. Only the owner pays SiteProof fees, and inspectors are paid by SiteProof for every visit."],
];

export default function Home() {
  const from = Math.min(...Object.values(PLANS).filter((p) => !p.hidden).map((p) => p.setupKobo / 100));
  return (
    <div className="wrap lp">
      <nav className="lpnav" aria-label="Site">
        <Link href="/" className="brand"><img src="/siteproof-app-icon.svg" alt="" />SiteProof</Link>
        <SiteNavLinks />
        <SignInMenu />
      </nav>

      <section className="hero">
        <div className="herobg" aria-hidden="true"><i /><i /><i /></div>
        <div>
          <p className="sm kicker">For Nigerians building at home while living abroad</p>
          <h1>Build at home, from anywhere</h1>
          <p className="lead">Every stage is checked on site by an independent inspector before the escrow partner releases payment. SiteProof never holds your money.</p>
          <div className="row"><Link className="btn act big" href="/register">Get started</Link><a className="btn alt big" href="#how">See how it works</a></div>
          <p className="sm mute" style={{ marginTop: 12 }}>Setup from <FromPrice naira={from} fx={FX} />. No subscription. Free for contractors and inspectors. <Link href="/pricing">See pricing</Link></p>
        </div>
        <div className="heroside">
          <Slides k="hero" cls="hero-ph" />
          <div className="herocard" aria-label="Example stage update">
            <div className="row between"><span className="pid">SP-LAG-2026-0001</span><span className="chip done">Verified</span></div>
            <b>Stage 3: Blockwork to DPC and oversite</b>
            <div className="sm">Inspected by a COREN-registered engineer · 14 geotagged photos · 2 videos · 12 m from the site pin</div>
            <div className="bar"><i style={{ width: "50%" }} /></div>
            <div className="sm mute">3 of 6 stages done · ₦11,000,000 released by the escrow partner after your approval</div>
          </div>
        </div>
      </section>


      <section className="lpsec" id="how"><h2>How it works</h2><p className="mute">Four steps for every project, and the same check before every payment.</p>
        <div className="steps">
          <div><StepIcon k="post" /><h3>Post your project</h3><p className="sm">Add your site, your build plan and the stages you&apos;ll pay for. Say what &quot;complete&quot; means for each one.</p></div>
          <div><StepIcon k="accept" /><h3>Your contractor accepts</h3><p className="sm">We invite your contractor. They verify their identity, sign the milestone agreement and agree the dates with you.</p></div>
          <div><StepIcon k="inspect" /><h3>An inspector checks each stage</h3><p className="sm">When a stage is ready, an independent inspector visits within 72 hours and sends you a photo and video report.</p></div>
          <div><StepIcon k="release" /><h3>Escrow releases the money</h3><p className="sm">You approve the report and the escrow partner pays the contractor for that stage. Not happy? Raise a dispute and the money stays put.</p></div>
        </div>
      </section>

      <section className="lpsec"><h2>Why you can trust it</h2>
        <div className="trust">
          <div><StepIcon k="escrow" /><h3>Licensed escrow partner</h3><p className="sm">Your money sits with a regulated escrow partner, never with SiteProof, and moves only when you approve.</p></div>
          <div><StepIcon k="id" /><h3>NIN and BVN checks</h3><p className="sm">Owners and contractors are identity-checked before any money moves.</p></div>
          <div><StepIcon k="hat" /><h3>Independent inspectors</h3><p className="sm">Vetted engineers and surveyors with no tie to your contractor, scored on every job and spot-checked.</p></div>
          <div><StepIcon k="camera" /><h3>Geotagged photo reports</h3><p className="sm">Every photo and video is captured on site, stamped with location and time, and can&apos;t be swapped later.</p></div>
        </div>
      </section>

      <section className="lpsec" id="who"><h2>Who it&apos;s for</h2>
        <div className="who3">
          <div className="card"><Slides k="owner" cls="who-ph" /><div className="wbody"><h3>Owners</h3><p className="sm">You&apos;re abroad and building a home, a rental or a family house in Nigeria. See real progress and pay only for finished work.</p><Link className="btn act" href="/register">Get started</Link></div></div>
          <div className="card"><Slides k="contractor" cls="who-ph" /><div className="wbody"><h3>Contractors</h3><p className="sm">Get paid on time for every verified stage, with clear dates and no arguments about progress. Contractors join through an owner&apos;s invite, then log in here.</p><Link className="btn alt" href="/signin/contractor">Login</Link></div></div>
          <div className="card" id="apply"><Slides k="inspector" cls="who-ph" /><div className="wbody"><h3>Inspectors</h3><p className="sm">Civil engineers, surveyors and site supervisors. Paid per visit, within 48 hours.</p><ApplyToInspect /></div></div>
        </div>
      </section>

      <section className="lpsec" id="getapp">
        <div className="getapp">
          <Slides k="app" cls="app-ph" />
          <div>
            <p className="sm kicker">For SiteProof inspectors</p>
            <h2>Get the SiteProof Inspect app</h2>
            <p>Inspectors sign in and work from the mobile app: see assigned jobs, capture geotagged photos and videos on site, and submit reports, even with a weak signal. You need an invite from SiteProof to sign in.</p>
            <div className="row" style={{ marginTop: 12, gap: 12 }}>
              <span className="storebtn" aria-disabled="true"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="18" r="1.3" fill="currentColor" /></svg><span><small>Coming soon for</small><b>iPhone</b></span></span>
              <span className="storebtn" aria-disabled="true"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 9-14 9z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg><span><small>Coming soon for</small><b>Android</b></span></span>
              <QrPlaceholder />
            </div>
            <p className="sm mute" style={{ marginTop: 10 }}>Already invited? <Link href="/inspector/signin">Open the inspector app in your phone&apos;s browser</Link>.</p>
          </div>
        </div>
      </section>

      <section className="lpsec faq" id="faq"><div className="center-col"><p className="kick">FAQs</p><h2>Questions people ask</h2><p className="mute">Straight answers about money, inspectors and reports.</p>
        <div className="faqlist">{FAQ.map(([q, a]) => <details key={q}><summary><span>{q}</span><i aria-hidden="true" /></summary><p>{a}</p></details>)}</div></div></section>

      <section className="lpsec" id="contact"><div className="center-col"><p className="kick">Contact</p><h2>Talk to us</h2><p className="mute">Questions before you start? We reply immediately.</p>
        <div className="contactrow">
          <a className="contactcard" href="mailto:hello@siteproof.ng"><span className="ci" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg></span><span><small>Email</small><b>hello@siteproof.ng</b></span></a>
          <a className="contactcard" href="tel:+2348123233332"><span className="ci" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg></span><span><small>Phone or WhatsApp</small><b>+234 812 323 3332</b></span></a>
        </div></div></section>

      <SiteFooter />
    </div>
  );
}
