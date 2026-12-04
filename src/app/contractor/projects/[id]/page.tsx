import { AgreementCard } from "@/components/AgreementCard";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContractorShell } from "@/components/ContractorShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { StageTable } from "@/components/StageTable";
import { Chip, Due, Pid, pidHref, SCHED, cStage } from "@/components/ui";
import { requestInspectionAction } from "@/app/actions";
import { requireUser } from "@/lib/session";
import { fundedAt, project, stagesOf, user } from "@/lib/queries";
import { fd, ngn, when } from "@/lib/format";
import { advanceKobo } from "@/lib/config";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const c = await requireUser("contractor");
  const p = await project((await params).id);
  if (!p || p.contractorId !== c.id) notFound();
  const [ss, o] = await Promise.all([stagesOf(p.id), user(p.ownerId)]);
  const approved = p.scheduleStatus === "approved";
  const fat = await fundedAt([p.id]);
  return (
    <ContractorShell title={p.name} current="">
      <section className="card">
        <div className="row between"><div><Pid code={p.code} href={pidHref("contractor", p.id)} /> <span className="mute">{p.address} · Owner: {o?.name}</span></div><Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></div>
        {p.paymentModel === "advance" ? <div className="kv"><span>Stages and advance</span><span>{approved ? "Agreed with the owner" : p.scheduleStatus === "submitted" ? "With the owner" : p.scheduleStatus === "changes" ? "Owner asked for changes" : "Not proposed yet"} <Link className="btn alt small" href={`/contractor/proposal?p=${p.id}`}>{approved || p.scheduleStatus === "submitted" ? "View" : p.scheduleStatus === "changes" ? "Revise stages" : "Propose stages"}</Link></span></div> : null}
        <div className="kv"><span>Project dates</span><span>{p.startDate ? `${fd(p.startDate)} – ${fd(p.endDate)}` : "Not set"} {p.paymentModel === "advance" ? null : <Link className="btn alt small" href={`/contractor/dates?p=${p.id}`}>{approved || p.scheduleStatus === "submitted" ? "View dates" : "Set dates"}</Link>}</span></div>
        {approved ? <div className="kv"><span>Project due</span><Due end={p.endDate} done={p.status === "complete"} label="" /></div> : null}
      </section>
      <AgreementCard p={p} who="contractor" />
      <section className="card"><h2>Milestone agreement</h2><StageTable stages={ss} approved={approved} /></section>
      {ss.map((s) => (
        <section className="card" key={s.id} id={`s${s.idx + 1}`}>
          <div className="row between"><h3>Stage {s.idx + 1}: {s.name}</h3><Chip c={cStage(s)[1]}>{cStage(s)[0]}</Chip></div>
          <p className="sm mute">{ngn(s.amount)}{s.advancePct ? ` · ${s.advancePct}% advance (${ngn(advanceKobo(s))}) when funded, the rest after inspection` : ""} · Complete means: {s.completeMeans}</p>
          {s.status === "advance" ? <p className="sm">Funded. SiteProof is releasing your {s.advancePct}% advance of {ngn(advanceKobo(s))}. Start once it arrives. You&apos;ll get an alert.</p> : null}
          {approved && s.plannedEnd ? <p><Due end={s.plannedEnd} done={s.status === "paid"} /></p> : null}
          {s.decisionNote ? <p className="sm bad">Redo: {s.decisionNote}</p> : null}
          {s.status === "funded" ? <p className="sm ok">Funded{fat.get(s.id) ? " " + when(fat.get(s.id)) : ""}. The escrow partner holds {ngn(s.amount)} for this stage. You can start work.</p> : null}
          {s.status === "funding" ? <p className="sm">The owner has paid in. SiteProof is confirming the money with the escrow partner. Don't start yet. You'll get an alert the moment it's funded.</p> : null}
          {s.status === "funded" ? <ActionForm action={requestInspectionAction} hidden={{ stageId: s.id }}><p className="sm">Request an inspection when the work matches "complete means".</p><Submit>Request inspection</Submit></ActionForm> : null}
          {s.status === "unfunded" ? <p className="sm mute">Don't start this stage until it's funded. You'll get an alert by push, WhatsApp and email.</p> : null}
        </section>
      ))}
    </ContractorShell>
  );
}
