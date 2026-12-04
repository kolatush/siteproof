import { AgreementCard } from "@/components/AgreementCard";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { StageTable } from "@/components/StageTable";
import { MapView } from "@/components/MapView";
import { Chip, DEAL, Due, ModelTag, PROJ, Pid, pidHref, SCHED, STAGE } from "@/components/ui";
import { ProposalHistory, ProposalTable } from "@/components/Proposal";
import { dealState, proposalsOf } from "@/domain/advance";
import { confirmSetupFeeAction, acceptProjectAction, assignInspectorAction, decideDisputeAction, publishReportAction, rejectProjectAction } from "@/app/actions";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { activeInspectors, inspectionsOf, mediaOf, project, stagesOf, user } from "@/lib/queries";
import { PLANS, SITE_RADIUS_M, capText, isPlanSetupFee, type PlanKey } from "@/lib/config";
import { fd, ngn, when } from "@/lib/format";
import { distanceM } from "@/lib/geo";
import { LocationMatch, LocationTable } from "@/components/LocationMatch";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireAdmin(["project", "accept"]);
  const p = await project((await params).id);
  if (!p) notFound();
  const [ss, ins, o, c, inspectors] = await Promise.all([stagesOf(p.id), inspectionsOf(p.id), user(p.ownerId), user(p.contractorId), activeInspectors()]);
  const plan = PLANS[p.plan as PlanKey];
  const setup = (await db.select().from(schema.fees).where(and(eq(schema.fees.projectId, p.id), eq(schema.fees.kind, "setup")))).find(isPlanSetupFee);
  const approved = p.scheduleStatus === "approved";
  const proj = can(a.adminRole, "project");
  const isAdv = p.paymentModel === "advance";
  const rounds = isAdv ? await proposalsOf(db, p.id) : [];
  const deal = isAdv ? dealState(p, rounds.at(-1) ?? null) : null;
  const pick = (stageId: string, mode: string, label: string, exclude: string[] = []) => (
    <ActionForm action={assignInspectorAction} hidden={{ stageId, mode }}>
      <div className="row" style={{ alignItems: "end" }}>
        <div className="field" style={{ margin: 0, flex: "1 1 220px" }}><label htmlFor={`i-${stageId}-${mode}`}>Inspector</label>
          <select id={`i-${stageId}-${mode}`} name="inspectorId">{inspectors.filter((i) => !exclude.includes(i.id)).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></div>
        <Submit small>{label}</Submit>
      </div>
    </ActionForm>
  );
  return (
    <AdminShell a={a} title={p.name} current="/admin/projects">
      <section className="card">
        <div className="row between"><div><Pid code={p.code} href={pidHref("admin", p.id)} /> <span className="mute">{p.address}</span></div><Chip c={PROJ[p.status][1]}>{PROJ[p.status][0]}</Chip></div>
        <div className="kv"><span>Owner</span><span>{o?.name} · {o?.status === "active" ? "approved" : "awaiting approval"}</span></div>
        <div className="kv"><span>Contractor</span><span>{c ? `${c.name} · ${c.status}` : `${p.contractorInviteName} · ${p.contractorInvitePhone} (not invited yet)`}</span></div>
        <div className="kv"><span>Payment model</span><span><ModelTag model={p.paymentModel} />{deal ? <> <Chip c={DEAL[deal][1]}>{DEAL[deal][0]}</Chip></> : null}</span></div>
        <div className="kv"><span>Plan</span><span>{plan.name} · {ngn(plan.setupKobo)} setup + {ngn(plan.perInspectionKobo)} per inspection{p.escrow ? " · escrow" : ""}</span></div>
        <div className="kv"><span>Milestones</span><span>{ss.length} of {capText(plan, p.extraMilestones)}</span></div>
        <div className="kv"><span>Project dates</span><span>{p.startDate ? `${fd(p.startDate)} – ${fd(p.endDate)}` : "Not set yet"} <Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></span></div>
        {approved ? <div className="kv"><span>Project due</span><Due end={p.endDate} done={p.status === "complete"} label="" /></div> : null}
      </section>
      <section className="card"><h2>Site</h2><p className="sm mute">{p.address}{p.lat == null ? " · no site pin yet" : ` · photos must be taken within ${SITE_RADIUS_M} m of the pin`}</p>{p.lat != null && p.lng != null ? <MapView pin={{ lat: p.lat, lng: p.lng }} radius={SITE_RADIUS_M} /> : null}</section>
      <AgreementCard p={p} who="admin" />
      {isAdv ? (
        <section className="card"><h2>Stages and advances</h2>
          {approved ? <><p className="sm mute">Proposed by the contractor and agreed by the owner {when(p.scheduleApprovedAt)}.</p><StageTable stages={ss} approved={approved} /></>
            : rounds.length ? <><p className="sm mute">Round {rounds.at(-1)!.round} from the contractor, {deal === "review" ? "waiting for the owner" : "sent back for changes"}.</p><ProposalTable cur={rounds.at(-1)!.stages} prev={rounds.at(-2)?.stages} notes={deal === "changes" ? rounds.at(-1)!.notes : null} /></>
            : <p className="sm mute">The contractor proposes the stages, prices, dates and advance after joining. The owner agrees them before the project starts.</p>}
          <ProposalHistory rounds={rounds} />
        </section>
      ) : <section className="card"><h2>Build plan</h2><p className="sm mute">Submitted by the owner {when(p.createdAt)}.</p><StageTable stages={ss} approved={approved} /></section>}
      {p.status === "submitted" && isAdv && (can(a.adminRole, "confirm") || can(a.adminRole, "accept")) ? (
        <section className="card"><h2>Confirm the setup fee</h2><p className="sm">This project uses agreed advance per stage, so it needs no acceptance. Confirming the setup fee invites {p.contractorInviteName} by WhatsApp and email to propose the stages.</p>
          <div className="kv"><span>Setup fee</span><span>{setup ? `${ngn(setup.amount)} paid by card${setup.ref ? " · ref " + setup.ref : ""}` : "–"}</span></div>
          <div className="grid2">
            {can(a.adminRole, "confirm") ? <ActionForm action={confirmSetupFeeAction} hidden={{ projectId: p.id }}><Submit>Confirm setup fee and invite contractor</Submit></ActionForm> : <p className="sm mute">Waiting for a Finance admin to confirm the setup fee.</p>}
            {can(a.adminRole, "accept") ? <ActionForm action={rejectProjectAction} hidden={{ projectId: p.id }}><div className="field"><label htmlFor="reason">Or say why it can't go ahead</label><textarea id="reason" name="reason" /></div><Submit cls="warn">Don't accept</Submit></ActionForm> : null}
          </div>
        </section>
      ) : null}
      {p.status === "submitted" && !isAdv && can(a.adminRole, "accept") ? (
        <section className="card"><h2>Accept this project?</h2><p className="sm">Accepting invites {p.contractorInviteName} by WhatsApp and email.</p>
          <div className="kv"><span>Setup fee</span><span>{setup ? `${ngn(setup.amount)} paid by card${setup.ref ? " · ref " + setup.ref : ""} · ` : ""}{p.setupFeeConfirmedAt ? <b className="ok">Confirmed {when(p.setupFeeConfirmedAt)}</b> : <b className="bad">Not confirmed yet</b>}</span></div>
          {p.setupFeeConfirmedAt ? null : <div className="row" style={{ margin: "10px 0" }}><span className="sm bad">Waiting for Finance to confirm the setup fee payment. You can accept once it is confirmed.</span>{can(a.adminRole, "confirm") ? <ActionForm action={confirmSetupFeeAction} hidden={{ projectId: p.id }}><Submit cls="alt" small>Confirm setup fee received</Submit></ActionForm> : null}</div>}
          <div className="grid2">
            <ActionForm action={acceptProjectAction} hidden={{ projectId: p.id }}>{p.setupFeeConfirmedAt ? <Submit>Accept project and invite contractor</Submit> : <button type="button" className="btn act" disabled>Accept project and invite contractor</button>}</ActionForm>
            <ActionForm action={rejectProjectAction} hidden={{ projectId: p.id }}><div className="field"><label htmlFor="reason">Or say why it can't be accepted</label><textarea id="reason" name="reason" /></div><Submit cls="warn">Don't accept</Submit></ActionForm>
          </div>
        </section>
      ) : null}
      {proj ? ss.map((s) => {
        const mine = ins.filter((x) => x.stageId === s.id);
        return (
          <section className="card" key={s.id} id={`s${s.idx + 1}`}>
            <div className="row between"><h3>Stage {s.idx + 1}: {s.name}</h3><Chip c={STAGE[s.status][1]}>{STAGE[s.status][0]}</Chip></div>
            <p className="sm mute">{ngn(s.amount)}{s.advancePct ? ` · ${s.advancePct}% advance when funded` : ""} · {s.completeMeans}</p>
            {approved && s.plannedEnd ? <p><Due end={s.plannedEnd} done={s.status === "paid"} /></p> : null}
            {s.status === "requested" ? pick(s.id, "standard", "Assign inspector") : null}
            {s.status === "review" ? <details><summary className="sm">Order a spot-check by a second inspector</summary>{pick(s.id, "spot", "Order spot-check", mine.map((x) => x.inspectorId))}</details> : null}
            {s.status === "disputed" ? pick(s.id, "reinspect", "Assign re-inspection", mine.map((x) => x.inspectorId)) : null}
            {mine.map((x) => <AdminReport key={x.id} x={x} inspector={inspectors.find((i) => i.id === x.inspectorId)?.name ?? ""} pin={p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null} />)}
            {s.status === "decision" ? (
              <ActionForm action={decideDisputeAction} hidden={{ stageId: s.id }}>
                <div className="field"><label htmlFor={`n${s.id}`}>Decision, shared with the owner and contractor</label><textarea id={`n${s.id}`} name="note" /></div>
                <div className="field"><label htmlFor={`o${s.id}`}>Outcome</label><select id={`o${s.id}`} name="outcome"><option value="release">Work is complete: release payment</option><option value="redo">Work must be redone</option></select></div>
                <Submit>Record decision</Submit>
              </ActionForm>
            ) : null}
          </section>
        );
      }) : null}
    </AdminShell>
  );
}

async function AdminReport({ x, inspector, pin }: { x: Awaited<ReturnType<typeof inspectionsOf>>[number]; inspector: string; pin?: { lat: number; lng: number } | null }) {
  const media = x.status === "assigned" ? [] : await mediaOf(x.id);
  return (
    <div className="card" style={{ background: "var(--bg)", marginTop: 10 }}>
      <div className="row between"><b>{x.kind === "standard" ? "Inspection" : x.kind === "spot" ? "Spot-check" : "Re-inspection"} · {inspector}</b><Chip c={x.status === "submitted" ? "act" : x.status === "published" ? "done" : ""}>{x.status === "assigned" ? `Due ${when(x.deadline)}` : x.status}</Chip></div>
      {x.status !== "assigned" ? <>
        <p className="sm">{x.verdict === "pass" ? <span className="ok">Complete as agreed</span> : <span className="bad">Not complete</span>} · submitted {when(x.submittedAt)}{x.submittedAt && x.submittedAt > x.deadline ? <span className="bad"> · late</span> : null}</p>
        <p className="sm">{x.notes}</p>
        <div style={{ margin: "8px 0" }}><LocationMatch media={media} pin={pin ?? null} table={false} /></div>
        <div className="photos">{media.filter((m) => m.kind === "photo").map((m) => <img key={m.id} src={`/api/files/${m.fileKey}`} alt={`Photo at ${m.lat?.toFixed(5)}, ${m.lng?.toFixed(5)}`} />)}</div>
        {pin && media.some((m) => m.lat != null) ? <div style={{ marginTop: 10 }}><MapView className="small" pin={pin} radius={SITE_RADIUS_M} points={media.filter((m) => m.lat != null && m.lng != null).map((m, j) => ({ lat: m.lat!, lng: m.lng!, label: `${m.kind === "video" ? "Video" : "Photo"} ${j + 1} · ${Math.round(distanceM(m.lat!, m.lng!, pin.lat, pin.lng))} m from the pin` }))} label="Map of the site pin and where each photo was taken" /></div> : null}
        {pin ? <LocationTable media={media} pin={pin} /> : null}
      </> : null}
      {x.status === "submitted" ? <ActionForm action={publishReportAction} hidden={{ inspectionId: x.id }}><Submit small>Publish report{x.kind === "standard" ? " to owner" : ""}</Submit></ActionForm> : null}
    </div>
  );
}
