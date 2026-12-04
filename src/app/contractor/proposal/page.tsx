import Link from "next/link";
import { ContractorShell } from "@/components/ContractorShell";
import { ProposalEditor } from "@/components/ProposalEditor";
import { ProposalHistory, ProposalTable } from "@/components/Proposal";
import { Chip, DEAL, Pid, pidHref } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { projectsForContractor, user } from "@/lib/queries";
import { db } from "@/db";
import { dealState, proposalsOf } from "@/domain/advance";
import { ADVANCE_MAX, ADVANCE_OPTIONS, STAGE_TEMPLATES, milestoneCap, planOf } from "@/lib/config";
import { when } from "@/lib/format";

export const metadata = { title: "Stages to agree" };

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.paymentModel === "advance" && (p.status === "active" || p.status === "complete"));
  const want = (await searchParams).p;
  const p = ps.find((x) => x.id === want) ?? ps.find((x) => x.scheduleStatus !== "approved") ?? ps[0];
  if (!p) return <ContractorShell title="Stages to agree" current="/contractor/proposal"><section className="card"><p className="mute">None of your projects use the agreed advance plan.</p></section></ContractorShell>;
  const [rounds, o] = await Promise.all([proposalsOf(db, p.id), user(p.ownerId)]);
  const last = rounds.at(-1) ?? null, deal = dealState(p, last);
  const plan = planOf(p.plan), cap = milestoneCap(plan, p.extraMilestones);
  const toEd = (ss: NonNullable<typeof last>["stages"]) => ss.map((s) => ({ name: s.name, means: s.completeMeans, amount: String(s.amount / 100), adv: s.advancePct, start: s.start, end: s.end }));
  return (
    <ContractorShell title="Stages to agree" current="/contractor/proposal">
      {ps.length > 1 ? <div className="row" style={{ marginBottom: 14 }}>{ps.map((x) => <Link key={x.id} className={`btn small ${x.id === p.id ? "" : "alt"}`} href={`/contractor/proposal?p=${x.id}`}>{x.code}</Link>)}</div> : null}
      <section className="card">
        <div className="row between"><div><Pid code={p.code} href={pidHref("contractor", p.id)} /><h2 style={{ marginTop: 6 }}>{p.name}</h2><p className="sm mute">Owner: {o?.name} · {p.address}</p></div><Chip c={DEAL[deal][1]}>{DEAL[deal][0]}</Chip></div>
        <p className="sm">This project uses <b>agreed advance per stage</b>. Propose each stage with a price, dates and the advance you need when it&apos;s funded (up to {ADVANCE_MAX}%). {o?.name.split(" ")[0]} accepts, or sends it back with notes on the stages to change. Once agreed, the project starts: when the owner funds a stage, you get the advance, and the rest after the inspection passes.</p>
        {deal === "review" && last ? <><p className="sm">Round {last.round} sent {when(last.submittedAt)}. It&apos;s with {o?.name} now. You can&apos;t change it while it&apos;s being reviewed.</p><ProposalTable cur={last.stages} prev={rounds.at(-2)?.stages} /></> : null}
        {deal === "agreed" ? <><p className="sm ok">Agreed by {o?.name} {when(last?.reviewedAt ?? p.scheduleApprovedAt)}. The project has started. <Link href={pidHref("contractor", p.id)}>Open the project</Link></p>{last ? <ProposalTable cur={last.stages} /> : null}</> : null}
        {deal === "changes" && last ? <div className="alert err" role="status"><b>{o?.name} asked for changes to round {last.round}.</b> {Object.keys(last.notes ?? {}).length ? "See the notes on each stage below." : ""}{last.generalNote ? ` ${last.generalNote}` : ""}</div> : null}
      </section>
      {deal === "propose" || deal === "changes" ? (
        <section className="card"><h2>{deal === "changes" ? `Revise and resubmit (round ${(last?.round ?? 0) + 1})` : "Propose the stages"}</h2>
          <ProposalEditor key={p.id + (last?.round ?? 0)} projectId={p.id} initial={last ? toEd(last.stages) : []} notes={deal === "changes" ? last?.notes : null}
            options={ADVANCE_OPTIONS} max={ADVANCE_MAX} cap={Number.isFinite(cap) ? cap : null} templates={STAGE_TEMPLATES} />
        </section>
      ) : null}
      {rounds.length ? <section className="card"><ProposalHistory rounds={rounds} /></section> : null}
    </ContractorShell>
  );
}
