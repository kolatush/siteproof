import Link from "next/link";
import { ContractorShell } from "@/components/ContractorShell";
import { ScheduleEditor } from "@/components/ScheduleEditor";
import { Chip, Pid, pidHref, SCHED } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { projectsForContractor, stagesOf, user } from "@/lib/queries";
import { STAGE_TEMPLATES } from "@/lib/config";
import { ngn, when } from "@/lib/format";

export const metadata = { title: "Project dates" };

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.paymentModel !== "advance" && (p.status === "active" || p.status === "complete"));
  const want = (await searchParams).p;
  const p = ps.find((x) => x.id === want) ?? ps.find((x) => x.scheduleStatus !== "approved") ?? ps[0];
  if (!p) return <ContractorShell title="Project dates" current="/contractor/dates"><section className="card"><p className="mute">No projects yet.</p></section></ContractorShell>;
  const [ss, o] = await Promise.all([stagesOf(p.id), user(p.ownerId)]);
  const tpl = Object.values(STAGE_TEMPLATES).find((t) => t.length === ss.length && t[0].name === ss[0]?.name);
  const editable = p.scheduleStatus === "draft" || p.scheduleStatus === "changes";
  return (
    <ContractorShell title="Project dates" current="/contractor/dates">
      {ps.length > 1 ? <div className="row" style={{ marginBottom: 14 }}>{ps.map((x) => <Link key={x.id} className={`btn small ${x.id === p.id ? "" : "alt"}`} href={`/contractor/dates?p=${x.id}`}>{x.code}</Link>)}</div> : null}
      <section className="card">
        <div className="row between"><div><Pid code={p.code} href={pidHref("contractor", p.id)} /><h2 style={{ marginTop: 6 }}>{p.name}</h2><p className="sm mute">Owner: {o?.name}</p></div><Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></div>
        {p.scheduleStatus === "changes" ? <p className="sm bad"><b>The owner asked for changes:</b> {p.scheduleNote}</p> : null}
        {p.scheduleStatus === "submitted" ? <p className="sm">Sent to {o?.name} for approval {when(p.scheduleSubmittedAt)}. You can't change the dates while they're being reviewed.</p> : null}
        {p.scheduleStatus === "approved" ? <p className="sm ok">Approved by {o?.name} {when(p.scheduleApprovedAt)}. To change dates after approval, contact SiteProof.</p> : null}
        <ScheduleEditor key={p.id + p.scheduleStatus} projectId={p.id} editable={editable} start={p.startDate ?? ""} end={p.endDate ?? ""}
          stages={ss.map((s, i) => ({ id: s.id, idx: s.idx, name: s.name, amount: ngn(s.amount), start: s.plannedStart ?? "", end: s.plannedEnd ?? "", days: tpl?.[i]?.days ?? 21 }))} />
      </section>
    </ContractorShell>
  );
}
