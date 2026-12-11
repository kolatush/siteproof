import { randomBytes, randomInt } from "node:crypto";
import { and, asc, eq, like, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { sha } from "@/lib/auth";
import { INVITE_CODE_TRIES, PLANS, REPORTING, capText, extraMilestoneKobo, isPlanSetupFee, extraNeeded, milestoneCap, type PlanKey } from "@/lib/config";
import { fail } from "@/lib/errors";
import { services } from "@/lib/services";
import { N } from "@/lib/notices/catalog";
import { appUrl, sendNotice, whatsappTo } from "@/lib/notices/send";
import { addDays, fd, isoDate } from "@/lib/format";
import { audit, notify, notifyAdmins, type Project, type User } from "./common";
import { getProject, requireCap, requireKind } from "./guards";
import { issueAgreement } from "./agreements";
import { geoDefault, planNow } from "./settings";

const stageIn = z.object({
  name: z.string().trim().min(2, "Name every stage"),
  completeMeans: z.string().trim().min(5, "Say what 'complete' means for every stage"),
  amountNaira: z.number().int().positive("Every stage needs an amount"),
});
const projectIn = z.object({
  name: z.string().trim().min(3, "Give the project a name"),
  address: z.string().trim().min(8, "Enter the site address"),
  lat: z.number().optional(), lng: z.number().optional(),
  plan: z.enum(Object.keys(PLANS).filter((k) => !PLANS[k as PlanKey].hidden) as [PlanKey, ...PlanKey[]]),
  escrow: z.boolean(),
  // "advance": the contractor proposes the stages after joining, so the owner sends none.
  paymentModel: z.enum(["escrow", "advance"]).default("escrow"),
  stages: z.array(stageIn).max(60, "A project can have at most 60 stages").default([]),
  extraMilestones: z.number().int().min(0).max(50).default(0),
  contractorName: z.string().trim().min(2, "Enter the contractor's name"),
  contractorPhone: z.string().trim().min(6, "Enter the contractor's phone"),
  contractorEmail: z.string().trim().toLowerCase().email("Enter the contractor's email"),
  cardToken: z.string().min(1, "Add a card for the setup fee"),
  agree: z.literal(true, { message: "Sign the milestone agreement to submit" }),
});

const ngnK = (k: number) => `₦${Math.round(k / 100).toLocaleString("en-GB")}`;
async function nextCode(city = "LAG") {
  const year = new Date().getFullYear(), prefix = `SP-${city}-${year}-`;
  const r = await db.select({ code: schema.projects.code }).from(schema.projects).where(like(schema.projects.code, prefix + "%"));
  const n = r.reduce((m, x) => Math.max(m, Number(x.code.slice(prefix.length)) || 0), 0) + 1;
  return prefix + String(n).padStart(4, "0");
}

export const OWNER_WAITING = "SiteProof is checking your account. You can submit a project as soon as it's approved, usually within one working day. We'll tell you by email and WhatsApp.";

/** Owner submits a project with its build plan. Charges the setup fee plus, on pay on approval, one prepaid inspection per stage
    (stages × per-inspection fee). The prices and geo-tag radius in force today are frozen on the project. */
export async function createProject(actor: User | null, input: z.input<typeof projectIn>) {
  const o = requireKind(actor, "owner");
  if (o.status !== "active") fail(OWNER_WAITING);
  const d = projectIn.parse(input);
  const plan = await planNow(d.plan);
  const geo = await geoDefault();
  const adv = d.paymentModel === "advance";
  if (adv) d.stages = [];
  else if (!d.stages.length) fail("Add at least one stage");
  // Milestone limits: Starter covers 5, Standard 10, Engineer-grade is unlimited. More stages need extra milestones, paid now.
  const extra = plan.maxMilestones == null ? 0 : Math.max(d.extraMilestones, extraNeeded(plan, d.stages.length));
  if (d.stages.length > milestoneCap(plan, extra)) fail(`Your ${plan.name} plan covers ${capText(plan, extra)}. You have ${d.stages.length}.`);
  const xPrice = extraMilestoneKobo(plan), xTotal = extra * xPrice;
  // Inspection fees are prepaid: one inspection per stage. On the advance plan they're paid when the owner agrees the stages.
  const nInsp = adv ? 0 : d.stages.length, inspTotal = nInsp * plan.perInspectionKobo;
  const charge = await services.card.charge({ amountKobo: plan.setupKobo + xTotal + inspTotal, description: `${plan.name} plan setup fee${extra ? ` and ${extra} extra milestone${extra === 1 ? "" : "s"}` : ""}${nInsp ? ` and ${nInsp} prepaid inspection${nInsp === 1 ? "" : "s"}` : ""}`, cardToken: d.cardToken });
  if (!charge.ok) fail("Payment failed: " + charge.reason);
  return db.transaction(async (tx) => {
    const code = await nextCode();
    const [p] = await tx.insert(schema.projects).values({
      code, name: d.name, address: d.address, lat: d.lat, lng: d.lng, ownerId: o.id, plan: d.plan, extraMilestones: extra, setupKobo: plan.setupKobo, perInspectionKobo: plan.perInspectionKobo, geoRadiusM: geo, escrow: d.escrow, paymentModel: d.paymentModel, status: "submitted",
      contractorInviteName: d.contractorName, contractorInvitePhone: d.contractorPhone, contractorInviteEmail: d.contractorEmail,
      ownerSignedAt: new Date(),
    }).returning();
    if (d.stages.length) await tx.insert(schema.stages).values(d.stages.map((s, i) => ({
      projectId: p.id, idx: i, name: s.name, completeMeans: s.completeMeans, amount: s.amountNaira * 100,
    })));
    await tx.insert(schema.fees).values({
      projectId: p.id, kind: "setup", label: `${plan.name} plan setup fee`, amount: plan.setupKobo, currency: "NGN", ref: charge.ref,
      cardCost: Math.round(plan.setupKobo * REPORTING.cardPct / 100 + REPORTING.cardFixedKobo),
    });
    if (extra) await tx.insert(schema.fees).values({
      projectId: p.id, kind: "setup", label: `Extra project milestones, ${extra} × ₦${(xPrice / 100).toLocaleString("en-GB")} (${plan.name} plan add-on)`, amount: xTotal, currency: "NGN", ref: charge.ref,
      cardCost: Math.round(xTotal * REPORTING.cardPct / 100),
    });
    if (nInsp) await tx.insert(schema.fees).values({
      projectId: p.id, kind: "inspection", label: `Inspection fees prepaid, ${nInsp} stage${nInsp === 1 ? "" : "s"} × ${ngnK(plan.perInspectionKobo)}`, amount: inspTotal, currency: "NGN", ref: charge.ref,
      cardCost: Math.round(inspTotal * REPORTING.cardPct / 100),
    });
    if (adv) {
      await audit(tx, o, "Project submitted", `${code} · ${d.name} · ${plan.name} plan · agreed advance per stage${extra ? ` · ${extra} extra milestones` : ""}`, p.id);
      await notify(tx, o.id, N.projectSubmitted({ p, contractor: d.contractorName, advance: true }));
      await notifyAdmins(tx, "finance", N.adminSetupFee({ p, plan: plan.name, advance: true }));
    } else {
      await audit(tx, o, "Project submitted", `${code} · ${d.name} · ${plan.name} plan · ${d.stages.length} stages${extra ? ` · ${extra} extra milestones` : ""}`, p.id);
      await notify(tx, o.id, N.projectSubmitted({ p, contractor: d.contractorName, advance: false }));
      await notifyAdmins(tx, "super", N.adminProjectToAccept({ p }));
      await notifyAdmins(tx, "finance", N.adminSetupFee({ p, plan: plan.name, advance: false }));
    }
    return p;
  });
}

/** Only the Super admin accepts a pay-on-approval project. The contractor is invited only now. */
export async function acceptProject(actor: User | null, projectId: string) {
  const a = requireCap(actor, "accept");
  return acceptAndInvite(a, projectId, "Project accepted, contractor invited");
}

/** A fresh contractor invite: a 6-digit code to type, and a long random token for the Join link so the contractor
 *  normally never types the code. Only their hashes are stored. */
function newContractorInvite() {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0"), token = randomBytes(32).toString("base64url");
  return { code, token, set: { contractorInviteHash: sha(code), contractorInviteTokenHash: sha(token), contractorInviteTries: 0, contractorInviteExpiresAt: new Date(Date.now() + 14 * 86_400_000) } };
}
async function sendContractorInvite(p: Project, c: { name: string; email: string; phone: string | null }, code: string, token: string) {
  const invite = N.contractorInvite({ p, code, link: `${appUrl()}/join/${p.id}?t=${token}`, advance: p.paymentModel === "advance", days: 14 });
  const wa = whatsappTo(c.phone ?? p.contractorInvitePhone);
  if (wa) await sendNotice("WhatsApp", wa, invite);
  await sendNotice("Email", c.email, { ...invite, greet: c.name.split(" ")[0] });
}

/** Marks the project accepted and sends the contractor a 6-digit invite code by WhatsApp and email. */
async function acceptAndInvite(a: User, projectId: string, action: string) {
  const inv = newContractorInvite(), code = inv.code;
  const res = await db.transaction(async (tx) => {
    const p = await getProject(tx, projectId);
    if (p.status !== "submitted") fail("This project has already been reviewed");
    if (!p.setupFeeConfirmedAt) fail("Waiting for Finance to confirm the setup fee payment. You can accept once it is confirmed.");
    const email = p.contractorInviteEmail!;
    let [c] = await tx.select().from(schema.users).where(and(eq(schema.users.kind, "contractor"), sql`lower(${schema.users.email}) = ${email}`));
    if (!c) [c] = await tx.insert(schema.users).values({
      kind: "contractor", name: p.contractorInviteName!, email, phone: p.contractorInvitePhone, status: "invited",
    }).returning();
    const [np] = await tx.update(schema.projects).set({
      status: "accepted", acceptedBy: a.id, acceptedAt: new Date(), contractorId: c.id, ...inv.set,
    }).where(eq(schema.projects.id, p.id)).returning();
    await audit(tx, a, action, p.code, p.id);
    await notify(tx, p.ownerId, N.projectAccepted({ p, contractor: c.name, advance: p.paymentModel === "advance" }));
    return { p: np, c };
  });
  await sendContractorInvite(res.p, res.c, code, inv.token);
  return { project: res.p, code, token: inv.token };
}

/** Super admin sends the contractor a new invite code and link (after the old code was cancelled by wrong tries, or expired). */
export async function resendContractorInvite(actor: User | null, projectId: string) {
  const a = requireCap(actor, "accept");
  const inv = newContractorInvite();
  const res = await db.transaction(async (tx) => {
    const p = await getProject(tx, projectId);
    if (p.status !== "accepted" || !p.contractorId) fail("This project isn't waiting for its contractor to join");
    const [c] = await tx.select().from(schema.users).where(eq(schema.users.id, p.contractorId!));
    const [np] = await tx.update(schema.projects).set(inv.set).where(eq(schema.projects.id, p.id)).returning();
    await audit(tx, a, "New contractor invite code sent", p.code, p.id);
    return { p: np, c };
  });
  await sendContractorInvite(res.p, res.c, inv.code, inv.token);
  return { name: res.c.name, code: inv.code, token: inv.token };
}

/** Finance (or Super) admin confirms the plan setup fee has arrived. Only then can the project be accepted.
    Advance-plan projects need no Super admin review: confirming the fee invites the contractor straight away. */
export async function confirmSetupFee(actor: User | null, projectId: string) {
  const a = requireCap(actor, "confirm");
  const p = await db.transaction(async (tx) => {
    const [p] = await tx.update(schema.projects).set({ setupFeeConfirmedBy: a.id, setupFeeConfirmedAt: new Date() })
      .where(and(eq(schema.projects.id, projectId), eq(schema.projects.status, "submitted"), sql`${schema.projects.setupFeeConfirmedAt} is null`)).returning();
    if (!p) fail("This setup fee is already confirmed, or the project was already reviewed");
    const fee = (await tx.select().from(schema.fees).where(and(eq(schema.fees.projectId, p.id), eq(schema.fees.kind, "setup")))).find(isPlanSetupFee);
    await audit(tx, a, "Setup fee confirmed", `${p.code}${fee ? ` · ref ${fee.ref ?? "–"}` : ""}`, p.id);
    if (p.paymentModel !== "advance") await notifyAdmins(tx, "super", N.adminFeeConfirmed({ p }));
    return p;
  });
  if (p.paymentModel === "advance") return (await acceptAndInvite(a, p.id, "Contractor invited to propose stages")).project;
  return p;
}

export async function projectModel(id: string) {
  const [p] = await db.select({ m: schema.projects.paymentModel }).from(schema.projects).where(eq(schema.projects.id, id));
  return p?.m ?? "escrow";
}

/** Contractor sign-in page: open an invite with the Project ID and the 6-digit code from the WhatsApp message. */
export async function findInvite(projectCode: string, code: string) {
  const [p] = await db.select().from(schema.projects).where(sql`upper(${schema.projects.code}) = ${projectCode.trim().toUpperCase()}`);
  if (!p || !(await tryContractorCode(p, code))) fail("That Project ID and code don't match an open invite");
  return p!.id;
}

/** Is this the right, unexpired invite code for an accepted project? The join page shows the project's details only then. */
type InviteP = { status: string; contractorInviteHash: string | null; contractorInviteTokenHash?: string | null; contractorInviteExpiresAt: Date | null };
const inviteOpen = (p: InviteP) => p.status === "accepted" && !!p.contractorInviteExpiresAt && p.contractorInviteExpiresAt.getTime() >= Date.now();
export function inviteCodeOk(p: InviteP, code: string) {
  return inviteOpen(p) && !!code && !!p.contractorInviteHash && p.contractorInviteHash === sha(code.trim());
}
/** The long token from the emailed Join link. It keeps working after the typed code is cancelled by wrong tries. */
export function inviteTokenOk(p: InviteP, token: string) {
  return inviteOpen(p) && !!token && token.length >= 32 && !!p.contractorInviteTokenHash && p.contractorInviteTokenHash === sha(token.trim());
}

/** Check a typed contractor invite code and count a wrong one. The third wrong code cancels the code and alerts the Super admin. */
export async function tryContractorCode(p: Project, code: string): Promise<boolean> {
  if (inviteCodeOk(p, code)) return true;
  if (!inviteOpen(p) || !p.contractorInviteHash) return false;
  const [np] = await db.update(schema.projects).set({ contractorInviteTries: sql`${schema.projects.contractorInviteTries} + 1` })
    .where(and(eq(schema.projects.id, p.id), sql`${schema.projects.contractorInviteHash} is not null`)).returning();
  if (np && np.contractorInviteTries >= INVITE_CODE_TRIES) {
    await db.update(schema.projects).set({ contractorInviteHash: null }).where(eq(schema.projects.id, p.id));
    await audit(db, null, "Contractor invite code cancelled", `${p.code} · ${np.contractorInviteTries} wrong codes`, p.id);
    await notifyAdmins(db, "super", N.adminInviteCancelled({ who: p.contractorInviteName ?? "the contractor", what: `project ${p.code}`, tries: np.contractorInviteTries, href: `/admin/projects/${p.id}` }));
  }
  return false;
}

export const INVITE_BAD = "That invite code is wrong or has expired. Check the WhatsApp or email message from SiteProof.";
export async function checkInviteCode(projectId: string, code: string) {
  const [p] = /^[0-9a-f-]{36}$/i.test(projectId) ? await db.select().from(schema.projects).where(eq(schema.projects.id, projectId)) : [];
  if (!p || !(await tryContractorCode(p, code))) fail(INVITE_BAD);
}

export async function rejectProject(actor: User | null, projectId: string, reason: string) {
  const a = requireCap(actor, "accept");
  if (reason.trim().length < 5) fail("Say why the project can't be accepted");
  await db.transaction(async (tx) => {
    const p = await getProject(tx, projectId);
    if (p.status !== "submitted") fail("This project has already been reviewed");
    await tx.update(schema.projects).set({ status: "rejected" }).where(eq(schema.projects.id, p.id));
    await audit(tx, a, "Project not accepted", `${p.code} · ${reason}`, p.id);
    await notify(tx, p.ownerId, N.projectDeclined({ p, reason: reason.trim() }));
  });
}

/* ---------- Project and stage dates ---------- */
export type ScheduleInput = { start: string; end: string; stages: Record<string, { start: string; end: string }> };

export async function scheduleProblem(projectId: string, sc: ScheduleInput): Promise<string | null> {
  const ms = await db.select().from(schema.stages).where(eq(schema.stages.projectId, projectId)).orderBy(asc(schema.stages.idx));
  const ok = (x?: string) => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x);
  if (!ok(sc.start) || !ok(sc.end)) return "Set the overall start and end dates";
  if (sc.end < sc.start) return "The project end date must be after its start date";
  let prev: { start: string } | null = null;
  for (const m of ms) {
    const d = sc.stages[m.id], n = m.idx + 1;
    if (!d || !ok(d.start) || !ok(d.end)) return `Set start and end dates for stage ${n}`;
    if (d.end < d.start) return `Stage ${n} ends before it starts`;
    if (d.start < sc.start || d.end > sc.end) return `Stage ${n} must sit inside the overall project dates`;
    if (prev && d.start < prev.start) return `Stage ${n} can't start before stage ${n - 1}`;
    prev = d;
  }
  return null;
}

/** The contractor sets the dates and sends them to the owner. Only after joining, and not while under review or once approved. */
export async function submitSchedule(actor: User | null, projectId: string, sc: ScheduleInput) {
  const c = requireKind(actor, "contractor");
  const p = await getProject(db, projectId);
  if (p.contractorId !== c.id || p.status !== "active") fail("You can set dates once you've joined this project");
  if (p.paymentModel === "advance") fail("On this project, dates are agreed with the stages you propose");
  if (p.scheduleStatus === "submitted") fail("These dates are with the owner for approval");
  if (p.scheduleStatus === "approved") fail("The dates are approved. Contact SiteProof to change them.");
  const prob = await scheduleProblem(p.id, sc);
  if (prob) fail(prob);
  await db.transaction(async (tx) => {
    for (const [id, d] of Object.entries(sc.stages))
      await tx.update(schema.stages).set({ plannedStart: d.start, plannedEnd: d.end }).where(and(eq(schema.stages.id, id), eq(schema.stages.projectId, p.id)));
    await tx.update(schema.projects).set({ startDate: sc.start, endDate: sc.end, scheduleStatus: "submitted", scheduleSubmittedAt: new Date(), scheduleNote: null })
      .where(eq(schema.projects.id, p.id));
    await audit(tx, c, "Project dates submitted", `${p.code} · ${fd(sc.start)} – ${fd(sc.end)}`, p.id);
    await notify(tx, p.ownerId, N.datesProposed({ p, contractor: c.name, start: fd(sc.start), end: fd(sc.end) }));
  });
}

export async function approveSchedule(actor: User | null, projectId: string) {
  const o = requireKind(actor, "owner");
  const p = await getProject(db, projectId);
  if (p.ownerId !== o.id) fail("Project not found");
  if (p.paymentModel === "advance") fail("Review the contractor's proposed stages instead");
  if (p.scheduleStatus !== "submitted") fail("There are no dates waiting for your approval");
  await db.transaction(async (tx) => {
    await tx.update(schema.projects).set({ scheduleStatus: "approved", scheduleApprovedAt: new Date() }).where(eq(schema.projects.id, p.id));
    await audit(tx, o, "Project dates approved", `${p.code} · ${fd(p.startDate)} – ${fd(p.endDate)}`, p.id);
    if (p.contractorId) await notify(tx, p.contractorId, N.datesApproved({ p, owner: o.name, due: fd(p.endDate) }), ["WhatsApp"]);
  });
  // The agreed dates are part of the agreement: issue a new version with them.
  await issueAgreement(p.id);
}

export async function requestScheduleChanges(actor: User | null, projectId: string, note: string) {
  const o = requireKind(actor, "owner");
  if (note.trim().length < 3) fail("Say what needs to change");
  const p = await getProject(db, projectId);
  if (p.ownerId !== o.id) fail("Project not found");
  if (p.paymentModel === "advance") fail("Review the contractor's proposed stages instead");
  if (p.scheduleStatus !== "submitted") fail("There are no dates waiting for your approval");
  await db.transaction(async (tx) => {
    await tx.update(schema.projects).set({ scheduleStatus: "changes", scheduleNote: note.trim() }).where(eq(schema.projects.id, p.id));
    await audit(tx, o, "Changes asked to project dates", `${p.code} · ${note.trim()}`, p.id);
    if (p.contractorId) await notify(tx, p.contractorId, N.datesChanges({ p, owner: o.name, note: note.trim() }));
  });
}

/** Suggested dates: starts a week from today, back to back, using template durations or 21 days. */
export async function suggestSchedule(projectId: string, durations?: number[]): Promise<ScheduleInput> {
  const ms = await db.select().from(schema.stages).where(eq(schema.stages.projectId, projectId)).orderBy(asc(schema.stages.idx));
  const start = addDays(isoDate(new Date()), 7);
  let cur = start;
  const stages: ScheduleInput["stages"] = {};
  ms.forEach((m, i) => {
    const e = addDays(cur, (durations?.[i] ?? 21) - 1);
    stages[m.id] = { start: cur, end: e };
    cur = addDays(e, 1);
  });
  return { start, end: addDays(cur, -1), stages };
}
