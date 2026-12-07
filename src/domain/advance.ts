import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema, type Tx } from "@/db";
import type { ProposedStage } from "@/db/schema";
import { ADVANCE_MAX, REPORTING, advanceKobo, capText, milestoneCap, planOf, projectPrices } from "@/lib/config";
import { services } from "@/lib/services";
import { fail } from "@/lib/errors";
import { fd, ngn } from "@/lib/format";
import { audit, notify, type Executor, type User } from "./common";
import { getProject, requireKind } from "./guards";
import { issueAgreement } from "./agreements";

/* ---------- Agreed advance per stage ----------
   1. The owner picks this model and pays the setup fee. A Finance or Super admin confirms the fee, which invites the contractor.
   2. The contractor joins, then proposes the stages: each with a price, dates and an advance % (0 to ADVANCE_MAX).
   3. The owner accepts, or sends it back with notes on specific stages. The contractor revises and resubmits, as often as needed.
   4. When the owner accepts, the stages become the project's milestones and its dates are fixed. Funding then works as usual,
      except that once a stage is funded its advance is paid out (two-admin check) and the rest after the inspection passes. */

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const stageIn = z.object({
  name: z.string().trim().min(2, "Name every stage"),
  completeMeans: z.string().trim().min(5, "Say what 'complete' means for every stage"),
  amountNaira: z.number().int().positive("Every stage needs a price"),
  advancePct: z.number().int().min(0, "The advance can't be negative").max(ADVANCE_MAX, `The advance can be at most ${ADVANCE_MAX}% of a stage`),
  start: z.string().regex(dateRe, "Set a start date for every stage"),
  end: z.string().regex(dateRe, "Set an end date for every stage"),
});
export type ProposalInput = z.input<typeof stageIn>[];

export const proposalsOf = (x: Executor, projectId: string) =>
  x.select().from(schema.stageProposals).where(eq(schema.stageProposals.projectId, projectId)).orderBy(asc(schema.stageProposals.round));

async function latest(x: Executor | Tx, projectId: string) {
  const [r] = await x.select().from(schema.stageProposals).where(eq(schema.stageProposals.projectId, projectId)).orderBy(desc(schema.stageProposals.round)).limit(1);
  return r ?? null;
}

/** Where an advance-plan project is in the agreement. */
export type DealState = "fee" | "invited" | "propose" | "review" | "changes" | "agreed" | "closed";
export function dealState(p: { status: string; setupFeeConfirmedAt: Date | null; scheduleStatus: string }, last: { decision: string | null } | null): DealState {
  if (p.status === "rejected") return "closed";
  if (p.status === "submitted") return "fee";
  if (p.status === "accepted") return "invited";
  if (p.scheduleStatus === "approved") return "agreed";
  if (!last) return "propose";
  return last.decision === "changes" ? "changes" : last.decision === "accepted" ? "agreed" : "review";
}

/** The contractor sends a round of stages to the owner. */
export async function submitProposal(actor: User | null, projectId: string, input: ProposalInput) {
  const c = requireKind(actor, "contractor");
  const rows = z.array(stageIn).min(1, "Propose at least one stage").max(60, "A project can have at most 60 stages").parse(input);
  return db.transaction(async (tx) => {
    const p = await getProject(tx, projectId);
    if (p.contractorId !== c.id || p.paymentModel !== "advance") fail("Project not found");
    if (p.status !== "active") fail("Join the project first");
    if (p.scheduleStatus === "approved") fail("The owner already agreed the stages");
    const plan = planOf(p.plan);
    if (rows.length > milestoneCap(plan, p.extraMilestones)) fail(`The owner's ${plan.name} plan covers ${capText(plan, p.extraMilestones)}. You proposed ${rows.length}.`);
    rows.forEach((r, i) => {
      if (r.end < r.start) fail(`Stage ${i + 1} ends before it starts`);
      if (i && r.start < rows[i - 1].start) fail(`Stage ${i + 1} can't start before stage ${i}`);
    });
    const last = await latest(tx, p.id);
    if (last && !last.decision) fail("Your last proposal is still with the owner");
    const stages: ProposedStage[] = rows.map((r) => ({ name: r.name, completeMeans: r.completeMeans, amount: r.amountNaira * 100, advancePct: r.advancePct, start: r.start, end: r.end }));
    const round = (last?.round ?? 0) + 1;
    await tx.insert(schema.stageProposals).values({ projectId: p.id, round, stages, submittedBy: c.id });
    const start = stages[0].start, end = stages.reduce((m, s) => (s.end > m ? s.end : m), stages[0].end);
    await tx.update(schema.projects).set({ scheduleStatus: "submitted", scheduleSubmittedAt: new Date(), scheduleNote: null, startDate: start, endDate: end }).where(eq(schema.projects.id, p.id));
    const total = stages.reduce((t, s) => t + s.amount, 0), adv = stages.reduce((t, s) => t + advanceKobo(s), 0);
    await audit(tx, c, round === 1 ? "Stages proposed" : "Stages revised and resubmitted", `${p.code} · round ${round} · ${stages.length} stages · ${ngn(total)} · advances ${ngn(adv)}`, p.id);
    await notify(tx, p.ownerId, `${c.name} ${round === 1 ? "proposed" : "revised"} the stages for ${p.name}: ${stages.length} stages, ${ngn(total)}, ${fd(start)} – ${fd(end)}. Review them in SiteProof.`);
    return round;
  });
}

/** The owner sends the proposal back with notes. At least one note: on a stage, or overall. Notes are keyed by stage position. */
export async function requestProposalChanges(actor: User | null, projectId: string, notes: Record<string, string>, general: string) {
  const o = requireKind(actor, "owner");
  const clean = Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
  if (!Object.keys(clean).length && general.trim().length < 3) fail("Say what needs to change, on the stages concerned or overall");
  await db.transaction(async (tx) => {
    const p = await getProject(tx, projectId);
    if (p.ownerId !== o.id || p.paymentModel !== "advance") fail("Project not found");
    const last = await latest(tx, p.id);
    if (!last || last.decision) fail("There's no proposal waiting for your review");
    for (const k of Object.keys(clean)) if (!last!.stages[Number(k)]) fail("That stage isn't in this proposal");
    await tx.update(schema.stageProposals).set({ decision: "changes", notes: clean, generalNote: general.trim() || null, reviewedAt: new Date() }).where(eq(schema.stageProposals.id, last!.id));
    await tx.update(schema.projects).set({ scheduleStatus: "changes", scheduleNote: general.trim() || null }).where(eq(schema.projects.id, p.id));
    const which = Object.keys(clean).map((k) => Number(k) + 1).sort((a, b) => a - b);
    const detail = [which.length ? `notes on stage${which.length === 1 ? "" : "s"} ${which.join(", ")}` : "", general.trim()].filter(Boolean).join(" · ");
    await audit(tx, o, "Changes asked to proposed stages", `${p.code} · round ${last!.round} · ${detail}`, p.id);
    if (p.contractorId) await notify(tx, p.contractorId, `${o.name} asked for changes to your proposed stages for ${p.name} (${detail}). Revise and resubmit them in SiteProof.`);
  });
}

/** The owner agrees the proposal. Its stages become the project's milestones, with their advance %, and the dates are fixed.
    The owner prepays one inspection per stage (stages × the project's per-inspection fee) by card at the same time. */
export async function acceptProposal(actor: User | null, projectId: string, cardToken = "") {
  const o = requireKind(actor, "owner");
  const pre = await getProject(db, projectId);
  if (pre.ownerId !== o.id || pre.paymentModel !== "advance") fail("Project not found");
  const waiting = await latest(db, pre.id);
  if (!waiting || waiting.decision) fail("There's no proposal waiting for your review");
  if (!cardToken.trim()) fail("Add a card to prepay the inspection fees");
  const per = projectPrices(pre).perInspectionKobo, nInsp = waiting!.stages.length, inspTotal = nInsp * per;
  const charge = await services.card.charge({ amountKobo: inspTotal, description: `${nInsp} prepaid inspection${nInsp === 1 ? "" : "s"}`, cardToken });
  if (!charge.ok) fail("Payment failed: " + charge.reason);
  const res = await db.transaction(async (tx) => {
    const p = await getProject(tx, projectId);
    if (p.ownerId !== o.id || p.paymentModel !== "advance") fail("Project not found");
    const last = await latest(tx, p.id);
    if (!last || last.decision) fail("There's no proposal waiting for your review");
    if (last!.id !== waiting!.id) fail("The contractor changed the stages while you were paying. Refresh and review them again.");
    const existing = await tx.select({ id: schema.stages.id }).from(schema.stages).where(eq(schema.stages.projectId, p.id));
    if (existing.length) fail("This project already has agreed stages");
    const ss = last!.stages;
    await tx.update(schema.stageProposals).set({ decision: "accepted", reviewedAt: new Date() }).where(eq(schema.stageProposals.id, last!.id));
    await tx.insert(schema.stages).values(ss.map((s, i) => ({
      projectId: p.id, idx: i, name: s.name, completeMeans: s.completeMeans, amount: s.amount, advancePct: s.advancePct, plannedStart: s.start, plannedEnd: s.end,
    })));
    const start = ss[0].start, end = ss.reduce((m, s) => (s.end > m ? s.end : m), ss[0].end);
    await tx.update(schema.projects).set({ scheduleStatus: "approved", scheduleApprovedAt: new Date(), scheduleNote: null, startDate: start, endDate: end }).where(eq(schema.projects.id, p.id));
    const total = ss.reduce((t, s) => t + s.amount, 0);
    await tx.insert(schema.fees).values({
      projectId: p.id, kind: "inspection", label: `Inspection fees prepaid, ${nInsp} stage${nInsp === 1 ? "" : "s"} × ${ngn(per)}`, amount: inspTotal, currency: "NGN", ref: charge.ref,
      cardCost: Math.round(inspTotal * REPORTING.cardPct / 100 + REPORTING.cardFixedKobo),
    });
    await audit(tx, o, "Stages agreed, project started", `${p.code} · round ${last!.round} · ${ss.length} stages · ${ngn(total)} · ${fd(start)} – ${fd(end)}`, p.id);
    if (p.contractorId) await notify(tx, p.contractorId, `${o.name} agreed your stages for ${p.name}. The project has started. You'll get an alert when stage 1 is funded and its advance is on the way.`, ["WhatsApp", "Email"]);
    await notify(tx, o.id, `You agreed the stages for ${p.name}. Fund stage 1 to get work started.`, ["Email"]);
    return { stages: ss.length };
  });
  // The signed milestone agreement: a new version now that the stages, prices, dates and advances are agreed.
  await issueAgreement(projectId, "Stages, prices, dates and advances agreed");
  return res;
}

/** Advance already paid out for a stage, in kobo. The release after inspection pays the rest. */
export async function advancePaid(x: Executor | Tx, stageId: string) {
  const r = await x.select().from(schema.payments).where(and(eq(schema.payments.stageId, stageId), eq(schema.payments.kind, "advance"), eq(schema.payments.status, "confirmed")));
  return r.reduce((t, p) => t + p.amount, 0);
}
