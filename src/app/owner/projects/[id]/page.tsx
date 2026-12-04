import { AgreementCard } from "@/components/AgreementCard";
import { notFound } from "next/navigation";
import { OwnerShell } from "@/components/OwnerShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { StageTable } from "@/components/StageTable";
import { Chip, DEAL, Due, ModelTag, PROJ, Pid, pidHref, PlanTag, SCHED, STAGE } from "@/components/ui";
import { ProposalHistory, ProposalTable } from "@/components/Proposal";
import { dealState, proposalsOf } from "@/domain/advance";
import { db } from "@/db";
import Link from "next/link";
import { acceptProposalAction, approveScheduleAction, approveStageAction, disputeStageAction, proposalChangesAction, scheduleChangesAction } from "@/app/actions";
import { requireUser } from "@/lib/session";
import { MapView } from "@/components/MapView";
import { SITE_RADIUS_M, advanceKobo, capText, planOf } from "@/lib/config";
import { distanceM } from "@/lib/geo";
import { LocationMatch, LocationTable } from "@/components/LocationMatch";
import { feesOf, inspectionsOf, mediaOf, paymentsOf, project, stagesOf, user } from "@/lib/queries";
import { fd, money, ngn, when } from "@/lib/format";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const o = await requireUser("owner");
  const { id } = await params;
  const p = await project(id);
  if (!p || p.ownerId !== o.id) notFound();
  const [ss, ins, fees, c, pays] = await Promise.all([stagesOf(p.id), inspectionsOf(p.id), feesOf(p.id), user(p.contractorId), paymentsOf(p.id)]);
  const created = (await searchParams).created;
  const approved = p.scheduleStatus === "approved";
  const next = ss.find((s) => s.status !== "paid");
  const plan = planOf(p.plan);
  const isAdv = p.paymentModel === "advance";
  const rounds = isAdv ? await proposalsOf(db, p.id) : [];
  const last = rounds.at(-1) ?? null, deal = isAdv ? dealState(p, last) : null;
  const paidAdv = (sid: string) => pays.filter((x) => x.stageId === sid && x.kind === "advance" && x.status === "confirmed").reduce((t, x) => t + x.amount, 0);
  return (
    <OwnerShell title={p.name} current="">
      {created ? <div className="alert okb">{isAdv ? `Project ${p.code} submitted. Once SiteProof confirms your setup fee, we'll invite your contractor to propose the stages, prices, dates and advance for you to review.` : `Project ${p.code} submitted. SiteProof will review your build plan, then invite your contractor.`}</div> : null}
      <section className="card">
        <div className="row between"><div className="row" style={{ gap: 8 }}><Pid code={p.code} href={pidHref("owner", p.id)} /><PlanTag name={plan.name} /><ModelTag model={p.paymentModel} /> <span className="mute">{p.address}</span></div><div className="row"><Chip c={PROJ[p.status][1]}>{PROJ[p.status][0]}</Chip></div></div>
        <div className="kv"><span>Contractor</span><span>{c ? `${c.name}${c.status === "active" ? "" : " (invited)"}` : `${p.contractorInviteName} (invited after acceptance)`}</span></div>
        <div className="kv"><span>Project dates</span><span>{p.startDate ? `${fd(p.startDate)} – ${fd(p.endDate)}` : "Not set yet"} <Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></span></div>
        {approved ? <div className="kv"><span>Project due</span><Due end={p.endDate} done={p.status === "complete"} label="" /></div> : null}
      </section>

      {isAdv && deal !== "agreed" ? (
        <section className="card" id="deal">
          <div className="row between"><h2>Agree the stages with {c?.name ?? p.contractorInviteName}</h2><Chip c={DEAL[deal!][1]}>{DEAL[deal!][0]}</Chip></div>
          <p className="sm mute">On this project your contractor proposes each stage with a price, dates and the advance they need when it&apos;s funded (up to 60%). You accept, or send it back with notes on the stages that need to change. Once you accept, the stages become the project&apos;s milestones and the project starts.</p>
          {deal === "fee" ? <p className="sm">SiteProof is confirming your setup fee. Your contractor is invited as soon as it&apos;s confirmed.</p> : null}
          {deal === "invited" ? <p className="sm">We invited {c?.name}. They&apos;ll propose the stages after joining.</p> : null}
          {deal === "propose" ? <p className="sm">{c?.name} has joined and is preparing the stages. We&apos;ll alert you when they arrive.</p> : null}
          {deal === "changes" && last ? <><p className="sm">You sent round {last.round} back {when(last.reviewedAt)}{last.generalNote ? `: ${last.generalNote}` : "."} {c?.name.split(" ")[0]} is revising it.</p><ProposalTable cur={last.stages} notes={last.notes} /></> : null}
          {deal === "review" && last ? <>
            <p className="sm"><b>Round {last.round}</b>, sent {when(last.submittedAt)}.{rounds.length > 1 ? " Changes since the last round are highlighted." : ""}</p>
            <ProposalTable cur={last.stages} prev={rounds.at(-2)?.stages} />
            <div className="grid2" style={{ marginTop: 14 }}>
              <ActionForm action={acceptProposalAction} hidden={{ projectId: p.id }}><p className="sm">Accepting makes these the project&apos;s stages, prices, dates and advances, and starts the project. You then fund stage 1. When a stage is funded, its advance is paid to the contractor and the rest after the inspection passes.</p><Submit>Accept all stages and start the project</Submit></ActionForm>
              <ActionForm action={proposalChangesAction} hidden={{ projectId: p.id }}>
                <p className="sm"><b>Or ask for changes.</b> Tick each stage that needs to change and say what.</p>
                {last.stages.map((st, i) => (
                  <div className="dealrv" key={i}>
                    <label className="check"><input type="checkbox" name={`flag:${i}`} /><span>Stage {i + 1}: {st.name} · {ngn(st.amount)}{st.advancePct ? ` · ${st.advancePct}% advance (${ngn(advanceKobo(st))})` : ""}</span></label>
                    <textarea name={`note:${i}`} aria-label={`What should change in stage ${i + 1}`} placeholder="What should change? For example the price, dates or advance." />
                  </div>
                ))}
                <div className="field"><label htmlFor="general">Anything else (optional)</label><textarea id="general" name="general" /></div>
                <Submit cls="warn">Send back for changes</Submit>
              </ActionForm>
            </div>
          </> : null}
          <ProposalHistory rounds={rounds} />
        </section>
      ) : null}

      {isAdv && deal !== "agreed" ? null : <section className="card" id="dates">
        <div className="row between"><h2>Stages and dates</h2><Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></div>
        {isAdv ? <p className="sm mute">Agreed with your contractor {when(p.scheduleApprovedAt)}. When you fund a stage, its advance is paid to the contractor once SiteProof verifies the escrow partner holds the money. The rest is paid after the inspection passes.</p> : null}
        {p.scheduleStatus === "draft" ? <p className="sm mute">Your contractor sets the start and end dates for the project and each stage after joining. You approve them before funding the first stage.</p> : null}
        <StageTable stages={ss} approved={approved} />
        {p.scheduleStatus === "submitted" ? (
          <div className="grid2" style={{ marginTop: 14 }}>
            <ActionForm action={approveScheduleAction} hidden={{ projectId: p.id }}><p className="sm">Sent {when(p.scheduleSubmittedAt)}. Approving fixes these as the due dates.</p><Submit>Approve dates</Submit></ActionForm>
            <ActionForm action={scheduleChangesAction} hidden={{ projectId: p.id }}>
              <div className="field"><label htmlFor="note">Or tell {c?.name.split(" ")[0] ?? "the contractor"} what to change</label><textarea id="note" name="note" /></div>
              <Submit cls="warn">Ask for changes</Submit>
            </ActionForm>
          </div>
        ) : null}
        {p.scheduleStatus === "changes" ? <p className="sm bad" style={{ marginTop: 10 }}>You asked for changes: {p.scheduleNote}</p> : null}
        {isAdv ? <ProposalHistory rounds={rounds} /> : null}
      </section>}

      {ss.map((s) => {
        const pub = ins.filter((x) => x.stageId === s.id && x.status === "published");
        return (
          <section className="card" key={s.id} id={`s${s.idx + 1}`}>
            <div className="row between"><h3>Stage {s.idx + 1}: {s.name}</h3><Chip c={STAGE[s.status][1]}>{STAGE[s.status][0]}</Chip></div>
            <p className="sm mute">{ngn(s.amount)}{s.advancePct ? ` · ${s.advancePct}% advance (${ngn(advanceKobo(s))}) when funded` : ""} · Complete means: {s.completeMeans}</p>
            {s.status === "advance" ? <p className="sm">Funded. SiteProof is releasing the agreed advance of {ngn(advanceKobo(s))} to your contractor.</p> : null}
            {s.plannedStart ? <p className="sm">Planned {fd(s.plannedStart)} – {fd(s.plannedEnd)} {approved ? <Due end={s.plannedEnd} done={s.status === "paid"} /> : null}</p> : null}
            {s.decisionNote ? <p className="sm bad">SiteProof decision: {s.decisionNote}</p> : null}
            {next?.id === s.id && s.status === "unfunded" ? (
              p.status !== "active" ? <p className="sm mute">You can fund this stage once your contractor has joined.</p>
              : !approved ? <p className="sm mute">Waiting for the project dates to be agreed.</p>
              : o.status !== "active" ? <p className="sm mute">Waiting for SiteProof to approve your account.</p>
              : <Link className="btn act" href={`/owner/projects/${p.id}/fund/${s.id}`}>Fund stage {s.idx + 1}: go to checkout</Link>
            ) : null}
            {pub.map((x) => <Report key={x.id} inspectionId={x.id} verdict={x.verdict} notes={x.notes} at={x.submittedAt} kind={x.kind} pin={p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null} />)}
            {s.status === "report" ? (
              <div className="grid2" style={{ marginTop: 12 }}>
                <ActionForm action={approveStageAction} hidden={{ stageId: s.id }}><p className="sm">Approving tells SiteProof to instruct the escrow partner to pay {ngn(s.amount - paidAdv(s.id))}{paidAdv(s.id) ? ` (the balance after the ${ngn(paidAdv(s.id))} advance)` : ""}.</p><Submit>Approve and release payment</Submit></ActionForm>
                <ActionForm action={disputeStageAction} hidden={{ stageId: s.id }}>
                  <div className="field"><label htmlFor={`r${s.id}`}>Or dispute: what's wrong?</label><textarea id={`r${s.id}`} name="reason" /></div>
                  <Submit cls="warn">Dispute this stage</Submit>
                </ActionForm>
              </div>
            ) : null}
          </section>
        );
      })}

      <section className="card"><div className="row between"><h2>Your plan</h2><PlanTag name={plan.name} /></div>
        <div className="kv"><span>Plan</span><b>{plan.name}</b></div>
        <div className="kv"><span>Setup fee</span><span className="num">{ngn(plan.setupKobo)}</span></div>
        <div className="kv"><span>Per inspection</span><span className="num">{ngn(plan.perInspectionKobo)}</span></div>
        <div className="kv"><span>Milestones</span><span>{ss.length} used of {capText(plan, p.extraMilestones)}</span></div>
        <p className="sm mute" style={{ margin: "8px 0 0" }}>This plan covers {p.code} only. Each new project needs its own plan and setup payment.</p>
      </section>

      <AgreementCard p={p} who="owner" />

      <section className="card"><h2>SiteProof fees</h2>
        {fees.length ? fees.map((f) => <div className="kv" key={f.id}><span>{f.label}<div className="sm mute">{when(f.createdAt)} · {f.ref}</div></span><span className="num">{money(f.amount, f.currency)}</span></div>) : <p className="sm mute">No fees yet.</p>}
      </section>
    </OwnerShell>
  );
}

async function Report({ inspectionId, verdict, notes, at, kind, pin }: { inspectionId: string; verdict: string | null; notes: string | null; at: Date | null; kind: string; pin?: { lat: number; lng: number } | null }) {
  const media = await mediaOf(inspectionId);
  return (
    <div className="card" style={{ background: "var(--bg)", marginTop: 10 }}>
      <div className="row between"><b>{kind === "standard" ? "Inspection report" : kind === "spot" ? "Spot-check report" : "Re-inspection report"}</b><span className={verdict === "pass" ? "ok" : "bad"}>{verdict === "pass" ? "Complete as agreed" : "Not complete"}</span></div>
      <p className="sm mute">Submitted {when(at)} with GPS-stamped photos</p>
      <div style={{ margin: "8px 0" }}><LocationMatch media={media} pin={pin ?? null} table={false} /></div>
      <p className="sm">{notes}</p>
      <div className="photos">{media.filter((m) => m.kind === "photo").map((m) => <img key={m.id} src={`/api/files/${m.fileKey}`} alt={`Site photo taken ${when(m.takenAt)}`} />)}</div>
      {pin && media.some((m) => m.lat != null) ? <div style={{ marginTop: 10 }}><MapView className="small" pin={pin} radius={SITE_RADIUS_M} points={media.filter((m) => m.lat != null && m.lng != null).map((m, j) => ({ lat: m.lat!, lng: m.lng!, label: `${m.kind === "video" ? "Video" : "Photo"} ${j + 1} · ${Math.round(distanceM(m.lat!, m.lng!, pin.lat, pin.lng))} m from the pin` }))} label="Map of the site pin and where each photo was taken" /></div> : null}
      {pin ? <LocationTable media={media} pin={pin} /> : null}
    </div>
  );
}
