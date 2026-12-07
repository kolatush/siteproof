import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { REPORTING, projectPrices } from "@/lib/config";
import { fail } from "@/lib/errors";
import { ngn } from "@/lib/format";
import { services } from "@/lib/services";
import { audit, notify, notifyAdmins, type User } from "./common";
import { getProject, getStage, lockStage, requireCap, requireKind } from "./guards";
import { assign } from "./stages";

/* Spot-checks the owner asks for and pays for at the plan's per-inspection fee.
   Only Finance and Super admins (to confirm the payment) and Project admins (to assign) hear about it, after payment.
   The contractor is told only if the owner sends them issues to fix. Work keeps going unless the owner asks for a pause,
   which a Project or Super admin applies.
   status: paid -> assigned -> review -> report -> clear | fixing -> closed */

export const SPOT_STATUS = {
  paid: "Paid, SiteProof is assigning an inspector",
  assigned: "Inspector visiting unannounced",
  review: "In SiteProof review",
  report: "Report ready for the owner",
  clear: "Closed, no issues found",
  fixing: "Contractor fixing the issues",
  closed: "Contractor confirmed the issues are fixed",
} as const;
export type SpotStatus = keyof typeof SPOT_STATUS;
export type Spot = typeof schema.spotChecks.$inferSelect;

const CHECKABLE = new Set(["advance", "funded", "requested", "inspecting", "review", "report", "disputed", "reinspect", "decision", "hold"]);

async function lockSpot(tx: Tx, id: string) {
  const [s] = await tx.select().from(schema.spotChecks).where(eq(schema.spotChecks.id, id)).for("update");
  if (!s) fail("Spot-check not found");
  return s!;
}
const stageNo = async (tx: Tx, stageId: string) => (await getStage(tx, stageId)).idx + 1;

/** The owner describes what to check and pays by card. Admins are told only once payment succeeds. */
export async function requestSpotCheck(actor: User | null, stageId: string, description: string, cardToken = "") {
  const o = requireKind(actor, "owner");
  const what = description.trim();
  if (what.length < 10) fail("Describe what the inspector should check, in a sentence or two");
  const s0 = await getStage(db, stageId), p0 = await getProject(db, s0.projectId);
  if (p0.ownerId !== o.id) fail("Stage not found");
  if (p0.status !== "active") fail("Spot-checks start once the project is active");
  if (!CHECKABLE.has(s0.status)) fail("You can ask for a spot-check once the stage is funded and work has started");
  if (!cardToken.trim()) fail("Add a card to pay for the spot-check");
  const fee = projectPrices(p0).perInspectionKobo;
  const charge = await services.card.charge({ amountKobo: fee, description: "Owner spot-check", cardToken });
  if (!charge.ok) fail("Payment failed: " + charge.reason);
  return db.transaction(async (tx) => {
    const s = await lockStage(tx, stageId);
    const p = await getProject(tx, s.projectId);
    const [spot] = await tx.insert(schema.spotChecks).values({
      projectId: p.id, stageId: s.id, requestedBy: o.id, description: what, amount: fee, ref: charge.ref,
    }).returning();
    await tx.insert(schema.fees).values({
      projectId: p.id, kind: "spot", label: `Owner spot-check, stage ${s.idx + 1}`, amount: fee, currency: "NGN", ref: charge.ref,
      cardCost: Math.round(fee * REPORTING.cardPct / 100 + REPORTING.cardFixedKobo),
    });
    await audit(tx, o, "Owner spot-check paid", `${p.code} stage ${s.idx + 1} · ${ngn(fee)} · ${charge.ref} · ${what}`, p.id);
    // "finance" also reaches Super admins; Project admins assign the inspector. Never the contractor.
    await notifyAdmins(tx, "finance", `${o.name} paid ${ngn(fee)} for a spot-check on ${p.code} stage ${s.idx + 1} (${charge.ref}).`);
    await notifyAdmins(tx, "project", `Owner spot-check on ${p.code} stage ${s.idx + 1}: "${what}". Assign an inspector. Don't tell the contractor.`);
    return spot;
  });
}

export async function assignSpotCheck(actor: User | null, spotId: string, inspectorId: string) {
  const a = requireCap(actor, "project");
  return db.transaction(async (tx) => {
    const sp = await lockSpot(tx, spotId);
    if (sp.status !== "paid") fail("This spot-check already has an inspector");
    const s = await lockStage(tx, sp.stageId);
    const ins = await assign(tx, a, s, inspectorId, "owner_spot", sp.id);
    await tx.update(schema.spotChecks).set({ status: "assigned" }).where(eq(schema.spotChecks.id, sp.id));
    await notify(tx, inspectorId, `What the owner wants checked: ${sp.description}`, ["Push"]);
    return ins;
  });
}

/** A Project admin publishes the reviewed spot-check report to the owner. Already paid, so nothing is charged. */
export async function publishSpotCheck(actor: User | null, spotId: string) {
  const a = requireCap(actor, "project");
  await db.transaction(async (tx) => {
    const sp = await lockSpot(tx, spotId);
    if (sp.status !== "review") fail("This spot-check report isn't waiting to be published");
    const p = await getProject(tx, sp.projectId);
    await tx.update(schema.inspections).set({ status: "published", publishedBy: a.id, publishedAt: new Date() })
      .where(and(eq(schema.inspections.spotId, sp.id), eq(schema.inspections.status, "submitted")));
    await tx.update(schema.spotChecks).set({ status: "report" }).where(eq(schema.spotChecks.id, sp.id));
    await audit(tx, a, "Spot-check report published", `${p.code} stage ${await stageNo(tx, sp.stageId)}`, p.id);
    await notify(tx, p.ownerId, `Your spot-check report for ${p.name} is ready. Close it if all is well, or send the issues to the contractor to fix.`);
  });
}

async function ownerSpot(tx: Tx, o: User, spotId: string) {
  const sp = await lockSpot(tx, spotId);
  const p = await getProject(tx, sp.projectId);
  if (p.ownerId !== o.id) fail("Spot-check not found");
  return { sp, p };
}

export async function ownerCloseSpot(actor: User | null, spotId: string) {
  const o = requireKind(actor, "owner");
  await db.transaction(async (tx) => {
    const { sp, p } = await ownerSpot(tx, o, spotId);
    if (sp.status !== "report") fail("This spot-check isn't waiting for you");
    await tx.update(schema.spotChecks).set({ status: "clear", closedAt: new Date() }).where(eq(schema.spotChecks.id, sp.id));
    await audit(tx, o, "Spot-check closed, no issues", `${p.code} stage ${await stageNo(tx, sp.stageId)}`, p.id);
  });
}

/** The owner sends the issues found to the contractor, who must fix them and confirm closure. Work isn't paused. */
export async function ownerSendIssues(actor: User | null, spotId: string, issues: string) {
  const o = requireKind(actor, "owner");
  const txt = issues.trim();
  if (txt.length < 10) fail("List the issues the contractor must fix");
  await db.transaction(async (tx) => {
    const { sp, p } = await ownerSpot(tx, o, spotId);
    if (sp.status !== "report") fail("This spot-check isn't waiting for you");
    const no = await stageNo(tx, sp.stageId);
    await tx.update(schema.spotChecks).set({ status: "fixing", issues: txt, issuesAt: new Date() }).where(eq(schema.spotChecks.id, sp.id));
    await audit(tx, o, "Spot-check issues sent to contractor", `${p.code} stage ${no} · ${txt}`, p.id);
    if (p.contractorId) await notify(tx, p.contractorId, `${p.code} ${p.name}: a SiteProof spot-check on stage ${no} found issues to fix: ${txt}. Fix them, then confirm closure in SiteProof. Work isn't paused.`, ["Push", "WhatsApp", "Email"]);
    await notifyAdmins(tx, "project", `${o.name} sent spot-check issues on ${p.code} stage ${no} to the contractor.`);
  });
}

export async function contractorConfirmFixed(actor: User | null, spotId: string, note: string) {
  const c = requireKind(actor, "contractor");
  if (note.trim().length < 10) fail("Say what you fixed");
  await db.transaction(async (tx) => {
    const sp = await lockSpot(tx, spotId);
    const p = await getProject(tx, sp.projectId);
    if (p.contractorId !== c.id) fail("Spot-check not found");
    if (sp.status !== "fixing") fail("This spot-check isn't waiting for a fix");
    const no = await stageNo(tx, sp.stageId);
    await tx.update(schema.spotChecks).set({ status: "closed", closureNote: note.trim(), closedAt: new Date() }).where(eq(schema.spotChecks.id, sp.id));
    await audit(tx, c, "Spot-check issues fixed", `${p.code} stage ${no} · ${note.trim()}`, p.id);
    await notify(tx, p.ownerId, `${c.name} confirmed the spot-check issues on stage ${no} of ${p.name} are fixed: ${note.trim()}`);
    await notifyAdmins(tx, "project", `${c.name} confirmed the spot-check issues on ${p.code} stage ${no} are fixed.${p.pausedAt && p.pauseSpotId === sp.id ? " Work is paused: resume it once you're satisfied." : ""}`);
  });
}

async function everyone(tx: Tx, p: typeof schema.projects.$inferSelect, text: string) {
  await notify(tx, p.ownerId, text);
  if (p.contractorId) await notify(tx, p.contractorId, text, ["Push", "WhatsApp", "Email"]);
  await notifyAdmins(tx, "any", text);
}

/** The owner asks SiteProof to pause work while spot-check issues are fixed. Everyone is told; an admin applies it. */
export async function requestPause(actor: User | null, spotId: string) {
  const o = requireKind(actor, "owner");
  await db.transaction(async (tx) => {
    const { sp, p } = await ownerSpot(tx, o, spotId);
    if (sp.status !== "fixing") fail("You can ask for a pause while the contractor is fixing spot-check issues");
    if (sp.pauseRequestedAt) fail("You've already asked for a pause");
    if (p.pausedAt) fail("Work is already paused");
    await tx.update(schema.spotChecks).set({ pauseRequestedAt: new Date() }).where(eq(schema.spotChecks.id, sp.id));
    await audit(tx, o, "Pause requested", p.code, p.id);
    await everyone(tx, p, `${p.code} ${p.name}: the owner asked SiteProof to pause work until the spot-check issues are fixed. A SiteProof admin will confirm the pause.`);
  });
}

export async function pauseProject(actor: User | null, spotId: string) {
  const a = requireCap(actor, "project");
  await db.transaction(async (tx) => {
    const sp = await lockSpot(tx, spotId);
    const p = await getProject(tx, sp.projectId);
    if (!sp.pauseRequestedAt) fail("The owner hasn't asked for a pause");
    if (p.pausedAt) fail("Work is already paused");
    if (sp.status !== "fixing") fail("The issues are already closed");
    await tx.update(schema.projects).set({ pausedAt: new Date(), pausedBy: a.id, pauseSpotId: sp.id }).where(eq(schema.projects.id, p.id));
    await audit(tx, a, "Work paused", `${p.code} · at the owner's request, until spot-check issues are fixed`, p.id);
    await everyone(tx, p, `${p.code} ${p.name}: SiteProof has paused work at the owner's request until the spot-check issues are fixed. No new funding or inspection requests until it resumes.`);
  });
}

export async function resumeProject(actor: User | null, projectId: string) {
  const a = requireCap(actor, "project");
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from projects where id = ${projectId} for update`);
    const p = await getProject(tx, projectId);
    if (!p.pausedAt) fail("Work isn't paused");
    await tx.update(schema.projects).set({ pausedAt: null, pausedBy: null, pauseSpotId: null }).where(eq(schema.projects.id, p.id));
    if (p.pauseSpotId) await tx.update(schema.spotChecks).set({ resumedAt: new Date() }).where(eq(schema.spotChecks.id, p.pauseSpotId));
    await audit(tx, a, "Work resumed", p.code, p.id);
    await everyone(tx, p, `${p.code} ${p.name}: SiteProof has resumed work.`);
  });
}

export async function spotsFor(projectId: string) {
  return db.select().from(schema.spotChecks).where(eq(schema.spotChecks.projectId, projectId)).orderBy(desc(schema.spotChecks.createdAt));
}
