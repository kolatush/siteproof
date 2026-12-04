/* Financial reports for Finance admins and Super admins. Amounts are kobo. */
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { PLANS, REPORTING } from "@/lib/config";
import { feeKobo } from "@/lib/format";
import { allEarnings } from "./reports";

export type ColType = "t" | "n" | "p";
export type Row = { c: (string | number)[]; b?: boolean; p?: boolean };
export type Report = { key: ReportKey; title: string; note: string; cols: [string, ColType][]; rows: Row[]; total?: (string | number)[] };

export const REPORTS = [
  ["pl", "Profit and loss"], ["cash", "Cash flow by month"], ["revenue", "Revenue register"], ["byproject", "Profit by project"],
  ["escrow", "Escrow statement (client money)"], ["stagepay", "Stage payments register"], ["payouts", "Inspector payouts"], ["outstanding", "Payments awaiting approval"],
] as const;
export type ReportKey = (typeof REPORTS)[number][0];
export const PERIODS = [["all", "All time"], ["month", "This month"], ["lastmonth", "Last month"], ["quarter", "This quarter"], ["year", "This year"], ["12m", "Last 12 months"]] as const;
export type PeriodKey = (typeof PERIODS)[number][0];
export const isReport = (k: string): k is ReportKey => REPORTS.some(([r]) => r === k);
export const isPeriod = (k: string): k is PeriodKey => PERIODS.some(([p]) => p === k);

export function periodRange(k: PeriodKey, now = new Date()): [Date, Date] {
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = (yy: number, mm: number, dd = 1) => new Date(Date.UTC(yy, mm, dd));
  if (k === "month") return [d(y, m), now];
  if (k === "lastmonth") return [d(y, m - 1), new Date(d(y, m).getTime() - 1)];
  if (k === "quarter") return [d(y, m - (m % 3)), now];
  if (k === "year") return [d(y, 0), now];
  if (k === "12m") return [d(y - 1, m, now.getUTCDate()), now];
  return [new Date(0), now];
}
export const dstr = (t?: Date | null) => (t ? t.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Lagos" }) : "");
export const periodLabel = (k: PeriodKey, now = new Date()) => { const [f, t] = periodRange(k, now); return k === "all" ? `All time to ${dstr(t)}` : `${dstr(f)} to ${dstr(t)}`; };
const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((t, x) => t + f(x), 0);

export async function financeData() {
  const [fees, pays, projects, stages, users, inspections, notes] = await Promise.all([
    db.select().from(schema.fees), db.select().from(schema.payments), db.select().from(schema.projects).orderBy(asc(schema.projects.code)),
    db.select().from(schema.stages), db.select({ id: schema.users.id, name: schema.users.name, company: schema.users.company }).from(schema.users),
    db.select({ id: schema.inspections.id, stageId: schema.inspections.stageId }).from(schema.inspections),
    db.select({ userId: schema.notifications.userId, channels: schema.notifications.channels, createdAt: schema.notifications.createdAt }).from(schema.notifications),
  ]);
  return { fees, pays, projects: projects.filter((p) => p.status !== "rejected"), stages, users, inspections, notes };
}
type Data = Awaited<ReturnType<typeof financeData>>;

/** Narrow the data to one project: its fees, payments, stages, and the alerts sent to its owner and contractor. */
export function forProject(D: Data, pid: string): Data {
  const p = D.projects.find((x) => x.id === pid);
  if (!p) return D;
  return { ...D, projects: [p], fees: D.fees.filter((f) => f.projectId === pid), pays: D.pays.filter((x) => x.projectId === pid), stages: D.stages.filter((s) => s.projectId === pid),
    notes: D.notes.filter((n) => n.userId === p.ownerId || n.userId === p.contractorId) };
}

export async function buildReport(key: ReportKey, pk: PeriodKey, data?: Data, now = new Date()): Promise<Report> {
  const D = data ?? (await financeData());
  const [from, to] = periodRange(pk, now), inP = (t?: Date | null) => !!t && t >= from && t <= to;
  const name = (id?: string | null) => D.users.find((u) => u.id === id)?.name ?? "";
  const P = (id: string) => D.projects.find((p) => p.id === id);
  const planName = (id?: string) => { const p = id ? P(id) : undefined; return p ? (PLANS[p.plan as keyof typeof PLANS]?.name ?? p.plan) : ""; };
  const S = (id?: string | null) => D.stages.find((s) => s.id === id);
  const stageOf = (x: (typeof D.pays)[number]) => S(x.stageId ?? D.inspections.find((i) => i.id === x.inspectionId)?.stageId);
  const where = (x: (typeof D.pays)[number]) => { const p = P(x.projectId), s = stageOf(x); return `${p?.code ?? ""}${s ? ` · stage ${s.idx + 1}` : ""}`; };
  const k = (f: (typeof D.fees)[number], v = f.amount) => feeKobo({ amount: v, currency: f.currency }, REPORTING.ngnPerGbp);
  const fees = D.fees.filter((f) => inP(f.createdAt)), own = fees.filter((f) => f.kind !== "escrow");
  const payDate = (x: (typeof D.pays)[number]) => x.confirmedAt ?? x.verifiedAt ?? x.createdAt;
  const ST: Record<string, string> = { pending: "Waiting for verification", verified: "Waiting for confirmation", confirmed: "Completed", rejected: "Rejected" };

  if (key === "pl") {
    const setup = sum(own.filter((f) => f.kind === "setup"), (f) => k(f)), insp = sum(own.filter((f) => f.kind !== "setup"), (f) => k(f));
    const margin = sum(fees.filter((f) => f.kind === "escrow"), (f) => f.marginAmount ?? 0), rev = setup + insp + margin;
    const pay = sum(D.pays.filter((x) => x.kind === "payout" && x.status !== "rejected" && inP(x.createdAt)), (x) => x.amount), gross = rev - pay;
    const card = sum(own, (f) => k(f, f.cardCost ?? 0));
    const ids = sum(D.projects.filter((p) => inP(p.createdAt)), (p) => (p.contractorId ? 3 : 2) * REPORTING.idCheckKobo);
    const msgs = sum(D.notes.filter((n) => inP(n.createdAt)), (n) => sum(n.channels, (ch) => REPORTING.messageKobo[ch as keyof typeof REPORTING.messageKobo] ?? 0));
    const host = sum(D.projects, (p) => { const a = Math.max(from.getTime(), p.createdAt.getTime()), b = to.getTime(); return b > a ? Math.max(1, Math.ceil((b - a) / (30 * 86_400_000))) * REPORTING.hostingKoboPerProjectMonth : 0; });
    const opex = card + ids + msgs + host, net = gross - opex;
    return { key, title: "Profit and loss", note: "SiteProof's own income and costs. Escrow money held for owners is not SiteProof income; only our escrow margin counts.", cols: [["Line", "t"], ["Amount", "n"]],
      rows: [{ c: ["Setup fees", setup] }, { c: ["Inspection fees", insp] }, { c: ["Escrow margin", margin] }, { c: ["Total revenue", rev], b: true }, { c: ["Inspector pay", -pay] }, { c: ["Gross profit", gross], b: true },
        { c: ["Card processing", -card] }, { c: ["Identity checks", -ids] }, { c: ["Messages", -msgs] }, { c: ["Hosting and storage", -host] }, { c: ["Total operating costs", -opex], b: true },
        { c: ["Net profit", net], b: true }, { c: ["Net margin", rev ? net / rev : 0], p: true }] };
  }
  if (key === "cash") {
    const m: Record<string, [number, number, number]> = {};
    const add = (t: Date | null | undefined, i: 0 | 1 | 2, v: number) => { if (!inP(t)) return; const mk = t!.toISOString().slice(0, 7); (m[mk] ??= [0, 0, 0])[i] += v; };
    own.forEach((f) => add(f.createdAt, 0, k(f))); fees.filter((f) => f.kind === "escrow").forEach((f) => add(f.createdAt, 1, f.marginAmount ?? 0));
    D.pays.filter((x) => x.kind === "payout" && x.status === "confirmed").forEach((x) => add(x.confirmedAt, 2, x.amount));
    const rows = Object.keys(m).sort().map((mk) => { const [a, b, c] = m[mk]; return { c: [new Date(mk + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), a, b, -c, a + b - c] }; });
    return { key, title: "Cash flow by month", note: "Money in and out of SiteProof's own account. Payouts count when they were confirmed as paid.", cols: [["Month", "t"], ["Fees received", "n"], ["Escrow margin", "n"], ["Inspector payouts", "n"], ["Net cash", "n"]], rows,
      total: ["Total", ...[1, 2, 3, 4].map((i) => sum(rows, (r) => r.c[i] as number))] };
  }
  if (key === "revenue") {
    const rows = own.sort((a, b) => +a.createdAt - +b.createdAt).map((f) => { const p = P(f.projectId); return { c: [dstr(f.createdAt), f.ref ?? "", p?.code ?? "", planName(p?.id), name(p?.ownerId), f.label, k(f)] }; });
    return { key, title: "Revenue register", note: "Every fee SiteProof charged in the period, with its card payment reference and the plan the owner subscribed to for that project.", cols: [["Date", "t"], ["Reference", "t"], ["Project ID", "t"], ["Plan", "t"], ["Owner", "t"], ["Description", "t"], ["Amount", "n"]], rows, total: ["Total", "", "", "", "", "", sum(rows, (r) => r.c[6] as number)] };
  }
  if (key === "byproject") {
    const all = await allEarnings(), rs = all.rows.filter((r) => D.projects.some((p) => p.id === r.project.id));
    const t = rs.length === all.rows.length ? all.total : rs.reduce((acc, r) => { for (const [kk, v] of Object.entries(r.e)) (acc as Record<string, number>)[kk] = ((acc as Record<string, number>)[kk] ?? 0) + (v as number); return acc; }, {} as typeof all.total);
    const rows = rs.map(({ project: p, e }) => ({ c: [p.code, p.name, PLANS[p.plan as keyof typeof PLANS]?.name ?? p.plan, e.revenue, -e.inspectorPay, -e.otherCosts, e.kept, e.revenue ? e.kept / e.revenue : 0] }));
    return { key, title: "Profit by project", note: "All time, per project: revenue, what was paid to inspectors, other costs and what SiteProof kept.", cols: [["Project ID", "t"], ["Project", "t"], ["Plan", "t"], ["Revenue", "n"], ["Inspector pay", "n"], ["Other costs", "n"], ["Net", "n"], ["Share", "p"]], rows,
      total: ["Total", "", "", t.revenue ?? 0, -(t.inspectorPay ?? 0), -(t.otherCosts ?? 0), t.kept ?? 0, t.revenue ? (t.kept ?? 0) / t.revenue : 0] };
  }
  if (key === "escrow") {
    const done = (kind: "fund" | "advance" | "release", pid: string) => sum(D.pays.filter((x) => x.kind === kind && x.projectId === pid && x.status === "confirmed" && x.confirmedAt && x.confirmedAt <= to), (x) => x.amount);
    const rows = D.projects.map((p) => { const tot = sum(D.stages.filter((s) => s.projectId === p.id), (s) => s.amount), f = done("fund", p.id), r = done("release", p.id) + done("advance", p.id); return { c: [p.code, p.name, planName(p.id), tot, f, r, f - r, Math.max(0, tot - f)] }; });
    return { key, title: "Escrow statement (client money)", note: `Held by the licensed escrow partner, not SiteProof, as at ${dstr(to)}.`, cols: [["Project ID", "t"], ["Project", "t"], ["Plan", "t"], ["Contract value", "n"], ["Funded", "n"], ["Released", "n"], ["Held by partner", "n"], ["Not yet funded", "n"]], rows,
      total: ["Total", "", "", ...[3, 4, 5, 6, 7].map((i) => sum(rows, (r) => r.c[i] as number))] };
  }
  if (key === "stagepay") {
    const rows = D.pays.filter((x) => x.kind !== "payout" && inP(payDate(x))).sort((a, b) => +payDate(a) - +payDate(b))
      .map((x) => ({ c: [dstr(payDate(x)), where(x), planName(x.projectId), x.kind === "fund" ? "Escrow funding" : x.kind === "advance" ? "Advance to contractor" : "Release to contractor", x.externalRef ?? "", x.amount, name(x.verifiedBy), name(x.confirmedBy), ST[x.status]] }));
    return { key, title: "Stage payments register", note: "Escrow fundings and releases, with the project's plan and who verified and confirmed each one.", cols: [["Date", "t"], ["Project and stage", "t"], ["Plan", "t"], ["Type", "t"], ["Reference", "t"], ["Amount", "n"], ["Verified by", "t"], ["Confirmed by", "t"], ["Status", "t"]], rows,
      total: ["Total", "", "", "", "", sum(rows, (r) => r.c[5] as number), "", "", ""] };
  }
  if (key === "payouts") {
    const rows = D.pays.filter((x) => x.kind === "payout" && inP(x.createdAt)).sort((a, b) => +a.createdAt - +b.createdAt)
      .map((x) => ({ c: [dstr(x.createdAt), name(x.payeeId), where(x), x.amount, x.status === "confirmed" ? "Paid" : x.status === "rejected" ? "Rejected" : "Due", name(x.verifiedBy), name(x.confirmedBy)] }));
    return { key, title: "Inspector payouts", note: "Inspection fees owed or paid to inspectors.", cols: [["Date", "t"], ["Inspector", "t"], ["Project and stage", "t"], ["Amount", "n"], ["Status", "t"], ["Verified by", "t"], ["Confirmed by", "t"]], rows,
      total: ["Total", "", "", sum(rows, (r) => r.c[3] as number), "", "", ""] };
  }
  const K: Record<string, string> = { fund: "Escrow funding", advance: "Advance to contractor", release: "Release to contractor", payout: "Inspector payout" };
  const rows = D.pays.filter((x) => x.status === "pending" || x.status === "verified").sort((a, b) => +a.createdAt - +b.createdAt)
    .map((x) => ({ c: [K[x.kind], where(x), x.kind === "payout" ? name(x.payeeId) : "", x.amount, x.status === "verified" ? "Confirmation" : "Verification", name(x.verifiedBy), dstr(x.createdAt)] }));
  return { key: "outstanding", title: "Payments awaiting approval", note: `As at ${dstr(now)}. Escrow funding needs one check by a Finance or Super admin. Every payment out needs a Project admin to verify it and a different admin to confirm it.`, cols: [["Type", "t"], ["For", "t"], ["Payee", "t"], ["Amount", "n"], ["Waiting for", "t"], ["Verified by", "t"], ["Since", "t"]], rows,
    total: ["Total", "", "", sum(rows, (r) => r.c[3] as number), "", "", ""] };
}

export async function buildReports(keys: ReportKey[], pk: PeriodKey, pid?: string | null) {
  const all = await financeData();
  const p = pid ? all.projects.find((x) => x.id === pid) : undefined;
  const d = p ? forProject(all, p.id) : all;
  const reps = await Promise.all(keys.map((k) => buildReport(k, pk, d)));
  return p ? reps.map((r) => ({ ...r, title: `${r.title} · ${p.code}`, note: `${r.note} Filtered to ${p.code} (${p.name}).` })) : reps;
}
export const reportProjects = async () => (await financeData()).projects.map((p) => ({ id: p.id, code: p.code, name: p.name }));
