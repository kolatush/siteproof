import Link from "next/link";
import { notFound } from "next/navigation";
import { OwnerShell } from "@/components/OwnerShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Pid, pidHref, PlanTag } from "@/components/ui";
import { startFundingAction } from "@/app/actions";
import { requireUser } from "@/lib/session";
import { ESCROW, planOf, advanceKobo } from "@/lib/config";
import { project, stagesOf } from "@/lib/queries";
import { ngn } from "@/lib/format";

export const metadata = { title: "Checkout: fund a stage" };

/** Checkout for funding a stage. The owner pays the escrow partner directly; SiteProof never receives stage money. */
export default async function Page({ params }: { params: Promise<{ id: string; stageId: string }> }) {
  const o = await requireUser("owner");
  const { id, stageId } = await params;
  const p = await project(id);
  if (!p || p.ownerId !== o.id) notFound();
  const ss = await stagesOf(p.id), s = ss.find((x) => x.id === stageId);
  if (!s) notFound();
  const plan = planOf(p.plan), handling = p.escrow ? Math.round(s.amount * (ESCROW.partnerPct + ESCROW.marginPct) / 100) : 0;
  const prev = ss.find((x) => x.idx === s.idx - 1);
  const blocked = s.status !== "unfunded" ? "This stage is already funded or being funded."
    : prev && prev.status !== "paid" ? "Fund stages in order, after the previous stage is paid."
    : p.status !== "active" ? "You can fund this stage once your contractor has joined."
    : p.scheduleStatus !== "approved" ? (p.paymentModel === "advance" ? "Waiting for you and the contractor to agree the stages." : "Waiting for the project dates to be agreed.")
    : o.status !== "active" ? "Waiting for SiteProof to approve your account." : null;
  return (
    <OwnerShell title="Checkout" current="">
      <section className="card">
        <div className="row between" style={{ alignItems: "flex-start" }}>
          <div><p className="kick">Checkout</p><h2 style={{ margin: 0 }}>Fund stage {s.idx + 1}: {s.name}</h2>
            <div className="row" style={{ gap: 8, marginTop: 6 }}><Pid code={p.code} href={pidHref("owner", p.id)} /><PlanTag name={plan.name} /><span className="sm mute">{p.name}</span></div></div>
          <Link className="btn alt" href={`/owner/projects/${p.id}`}>Back to the project</Link>
        </div>
        <div className="cogrid">
          <div>
            <div className="cobox"><h3>Where this money goes</h3>
              <p className="sm" style={{ margin: 0 }}>You pay the licensed escrow partner directly, through its collection account. SiteProof never receives this money; it only tells the partner when to release it after the inspection passes and you approve.</p></div>
            <div className="cobox"><h3>What happens next</h3>
              <p className="sm" style={{ margin: 0 }}>After you continue, we show the escrow partner&apos;s account and your payment reference. A SiteProof Finance admin verifies the partner holds the money, which starts the stage{s.advancePct ? `. The agreed ${s.advancePct}% advance (${ngn(advanceKobo(s))}) is then released to your contractor, and the rest after the inspection passes and you approve` : ", and your contractor can start"}.</p></div>
          </div>
          <aside className="cobox cosum"><h3>Order summary</h3>
            <table><tbody>
              <tr><td className="sm">Stage {s.idx + 1} amount</td><td className="r num">{ngn(s.amount)}</td></tr>
              {handling ? <tr><td className="sm">Escrow handling: partner {ESCROW.partnerPct}% + SiteProof {ESCROW.marginPct}%</td><td className="r num">{ngn(handling)}</td></tr> : null}
              <tr className="tot"><td><b>Total</b></td><td className="r num"><b>{ngn(s.amount + handling)}</b></td></tr>
            </tbody></table>
            <p className="sm mute">Paid to the escrow partner</p>
            {blocked ? <p className="sm bad">{blocked}</p>
              : <ActionForm action={startFundingAction} hidden={{ stageId: s.id }}><Submit>Pay {ngn(s.amount + handling)} to the escrow partner</Submit></ActionForm>}
          </aside>
        </div>
      </section>
    </OwnerShell>
  );
}
