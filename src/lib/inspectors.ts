import "server-only";
import { db, schema } from "@/db";

export const INS_ST: Record<string, [string, string]> = {
  invited: ["Invite sent", "todo"], pending: ["Awaiting validation", "act"], active: ["Active", "done"], disabled: ["Disabled", "hold"],
};

export type InspectorStats = { jobs: number; onTime: number; rate: number; disputes: number; mismatch: number; score: number };

/* Same scoring as the prototype: on-time rate, minus 8 per dispute, minus 25 per spot-check mismatch. */
export async function loadInspectors() {
  const [users, profs, ins, disputes, creds, pays, projects, stages] = await Promise.all([
    db.select().from(schema.users), db.select().from(schema.inspectorProfiles), db.select().from(schema.inspections),
    db.select().from(schema.disputes), db.select().from(schema.inspectorCredentials), db.select().from(schema.payments),
    db.select().from(schema.projects), db.select().from(schema.stages),
  ]);
  const list = users.filter((u) => u.kind === "inspector").sort((x, y) => x.name.localeCompare(y.name)).map((u) => {
    const mine = ins.filter((x) => x.inspectorId === u.id && x.submittedAt);
    const standard = mine.filter((x) => x.kind !== "spot");
    const onTime = mine.filter((x) => x.submittedAt! <= x.deadline).length;
    const stageIds = new Set(standard.map((x) => x.stageId));
    const nDisputes = disputes.filter((d) => stageIds.has(d.stageId)).length;
    const mismatch = standard.filter((x) => ins.some((y) => y.kind === "spot" && y.stageId === x.stageId && y.submittedAt && y.verdict && x.verdict && y.verdict !== x.verdict)).length;
    const rate = mine.length ? onTime / mine.length : 1;
    const stats: InspectorStats = { jobs: mine.length, onTime, rate, disputes: nDisputes, mismatch, score: Math.max(0, Math.min(100, Math.round(rate * 100 - 8 * nDisputes - 25 * mismatch))) };
    return { u, p: profs.find((x) => x.userId === u.id), stats, creds: creds.filter((c) => c.userId === u.id), inspections: ins.filter((x) => x.inspectorId === u.id), payouts: pays.filter((x) => x.kind === "payout" && x.payeeId === u.id) };
  });
  return { list, users, projects, stages, payouts: pays.filter((x) => x.kind === "payout") };
}

export const mask = (acct?: string | null) => (acct ? "•••• " + acct.slice(-4) : "");
