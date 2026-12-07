import Link from "next/link";
import { ESCROW, FX, PLANS, extraMilestoneKobo, type PlanKey } from "@/lib/config";
import { planNow } from "@/domain/settings";
import { PricingPlans, SignInMenu, SiteFooter, SiteNavLinks } from "@/components/Landing";

export const metadata = { title: "Pricing", description: "SiteProof plans for owners, priced in naira. Free for contractors and inspectors." };

export const dynamic = "force-dynamic";

export default async function Page() {
  const live = await Promise.all((Object.keys(PLANS) as PlanKey[]).filter((k) => !PLANS[k].hidden).map(async (k) => [k, await planNow(k)] as const));
  const plans = live.map(([key, p]) => ({ key, name: p.name, who: p.who, setup: p.setupKobo / 100, per: p.perInspectionKobo / 100, extra: extraMilestoneKobo(p) / 100 }));
  return (
    <div className="wrap lp">
      <nav className="lpnav" aria-label="Site"><Link href="/" className="brand"><img src="/siteproof-app-icon.svg" alt="" />SiteProof</Link><SiteNavLinks current="pricing" /><SignInMenu /></nav>
      <div className="pricing">
        <section className="phead">
          <p className="kick">Pricing</p>
          <h1>Simple pricing, set in naira</h1>
          <p className="lead">Pay once to set up your project, with a fixed inspection fee for each stage, paid up front. No subscription and no hidden charges.</p>
          <p className="freebadge"><span aria-hidden="true">✓</span> Free for contractors and inspectors. Only owners pay.</p>
        </section>
        <PricingPlans plans={plans} fx={FX} />
        <section className="pextra">
          <div><h3>Escrow handling</h3><p className="sm">On each stage you fund: the escrow partner&apos;s fee plus a SiteProof margin of {ESCROW.marginPct}%, always shown before you pay.</p></div>
          <div><h3>Pay in your currency</h3><p className="sm">Pay by card in naira or in pounds, dollars, euros or Canadian dollars. We charge the same value at the day&apos;s exchange rate.</p></div>
          <div><h3>Your money stays with escrow</h3><p className="sm">Stage payments go to a licensed escrow partner, never to SiteProof, and move only when you approve.</p></div>
        </section>
      </div>
      <SiteFooter />
    </div>
  );
}
