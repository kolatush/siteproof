import "server-only";
import { isPlanSetupFee, planOf } from "@/lib/config";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { can } from "@/lib/rbac";
import { allProjects } from "@/lib/queries";
import { ngn } from "@/lib/format";
import type { User } from "@/domain/common";
import { CHANNELS, PRIORITIES, isOpen, late, ticketNo } from "@/domain/support";

export type QItem = { k: string; title: string; sub: string; href: string; need: [string, string] };

/** Everything the admin dashboard, menu badges and work queue need, computed once per request. */
export async function adminData(a: User) {
  const role = a.adminRole!;
  const [ps, ss, pays, ins, users, feeRows, disputes, audit] = await Promise.all([
    allProjects(), db.select().from(schema.stages), db.select().from(schema.payments), db.select().from(schema.inspections),
    db.select().from(schema.users), db.select().from(schema.fees), db.select().from(schema.disputes),
    db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.at)).limit(200),
  ]);
  const owners = users.filter((u) => u.kind === "owner"), inspectors = users.filter((u) => u.kind === "inspector"), admins = users.filter((u) => u.kind === "admin");
  const P = (id: string) => ps.find((p) => p.id === id);
  const S = (id?: string | null) => ss.find((s) => s.id === id);
  const U = (id?: string | null) => users.find((u) => u.id === id);
  const KIND: Record<string, string> = { fund: "escrow funding", advance: "stage advance", release: "stage release", payout: "inspector payout" };
  const q: QItem[] = [];
  const feeOf = (id: string) => feeRows.find((f) => f.projectId === id && isPlanSetupFee(f));
  if (can(role, "confirm")) ps.filter((p) => p.status === "submitted" && !p.setupFeeConfirmedAt).forEach((p) => { const f = feeOf(p.id); q.push({ k: "f" + p.id, title: "Confirm setup fee: " + p.name, sub: `${p.code} · ${planOf(p.plan).name} plan · ${U(p.ownerId)?.name ?? ""} · ${f ? ngn(f.amount) : ""} paid by card${f?.ref ? " · ref " + f.ref : ""}. ${p.paymentModel === "advance" ? "Agreed advance per stage: confirming invites the contractor to propose stages." : "The project can be accepted only after you confirm."}`, href: "/admin/payments#setup", need: ["Confirm setup fee", `${p.code} · ${p.name}`] }); });
  if (can(role, "accept")) ps.filter((p) => p.status === "submitted" && p.setupFeeConfirmedAt && p.paymentModel !== "advance").forEach((p) => q.push({ k: "a" + p.id, title: "Accept new project: " + p.name, sub: `${p.code} · ${U(p.ownerId)?.name ?? ""} · setup fee confirmed`, href: `/admin/projects/${p.id}`, need: ["Accept new project", `${p.code} · ${p.name}`] }));
  if (can(role, "kyc")) owners.filter((o) => o.status === "pending").forEach((o) => q.push({ k: "o" + o.id, title: "Approve owner: " + o.name, sub: "NIN and BVN verified", href: "/admin/owners", need: ["Approve owner", o.name] }));
  if (can(role, "onboard")) inspectors.filter((i) => i.status === "pending").forEach((i) => q.push({ k: "i" + i.id, title: "Verify and activate inspector: " + i.name, sub: "Profile submitted", href: "/admin/inspectors/onboard", need: ["Verify inspector", i.name] }));
  if (can(role, "project")) {
    const st = (s: (typeof ss)[number], t: string, n: string) => q.push({ k: t + s.id, title: n, sub: `${P(s.projectId)?.code} ${P(s.projectId)?.name} · stage ${s.idx + 1}: ${s.name} · ${ngn(s.amount)}`, href: `/admin/projects/${s.projectId}#s${s.idx + 1}`, need: [n, `${P(s.projectId)?.code} · stage ${s.idx + 1}`] });
    ss.filter((s) => s.status === "requested").forEach((s) => st(s, "r", "Assign an inspector"));
    ss.filter((s) => s.status === "review").forEach((s) => st(s, "p", "Review and publish the report"));
    ss.filter((s) => s.status === "disputed").forEach((s) => st(s, "d", "Assign a different inspector to re-check"));
    ss.filter((s) => s.status === "decision").forEach((s) => st(s, "x", "Decide the dispute"));
    ss.filter((s) => s.status === "hold").forEach((s) => st(s, "h", "Stage on hold: lift it when ready"));
    const spots = await db.select().from(schema.spotChecks);
    const sp = (x: (typeof spots)[number], n: string) => { const s = S(x.stageId), p = P(x.projectId); q.push({ k: "s" + n + x.id, title: n, sub: `${p?.code} ${p?.name} · stage ${(s?.idx ?? 0) + 1} · "${x.description}"`, href: `/admin/projects/${x.projectId}#spots`, need: [n, `${p?.code} · stage ${(s?.idx ?? 0) + 1}`] }); };
    spots.filter((x) => x.status === "paid").forEach((x) => sp(x, "Assign the owner's spot-check (don't tell the contractor)"));
    spots.filter((x) => x.status === "review").forEach((x) => sp(x, "Review and publish the spot-check report"));
    spots.filter((x) => x.status === "fixing" && x.pauseRequestedAt && P(x.projectId)?.pauseSpotId !== x.id).forEach((x) => sp(x, "Owner asked to pause work"));
    spots.filter((x) => x.status === "closed" && P(x.projectId)?.pauseSpotId === x.id).forEach((x) => sp(x, "Issues fixed: resume paused work"));
  }
  const tickets = can(role, "support") ? await db.select().from(schema.tickets) : [];
  tickets.filter((t) => isOpen(t) && (!t.assigneeId || (t.assigneeId === a.id && (late(t).respond || late(t).resolve)))).forEach((t) => {
    const l = late(t), title = t.assigneeId ? "Your support ticket is past its target" : "New support ticket: assign it";
    q.push({ k: "t" + t.id, title, sub: `${ticketNo(t)} · ${t.subject} · ${t.requesterName} · ${CHANNELS[t.channel]} · ${PRIORITIES[t.priority][0]}${l.respond ? " · first reply overdue" : l.resolve ? " · resolution overdue" : ""}`, href: `/admin/support?t=${t.id}`, need: [t.assigneeId ? "Support ticket past its target" : "Assign support ticket", ticketNo(t)] });
  });
  // Funding (money in) is verified in one step by Finance or Super. Money out needs a Project admin, then a different confirming admin.
  const open = pays.filter((p) => p.status === "pending" || p.status === "verified");
  const funds = open.filter((p) => p.kind === "fund");
  const toVerify = open.filter((p) => p.kind !== "fund" && p.status === "pending"), toConfirm = open.filter((p) => p.kind !== "fund" && p.status === "verified");
  const payFor = (p: (typeof pays)[number]) => p.kind === "payout" ? `${U(p.payeeId)?.name ?? ""} · ${ngn(p.amount)}` : `${P(p.projectId)?.code} · stage ${(S(p.stageId)?.idx ?? 0) + 1}`;
  if (can(role, "confirm")) funds.forEach((p) => q.push({ k: "c" + p.id, title: "Verify the escrow partner holds the funds (starts the stage)", sub: `${P(p.projectId)?.code} · ${ngn(p.amount)}${p.externalRef ? " · ref " + p.externalRef : ""}`, href: "/admin/payments?f=open#" + p.id, need: ["Verify escrow funding", payFor(p)] }));
  if (can(role, "verify")) toVerify.forEach((p) => q.push({ k: "v" + p.id, title: `Verify ${KIND[p.kind]} before Finance confirms`, sub: `${P(p.projectId)?.code} · ${ngn(p.amount)}`, href: "/admin/payments?f=pending", need: [`Verify ${KIND[p.kind]}`, payFor(p)] }));
  if (can(role, "confirm")) toConfirm.filter((p) => p.verifiedBy !== a.id).forEach((p) => q.push({ k: "c" + p.id, title: p.kind === "advance" ? "Send the advance instruction to the escrow partner" : p.kind === "release" ? "Send the release instruction to the escrow partner" : "Confirm the inspector payout", sub: `${P(p.projectId)?.code} · ${ngn(p.amount)}`, href: "/admin/payments?f=verified", need: [`Confirm ${KIND[p.kind]}`, payFor(p)] }));
  const payPending = open.filter((p) => (p.kind === "fund" ? can(role, "confirm") : p.status === "verified" ? can(role, "confirm") && p.verifiedBy !== a.id : can(role, "verify"))).length;
  return { role, tickets, ps, ss, pays, ins, users, owners, inspectors, admins, feeRows, disputes, audit, queue: q, funds, toVerify, toConfirm, payPending, P, S, U };
}
export type AdminData = Awaited<ReturnType<typeof adminData>>;

/** Menu counts for the admin sidebar, as in the prototype. */
export async function adminCounts(a: User) {
  const d = await adminData(a);
  return {
    queue: d.queue.length, projects: d.ps.length, inspections: d.ins.filter((x) => x.status === "assigned").length,
    owners: can(d.role, "kyc") ? d.owners.filter((o) => o.status === "pending").length : 0,
    payments: d.payPending + (can(d.role, "confirm") ? d.ps.filter((p) => p.status === "submitted" && !p.setupFeeConfirmedAt).length : 0), inspectors: can(d.role, "onboard") ? d.inspectors.filter((i) => i.status === "pending").length : 0,
    support: d.tickets.filter((t) => isOpen(t) && !t.assigneeId).length,
    allInspectors: d.inspectors.length, onboarding: d.inspectors.filter((i) => i.status !== "active").length,
  };
}
