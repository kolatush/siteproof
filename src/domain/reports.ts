import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { DUE_SOON_DAYS, REPORTING } from "@/lib/config";
import { fd, isoDate, daysBetween } from "@/lib/format";
import { N } from "@/lib/notices/catalog";
import { audit, notify, type Project, type Stage } from "./common";

/* ---------- Due dates ---------- */
export type DueFlag = { level: "soon" | "over"; text: string } | null;

export function dueFlag(end: string | null | undefined, done: boolean, today = isoDate(new Date())): DueFlag {
  if (!end || done) return null;
  const d = daysBetween(today, end);
  if (d < 0) return { level: "over", text: `Overdue by ${-d} day${d === -1 ? "" : "s"}` };
  if (d <= DUE_SOON_DAYS) return { level: "soon", text: d === 0 ? "Due today" : `Due in ${d} day${d === 1 ? "" : "s"}` };
  return null;
}

export type DueItem = { project: Project; stage: Stage | null; end: string; flag: NonNullable<DueFlag> };

export async function dueList(projectIds: string[]): Promise<DueItem[]> {
  if (!projectIds.length) return [];
  const ps = await db.select().from(schema.projects).where(and(inArray(schema.projects.id, projectIds), eq(schema.projects.scheduleStatus, "approved")));
  const out: DueItem[] = [];
  for (const p of ps) {
    const ss = await db.select().from(schema.stages).where(eq(schema.stages.projectId, p.id)).orderBy(asc(schema.stages.idx));
    const pf = dueFlag(p.endDate, ss.every((s) => s.status === "paid"));
    if (pf && p.endDate) out.push({ project: p, stage: null, end: p.endDate, flag: pf });
    for (const s of ss) {
      const f = dueFlag(s.plannedEnd, s.status === "paid");
      if (f && s.plannedEnd) out.push({ project: p, stage: s, end: s.plannedEnd, flag: f });
    }
  }
  return out.sort((a, b) => a.end.localeCompare(b.end));
}

/** Run daily (and on demand): alert contractors (and owners) once when a stage enters the 10-day window and again when overdue. */
export async function dueScan() {
  const ps = await db.select().from(schema.projects).where(eq(schema.projects.scheduleStatus, "approved"));
  let sent = 0;
  for (const p of ps) {
    const ss = await db.select().from(schema.stages).where(eq(schema.stages.projectId, p.id));
    for (const s of ss) {
      const f = dueFlag(s.plannedEnd, s.status === "paid");
      if (!f || s.dueNotified === f.level) continue;
      await db.update(schema.stages).set({ dueNotified: f.level }).where(eq(schema.stages.id, s.id));
      const what = `${p.code} ${p.name}, stage ${s.idx + 1} (${s.name}) ${f.level === "over" ? `is ${f.text.toLowerCase()} (due ${fd(s.plannedEnd)})` : `is due ${fd(s.plannedEnd)}, ${f.text.toLowerCase().replace("due ", "")}`}.`;
      const d = { p, s: { no: s.idx + 1, name: s.name }, overdue: f.level === "over", due: fd(s.plannedEnd), flag: f.text };
      if (p.contractorId) await notify(db, p.contractorId, N.dueAlert({ ...d, to: "contractor" }), ["Push", "WhatsApp", "Email"]);
      await notify(db, p.ownerId, N.dueAlert({ ...d, to: "owner" }), ["Email"]);
      await audit(db, null, "Due date alert sent", what, p.id);
      sent++;
    }
  }
  return sent;
}

/* ---------- Earnings (what SiteProof keeps after inspectors and project costs) ---------- */
export type Earnings = {
  setup: number; inspections: number; margin: number; revenue: number;
  inspectorPay: number; card: number; identity: number; messages: number; hosting: number; otherCosts: number; kept: number;
};

const K = (pence: number) => pence * REPORTING.ngnPerGbp; // pence -> kobo at the reporting rate

export async function projectEarnings(p: Project): Promise<Earnings> {
  const f = await db.select().from(schema.fees).where(eq(schema.fees.projectId, p.id));
  // Owner fees are in naira; fees charged in pounds before the switch are converted at the reporting rate.
  const kobo = (x: (typeof f)[number], v: number) => (x.currency === "GBP" ? K(v) : v);
  const owner = f.filter((x) => x.kind !== "escrow");
  const setup = owner.filter((x) => x.kind === "setup").reduce((a, x) => a + kobo(x, x.amount), 0);
  const inspections = owner.filter((x) => x.kind !== "setup").reduce((a, x) => a + kobo(x, x.amount), 0);
  const margin = f.filter((x) => x.kind === "escrow").reduce((a, x) => a + (x.marginAmount ?? 0), 0);
  const pays = await db.select().from(schema.payments).where(and(eq(schema.payments.projectId, p.id), eq(schema.payments.kind, "payout")));
  const inspectorPay = pays.filter((x) => x.status !== "rejected").reduce((a, x) => a + x.amount, 0);
  const card = owner.reduce((a, x) => a + kobo(x, x.cardCost ?? 0), 0);
  const identity = (p.contractorId ? 3 : 2) * REPORTING.idCheckKobo;
  const people = [p.ownerId, p.contractorId].filter(Boolean) as string[];
  const notes = await db.select().from(schema.notifications).where(inArray(schema.notifications.userId, people));
  const messages = notes.reduce((a, x) => a + x.channels.reduce((b, ch) => b + (REPORTING.messageKobo[ch] ?? 0), 0), 0);
  const months = Math.max(1, Math.ceil((Date.now() - p.createdAt.getTime()) / (30 * 86_400_000)));
  const hosting = months * REPORTING.hostingKoboPerProjectMonth;
  const revenue = setup + inspections + margin, otherCosts = card + identity + messages + hosting;
  return { setup, inspections, margin, revenue, inspectorPay, card, identity, messages, hosting, otherCosts, kept: revenue - inspectorPay - otherCosts };
}

export async function allEarnings() {
  const ps = await db.select().from(schema.projects).orderBy(asc(schema.projects.code));
  const rows = await Promise.all(ps.filter((p) => p.status !== "rejected").map(async (p) => ({ project: p, e: await projectEarnings(p) })));
  const t = rows.reduce((acc, r) => {
    for (const k of Object.keys(r.e) as (keyof Earnings)[]) acc[k] = (acc[k] ?? 0) + r.e[k];
    return acc;
  }, {} as Earnings);
  const share = t.revenue ? (t.kept / t.revenue) * 100 : 0;
  return { rows, total: t, share };
}
