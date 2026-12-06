import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { ESCROW, INSPECTION_DEADLINE_HOURS, advanceKobo, PAYOUT, REPORTING, projectPrices, reinspectionKobo } from "@/lib/config";
import { fail } from "@/lib/errors";
import { services } from "@/lib/services";
import { ngn } from "@/lib/format";
import { distanceM } from "@/lib/geo";
import { DEMO } from "@/lib/demo";
import { audit, notify, notifyAdmins, type Stage, type User } from "./common";
import { getProject, getStage, lockStage, requireCap, requireKind } from "./guards";
import { advancePaid } from "./advance";

const n = (s: Stage) => s.idx + 1;
export const PAUSED = "Work on this project is paused by SiteProof until the spot-check issues are fixed.";
async function stagesOf(x: Tx | typeof db, projectId: string) {
  return x.select().from(schema.stages).where(eq(schema.stages.projectId, projectId)).orderBy(asc(schema.stages.idx));
}

/* ---------- Funding (money goes from the owner straight to the escrow partner) ---------- */
export async function startFunding(actor: User | null, stageId: string) {
  const o = requireKind(actor, "owner");
  if (o.status !== "active") fail("SiteProof needs to approve your account first");
  return db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    const p = await getProject(tx, s.projectId);
    if (p.ownerId !== o.id) fail("Stage not found");
    if (p.status !== "active") fail("The contractor needs to join and sign first");
    if (p.scheduleStatus !== "approved") fail("Waiting for the project dates to be agreed");
    if (p.pausedAt) fail(PAUSED);
    if (s.status !== "unfunded") fail("This stage is already funded or being funded");
    const all = await stagesOf(tx, p.id);
    if (s.idx > 0 && all[s.idx - 1].status !== "paid") fail("Fund stages in order, after the previous stage is paid");
    const r = await services.escrow.requestFunding({ projectCode: p.code, stageIdx: n(s), amountKobo: s.amount });
    await tx.update(schema.stages).set({ status: "funding" }).where(eq(schema.stages.id, s.id));
    const [pay] = await tx.insert(schema.payments).values({ kind: "fund", projectId: p.id, stageId: s.id, amount: s.amount, externalRef: r.ref }).returning();
    await audit(tx, o, "Stage funding started", `${p.code} stage ${n(s)} · ${ngn(s.amount)} · ${r.ref}`, p.id);
    await notifyAdmins(tx, "finance", `Funding for ${p.code} stage ${n(s)} (${ngn(s.amount)}): verify the escrow partner holds it. Verifying starts the stage.`);
    return { payment: pay, payTo: r.payTo };
  });
}

/* ---------- Payment control ----------
   Money in (escrow funding): a Finance or Super admin verifies the partner holds it, in one step. That starts the stage.
   Money out (advances, releases, inspector payouts): a Project admin verifies, a different admin (Finance or Super) confirms. */
export async function verifyPayment(actor: User | null, paymentId: string) {
  const a = requireCap(actor, "verify");
  await db.transaction(async (tx) => {
    const [pay] = await tx.update(schema.payments).set({ status: "verified", verifiedBy: a.id, verifiedAt: new Date() })
      .where(and(eq(schema.payments.id, paymentId), eq(schema.payments.status, "pending"), ne(schema.payments.kind, "fund"))).returning();
    if (!pay) {
      const [x] = await tx.select().from(schema.payments).where(eq(schema.payments.id, paymentId));
      if (x?.kind === "fund") fail("Escrow funding is verified in one step by a Finance or Super admin");
    }
    if (!pay) fail("This payment isn't waiting for verification");
    const p = await getProject(tx, pay.projectId);
    await audit(tx, a, "Payment verified", `${pay.kind} · ${p.code} · ${ngn(pay.amount)}`, p.id);
    await notifyAdmins(tx, "finance", `A ${pay.kind} payment of ${ngn(pay.amount)} for ${p.code} is verified and waiting for confirmation.`);
  });
}

/** Confirm a payment. Funding needs one Finance or Super admin. Anything paid out needs a verification by a different admin first,
    and the database also refuses a confirmation by the admin who verified it. */
export async function confirmPayment(actor: User | null, paymentId: string) {
  const a = requireCap(actor, "confirm");
  const [pre] = await db.select().from(schema.payments).where(eq(schema.payments.id, paymentId));
  if (!pre) fail("Payment not found");
  if (pre!.kind === "fund") { await confirmFunding(a, pre!); return pre!.kind; }
  if (pre!.status === "pending") fail("A Project admin must verify this payment first");
  if (pre!.status !== "verified") fail("This payment is already settled");
  if (pre!.verifiedBy === a.id) fail("You verified this payment, so a different admin must confirm it");
  let releaseRef: string | undefined;
  if (pre!.kind === "release" || pre!.kind === "advance") {
    const [fund] = await db.select().from(schema.payments).where(and(eq(schema.payments.stageId, pre!.stageId!), eq(schema.payments.kind, "fund")));
    const p = await getProject(db, pre!.projectId);
    const [c] = await db.select().from(schema.users).where(eq(schema.users.id, p.contractorId!));
    releaseRef = (await services.escrow.instructRelease({ fundingRef: fund?.externalRef ?? "", amountKobo: pre!.amount, payee: c?.name ?? "" })).ref;
  }
  await db.transaction(async (tx) => {
    const [pay] = await tx.update(schema.payments).set({
      status: "confirmed", confirmedBy: a.id, confirmedAt: new Date(), ...(releaseRef ? { externalRef: releaseRef } : {}),
    }).where(and(eq(schema.payments.id, paymentId), eq(schema.payments.status, "verified"), ne(schema.payments.verifiedBy, a.id))).returning();
    if (!pay) fail("This payment changed. Refresh and try again.");
    const p = await getProject(tx, pay.projectId);
    if (pay.kind === "advance") {
      const s = await lockStage(tx, pay.stageId!);
      await tx.update(schema.stages).set({ status: "funded" }).where(eq(schema.stages.id, s.id));
      await audit(tx, a, "Advance release instruction sent", `${p.code} stage ${n(s)} · ${s.advancePct}% · ${ngn(pay.amount)} · ${pay.externalRef}`, p.id);
      if (p.contractorId) await notify(tx, p.contractorId, `${p.code} ${p.name}: the escrow partner is paying your ${s.advancePct}% advance of ${ngn(pay.amount)} for stage ${n(s)} (${s.name}). Ref ${pay.externalRef}. You can start work, then request an inspection when it's done.`, ["Push", "WhatsApp", "Email"]);
      await notify(tx, p.ownerId, `The agreed advance of ${ngn(pay.amount)} for stage ${n(s)} of ${p.name} was released to your contractor. The rest is paid after the inspection passes.`);
    } else if (pay.kind === "release") {
      const s = await lockStage(tx, pay.stageId!);
      await tx.update(schema.stages).set({ status: "paid" }).where(eq(schema.stages.id, s.id));
      const all = await stagesOf(tx, p.id);
      if (all.every((x) => x.id === s.id || x.status === "paid")) await tx.update(schema.projects).set({ status: "complete" }).where(eq(schema.projects.id, p.id));
      await audit(tx, a, "Release instruction sent", `${p.code} stage ${n(s)} · ${pay.externalRef}`, p.id);
      if (p.contractorId) await notify(tx, p.contractorId, `Stage ${n(s)} (${s.name}) has been paid by the escrow partner. Ref ${pay.externalRef}.`, ["WhatsApp"]);
      await notify(tx, p.ownerId, `The escrow partner released stage ${n(s)} of ${p.name} to your contractor.`);
    } else {
      await audit(tx, a, "Inspector paid", `${ngn(pay.amount)}`, p.id);
      if (pay.payeeId) await notify(tx, pay.payeeId, `SiteProof paid you ${ngn(pay.amount)} for your inspection on ${p.code}.`, ["Push"]);
    }
  });
  return pre!.kind;
}

/** A Finance or Super admin verifies the escrow partner holds a stage's funds. One check is enough: it starts the stage.
    On the advance plan, the stage's agreed advance is then queued for the usual two-admin payout. */
async function confirmFunding(a: User, pre: typeof schema.payments.$inferSelect) {
  if (pre.status === "confirmed") fail("This funding is already verified");
  if (pre.status === "rejected") fail("This payment was rejected");
  await db.transaction(async (tx) => {
    const [pay] = await tx.update(schema.payments).set({
      status: "confirmed", verifiedBy: pre.verifiedBy ?? a.id, verifiedAt: pre.verifiedAt ?? new Date(), confirmedBy: a.id, confirmedAt: new Date(),
    }).where(and(eq(schema.payments.id, pre.id), eq(schema.payments.status, pre.status))).returning();
    if (!pay) fail("This payment changed. Refresh and try again.");
    const p = await getProject(tx, pay.projectId);
    const s = await lockStage(tx, pay.stageId!);
    const adv = p.paymentModel === "advance" ? advanceKobo(s) : 0;
    await tx.update(schema.stages).set({ status: adv ? "advance" : "funded" }).where(eq(schema.stages.id, s.id));
    if (p.escrow) {
      const total = Math.round(s.amount * (ESCROW.partnerPct + ESCROW.marginPct) / 100);
      await tx.insert(schema.fees).values({
        projectId: p.id, kind: "escrow", label: `Escrow handling, stage ${n(s)} (partner ${ESCROW.partnerPct}% + SiteProof ${ESCROW.marginPct}%)`,
        amount: total, currency: "NGN", marginAmount: Math.round(s.amount * ESCROW.marginPct / 100), ref: pay.externalRef,
      });
    }
    await audit(tx, a, "Funding verified, stage started", `${p.code} stage ${n(s)} · ${ngn(pay.amount)} · ${pay.externalRef}`, p.id);
    if (adv) {
      await tx.insert(schema.payments).values({ kind: "advance", projectId: p.id, stageId: s.id, payeeId: p.contractorId, amount: adv });
      await notifyAdmins(tx, "project", `${p.code} stage ${n(s)} is funded. Verify the agreed ${s.advancePct}% advance of ${ngn(adv)} to the contractor.`);
      if (p.contractorId) await notify(tx, p.contractorId, `${p.code} ${p.name}: stage ${n(s)} (${s.name}) is funded. The escrow partner holds ${ngn(s.amount)} for it. Your ${s.advancePct}% advance of ${ngn(adv)} is being released. You'll get an alert when it's paid.`, ["Push", "WhatsApp", "Email"]);
      await notify(tx, p.ownerId, `Your funds for stage ${n(s)} of ${p.name} are verified as held by the escrow partner. The agreed advance of ${ngn(adv)} is being released to your contractor.`);
    } else {
      if (p.contractorId) await notify(tx, p.contractorId, `${p.code} ${p.name}: stage ${n(s)} (${s.name}) is funded. The escrow partner holds ${ngn(s.amount)} for it. You can start work, then request an inspection when it's done.`, ["Push", "WhatsApp", "Email"]);
      await notify(tx, p.ownerId, `Your funds for stage ${n(s)} of ${p.name} are confirmed as held by the escrow partner.`);
    }
  });
}

/* ---------- Inspections ---------- */
export async function requestInspection(actor: User | null, stageId: string) {
  const c = requireKind(actor, "contractor");
  await db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    const p = await getProject(tx, s.projectId);
    if (p.contractorId !== c.id) fail("Stage not found");
    if (p.pausedAt) fail(PAUSED);
    if (s.status !== "funded") fail("You can request an inspection once the stage is funded and the work is done");
    await tx.update(schema.stages).set({ status: "requested" }).where(eq(schema.stages.id, s.id));
    await audit(tx, c, "Inspection requested", `${p.code} stage ${n(s)}`, p.id);
    await notifyAdmins(tx, "project", `${p.code} stage ${n(s)} is ready for inspection. Assign an inspector.`);
    await notify(tx, p.ownerId, `${c.name} says stage ${n(s)} (${s.name}) is complete. SiteProof is sending an inspector.`);
  });
}

export async function assign(tx: Tx, a: User, s: Stage, inspectorId: string, kind: "standard" | "spot" | "reinspect" | "owner_spot", spotId?: string) {
  const [i] = await tx.select().from(schema.users).where(and(eq(schema.users.id, inspectorId), eq(schema.users.kind, "inspector")));
  if (!i || i.status !== "active") fail("Choose an active inspector");
  const p = await getProject(tx, s.projectId);
  if (kind !== "standard") {
    const prev = await tx.select().from(schema.inspections).where(eq(schema.inspections.stageId, s.id));
    if (prev.some((x) => x.inspectorId === inspectorId)) fail("Choose a different inspector from the one who already inspected this stage");
  }
  const [ins] = await tx.insert(schema.inspections).values({
    projectId: p.id, stageId: s.id, inspectorId, kind, spotId: spotId ?? null, deadline: new Date(Date.now() + INSPECTION_DEADLINE_HOURS * 3_600_000),
  }).returning();
  await audit(tx, a, kind === "standard" ? "Inspector assigned" : kind === "spot" ? "Spot-check ordered" : kind === "owner_spot" ? "Owner spot-check assigned" : "Re-inspection assigned", `${p.code} stage ${n(s)} · ${i!.name}`, p.id);
  await notify(tx, inspectorId, `New ${kind === "standard" ? "inspection" : kind === "spot" || kind === "owner_spot" ? "unannounced spot-check" : "re-inspection"}: ${p.name}, stage ${n(s)}. Visit within ${INSPECTION_DEADLINE_HOURS} hours.`, ["Push"]);
  return ins;
}

export async function assignInspector(actor: User | null, stageId: string, inspectorId: string) {
  const a = requireCap(actor, "project");
  return db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    if (s.status !== "requested") fail("This stage isn't waiting for an inspector");
    const ins = await assign(tx, a, s, inspectorId, "standard");
    await tx.update(schema.stages).set({ status: "inspecting" }).where(eq(schema.stages.id, s.id));
    return ins;
  });
}

export async function orderSpotCheck(actor: User | null, stageId: string, inspectorId: string) {
  const a = requireCap(actor, "project");
  return db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    if (s.status !== "review") fail("Spot-checks can be ordered while a report is under review");
    return assign(tx, a, s, inspectorId, "spot");
  });
}

export type MediaIn = { kind: "photo" | "video"; fileKey: string; lat: number; lng: number; takenAt: Date };

/** The inspector submits from site. Photos must carry GPS within the project's geo-tag radius of the site pin. */
export async function submitReport(actor: User | null, inspectionId: string, input: { verdict: "pass" | "fail"; notes: string; lat: number; lng: number; media: MediaIn[] }) {
  const i = requireKind(actor, "inspector");
  if (input.media.filter((m) => m.kind === "photo").length < 4) fail("Add at least 4 photos");
  if (input.notes.trim().length < 10) fail("Add notes on what you checked");
  return db.transaction(async (tx) => {
    const [ins] = await tx.select().from(schema.inspections).where(eq(schema.inspections.id, inspectionId));
    if (!ins || ins.inspectorId !== i.id) fail("Inspection not found");
    if (ins!.status !== "assigned") fail("This inspection has already been submitted");
    const p = await getProject(tx, ins!.projectId);
    const far = p.lat != null && p.lng != null ? Math.round(Math.max(0, ...input.media.map((m) => distanceM(m.lat, m.lng, p.lat!, p.lng!)))) : null;
    const R = p.geoRadiusM;
    if (far != null && far > R && !DEMO) fail(`You're ${far} m from the site pin the owner set. Go within ${R} m of the pin, then take the photos and submit.`);
    const geo = far == null ? "no site pin, location not matched" : `location match ${far <= R ? "passed" : "failed"} (furthest ${far} m, limit ${R} m)`;
    const s = await lockStage(tx, ins!.stageId);
    await tx.update(schema.inspections).set({ status: "submitted", submittedAt: new Date(), verdict: input.verdict, notes: input.notes.trim(), lat: input.lat, lng: input.lng })
      .where(eq(schema.inspections.id, ins!.id));
    await tx.insert(schema.inspectionMedia).values(input.media.map((m) => ({ ...m, inspectionId: ins!.id })));
    if (ins!.kind === "standard") await tx.update(schema.stages).set({ status: "review" }).where(eq(schema.stages.id, s.id));
    if (ins!.kind === "reinspect") await tx.update(schema.stages).set({ status: "decision" }).where(eq(schema.stages.id, s.id));
    if (ins!.kind === "owner_spot" && ins!.spotId) await tx.update(schema.spotChecks).set({ status: "review" }).where(eq(schema.spotChecks.id, ins!.spotId));
    await tx.insert(schema.payments).values({
      kind: "payout", projectId: p.id, stageId: s.id, inspectionId: ins!.id, payeeId: i.id, amount: PAYOUT.baseKobo + PAYOUT.transportKobo,
    });
    await audit(tx, i, "Report submitted", `${p.code} stage ${n(s)} · ${input.media.length} items · ${geo}`, p.id);
    await notifyAdmins(tx, "project", `${i.name} submitted the ${ins!.kind} report for ${p.code} stage ${n(s)}.`);
  });
}

/** Project admin publishes a reviewed report to the owner. Inspection fees were prepaid with the setup fee, so nothing is charged. */
export async function publishReport(actor: User | null, inspectionId: string) {
  const a = requireCap(actor, "project");
  const [ins] = await db.select().from(schema.inspections).where(eq(schema.inspections.id, inspectionId));
  if (!ins || ins.status !== "submitted") fail("This report isn't waiting to be published");
  if (ins!.kind === "owner_spot") fail("Publish owner spot-checks from the spot-check card");
  const p = await getProject(db, ins!.projectId);
  await db.transaction(async (tx) => {
    const s = await lockStage(tx, ins!.stageId);
    await tx.update(schema.inspections).set({ status: "published", publishedBy: a.id, publishedAt: new Date() }).where(eq(schema.inspections.id, ins!.id));
    if (ins!.kind === "standard") await tx.update(schema.stages).set({ status: "report" }).where(eq(schema.stages.id, s.id));
    await audit(tx, a, "Report published", `${p.code} stage ${n(s)} · covered by the prepaid inspection fee`, p.id);
    if (ins!.kind === "standard") await notify(tx, p.ownerId, `The inspection report for stage ${n(s)} of ${p.name} is ready. Approve it to release payment, or dispute it.`);
  });
}

/* ---------- Owner decision ---------- */
export async function approveStage(actor: User | null, stageId: string) {
  const o = requireKind(actor, "owner");
  await db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    const p = await getProject(tx, s.projectId);
    if (p.ownerId !== o.id) fail("Stage not found");
    if (s.status !== "report") fail("There is no report waiting for your approval");
    await tx.update(schema.stages).set({ status: "approved" }).where(eq(schema.stages.id, s.id));
    const rest = s.amount - (await advancePaid(tx, s.id));
    await tx.insert(schema.payments).values({ kind: "release", projectId: p.id, stageId: s.id, amount: rest });
    await audit(tx, o, "Stage approved by owner", `${p.code} stage ${n(s)}`, p.id);
    await notifyAdmins(tx, "project", `${o.name} approved ${p.code} stage ${n(s)}. Verify the release of ${ngn(rest)}${rest < s.amount ? " (the balance after the advance)" : ""}.`);
  });
}

/** The owner disputes a report. The re-inspection costs half the project's per-inspection fee, paid by card now. */
export async function disputeStage(actor: User | null, stageId: string, reason: string, cardToken = "") {
  const o = requireKind(actor, "owner");
  if (reason.trim().length < 10) fail("Describe what's wrong in a sentence or two");
  const pre = await getStage(db, stageId), pp = await getProject(db, pre.projectId);
  if (pp.ownerId !== o.id) fail("Stage not found");
  if (pre.status !== "report") fail("You can dispute a stage while its report is waiting for you");
  if (!cardToken.trim()) fail("Add a card to pay for the re-inspection");
  const fee = reinspectionKobo(projectPrices(pp).perInspectionKobo);
  const charge = await services.card.charge({ amountKobo: fee, description: "Dispute re-inspection (50% of the inspection fee)", cardToken });
  if (!charge.ok) fail("Payment failed: " + charge.reason);
  await db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    const p = await getProject(tx, s.projectId);
    if (p.ownerId !== o.id) fail("Stage not found");
    if (s.status !== "report") fail("You can dispute a stage while its report is waiting for you");
    await tx.update(schema.stages).set({ status: "disputed" }).where(eq(schema.stages.id, s.id));
    await tx.insert(schema.disputes).values({ stageId: s.id, raisedBy: o.id, reason: reason.trim() });
    await tx.insert(schema.fees).values({
      projectId: p.id, kind: "reinspect", label: `Dispute re-inspection, stage ${n(s)} (50% of the inspection fee)`, amount: fee, currency: "NGN", ref: charge.ref,
      cardCost: Math.round(fee * REPORTING.cardPct / 100 + REPORTING.cardFixedKobo),
    });
    await audit(tx, o, "Stage disputed", `${p.code} stage ${n(s)} · ${reason.trim()} · re-inspection fee ${ngn(fee)} paid, ${charge.ref}`, p.id);
    await notifyAdmins(tx, "project", `${o.name} disputed ${p.code} stage ${n(s)}. Assign a different inspector to re-check.`);
    if (p.contractorId) await notify(tx, p.contractorId, `${o.name} disputed stage ${n(s)} of ${p.name}. Payment is frozen until SiteProof decides.`);
  });
}

export async function assignReinspection(actor: User | null, stageId: string, inspectorId: string) {
  const a = requireCap(actor, "project");
  return db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    if (s.status !== "disputed") fail("This stage isn't disputed");
    const ins = await assign(tx, a, s, inspectorId, "reinspect");
    await tx.update(schema.stages).set({ status: "reinspect" }).where(eq(schema.stages.id, s.id));
    return ins;
  });
}

export const DECISIONS = { hold: "Hold", redo: "Partial redo", confirm: "Fix confirmed, back to the owner for review" } as const;
export type Decision = keyof typeof DECISIONS;

/** After the re-inspection, a Project or Super admin compares the reports and decides, with a reason:
    hold the stage, send part of the work back (partial redo), or confirm the fix to the owner. SiteProof never releases payment
    itself: after a confirmed fix the owner reviews the reports again and approves for payment or disputes again. */
export async function decideDispute(actor: User | null, stageId: string, outcome: Decision, note: string) {
  const a = requireCap(actor, "project");
  if (!(outcome in DECISIONS)) fail("Choose Hold, Partial redo or Confirm fix");
  if (note.trim().length < 10) fail("Explain the decision for the owner and contractor");
  await db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    const p = await getProject(tx, s.projectId);
    if (s.status !== "decision") fail("This stage isn't waiting for a decision");
    await tx.update(schema.disputes).set({ decision: `${outcome}: ${note.trim()}`, decidedBy: a.id, decidedAt: new Date() })
      .where(and(eq(schema.disputes.stageId, s.id), sql`${schema.disputes.decidedAt} is null`));
    // The re-inspection report goes to the owner with the decision. The owner already paid 50% of the inspection fee for it.
    await tx.update(schema.inspections).set({ status: "published", publishedBy: a.id, publishedAt: new Date() })
      .where(and(eq(schema.inspections.stageId, s.id), eq(schema.inspections.kind, "reinspect"), eq(schema.inspections.status, "submitted")));
    const next = outcome === "confirm" ? "report" : outcome === "redo" ? "funded" : "hold";
    await tx.update(schema.stages).set({ status: next, decisionNote: `${DECISIONS[outcome]}: ${note.trim()}` }).where(eq(schema.stages.id, s.id));
    await audit(tx, a, "Dispute decided", `${p.code} stage ${n(s)} · ${DECISIONS[outcome]} · ${note.trim()}`, p.id);
    const msg = `SiteProof's decision on the dispute for stage ${n(s)} of ${p.name}: ${DECISIONS[outcome]}. ${note.trim()}`;
    await notify(tx, p.ownerId, outcome === "confirm" ? `${msg} Review the reports again, then approve the stage for payment or dispute it again.` : msg);
    if (p.contractorId) await notify(tx, p.contractorId, outcome === "confirm" ? `${msg} The owner reviews the reports again before any payment.` : msg);
  });
}

/** Lift a hold placed by a dispute decision: the contractor redoes the stage and requests a new inspection. */
export async function liftHold(actor: User | null, stageId: string) {
  const a = requireCap(actor, "project");
  await db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    const p = await getProject(tx, s.projectId);
    if (s.status !== "hold") fail("This stage isn't on hold");
    await tx.update(schema.stages).set({ status: "funded" }).where(eq(schema.stages.id, s.id));
    await audit(tx, a, "Hold lifted", `${p.code} stage ${n(s)}`, p.id);
    if (p.contractorId) await notify(tx, p.contractorId, `SiteProof lifted the hold on stage ${n(s)} of ${p.name}. Finish the work, then request an inspection.`);
    await notify(tx, p.ownerId, `SiteProof lifted the hold on stage ${n(s)} of ${p.name}. The contractor will request a new inspection.`);
  });
}

export { distanceM };
