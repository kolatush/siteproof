import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { OwnerShell } from "@/components/OwnerShell";
import { Notes, Pid, pidHref, PlanTag, STAGE, Tile } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { notesFor, projectsForOwner, stagesFor } from "@/lib/queries";
import { feeKobo, ngn, when } from "@/lib/format";
import { REPORTING, planOf } from "@/lib/config";

export const metadata = { title: "Dashboard" };

/* Same tiles and panels as the prototype's owner dashboard. */
export default async function Page() {
  const o = await requireUser("owner");
  const ps = await projectsForOwner(o.id);
  const ss = await stagesFor(ps.map((p) => p.id));
  const todo: { key: string; title: string; p: (typeof ps)[number]; sub: string; note: string; href: string; cta: string; off?: boolean }[] = [];
  for (const p of ps) {
    if (p.paymentModel === "advance" && p.scheduleStatus === "submitted") todo.push({ key: "d" + p.id, title: "Review your contractor's proposed stages", p, sub: p.name, note: "Each stage has a price, dates and an advance. Accept them all to start the project, or send them back with notes.", href: `/owner/projects/${p.id}#deal`, cta: "Review stages" });
    else if (p.scheduleStatus === "submitted") todo.push({ key: "d" + p.id, title: "Approve the project dates", p, sub: p.name, note: "Your contractor set start and end dates for the project and each stage.", href: `/owner/projects/${p.id}#dates`, cta: "Review dates" });
    for (const s of ss.filter((x) => x.projectId === p.id)) {
      if (s.status === "report") todo.push({ key: "r" + s.id, title: "Review the inspection report", p, sub: `${p.name} · stage ${s.idx + 1}: ${s.name}`, note: `Approve to release ${ngn(s.amount)}, or dispute it.`, href: `/owner/projects/${p.id}#s${s.idx + 1}`, cta: "Review report" });
    }
    const next = ss.filter((x) => x.projectId === p.id).sort((a, b) => a.idx - b.idx).find((x) => x.status !== "paid");
    if (next?.status === "unfunded" && p.status !== "submitted" && p.status !== "rejected") {
      const ok = p.status === "active" && p.scheduleStatus === "approved" && o.status === "active";
      todo.push({ key: "f" + next.id, title: "Fund the next stage", p, sub: `${p.name} · stage ${next.idx + 1}: ${next.name} · ${ngn(next.amount)}`, note: o.status !== "active" ? "Waiting for SiteProof to approve your account" : p.status !== "active" ? "Waiting for the contractor to sign the agreement" : p.scheduleStatus !== "approved" ? "Waiting for the project dates to be agreed" : next.advancePct ? `Pay the escrow partner. Your contractor gets the agreed ${next.advancePct}% advance, and the rest after inspection.` : "Pay the escrow partner so the contractor can start.", href: `/owner/projects/${p.id}/fund/${next.id}`, cta: `Fund stage ${next.idx + 1}`, off: !ok });
    }
  }
  const sum = (a: typeof ss) => a.reduce((t, s) => t + s.amount, 0);
  const paid = ss.filter((s) => s.status === "paid"), held = ss.filter((s) => !["unfunded", "paid"].includes(s.status));
  const ids = ps.map((p) => p.id);
  const [ins, fees] = ids.length ? await Promise.all([
    db.select().from(schema.inspections).where(inArray(schema.inspections.projectId, ids)),
    db.select().from(schema.fees).where(inArray(schema.fees.projectId, ids)),
  ]) : [[], []];
  const pub = ins.filter((x) => x.status === "published").sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
  const media = pub.length ? await db.select().from(schema.inspectionMedia).where(inArray(schema.inspectionMedia.inspectionId, pub.map((x) => x.id))) : [];
  const insNames = pub.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, [...new Set(pub.map((x) => x.inspectorId))])) : [];
  const feeTotal = fees.filter((f) => f.kind !== "escrow").reduce((t, f) => t + feeKobo(f, REPORTING.ngnPerGbp), 0);
  const n = todo.length;
  return (
    <OwnerShell title="Dashboard" current="/owner" need={todo.filter((t) => !t.off).length}>
      <section className="card row between"><span>Welcome back, {o.name.split(" ")[0]}. {o.status !== "active" ? <b>SiteProof is checking your account. We&apos;ll let you know when it&apos;s approved.</b> : n ? <b>{n} thing{n === 1 ? "" : "s"} need{n === 1 ? "s" : ""} you.</b> : "Nothing needs you right now."}</span><Link className="btn alt" href="/owner/projects/new">Start a new project</Link></section>
      <div className="tiles">
        <Tile k="Projects" v={ps.length} s={`${ps.filter((p) => p.status === "complete").length} complete`} href={ps[0] ? `/owner/projects/${ps[0].id}` : undefined} />
        <Tile k="Total budget" v={ngn(sum(ss))} s={`${ss.length} stages`} href="/owner/payments" />
        <Tile k="Released to contractors" v={ngn(sum(paid))} s={`${paid.length} stage${paid.length === 1 ? "" : "s"} approved by you`} href="/owner/payments" />
        <Tile k="Held by escrow partner" v={ngn(sum(held))} s="Not with SiteProof" href="/owner/payments" />
        <Tile k="Inspections published" v={pub.length} s="Photos, video and GPS for each" href={ps[0] ? `/owner/projects/${ps[0].id}` : undefined} />
        <Tile k="SiteProof fees" v={ngn(feeTotal)} s="Setup and inspections" href="/owner/payments" />
      </div>
      <div className="dash">
        <section className="card"><h2>Needs you</h2>
          {todo.length ? todo.map((t) => <div className="q" key={t.key}><div><b>{t.title}</b><div className="sm"><Pid code={t.p.code} href={pidHref("owner", t.p.id)} /> {t.sub}</div><div className="sm mute">{t.note}</div></div><div className="acts">{t.off ? <span className="btn act" aria-disabled="true">{t.cta}</span> : <Link className="btn act" href={t.href}>{t.cta}</Link>}</div></div>) : <p className="mute sm">All clear. We&apos;ll alert you on WhatsApp when a report is ready.</p>}
        </section>
        <section className="card"><h2>My projects</h2>
          {ps.length ? ps.map((p) => {
            const mine = ss.filter((s) => s.projectId === p.id).sort((a, b) => a.idx - b.idx), cur = mine.find((s) => s.status !== "paid"), k = mine.filter((s) => s.status === "paid").length, pc = mine.length ? Math.round((k / mine.length) * 100) : 0;
            return (
              <div key={p.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                <div className="row between"><span className="row" style={{ gap: 8 }}><Pid code={p.code} href={pidHref("owner", p.id)} /> <b>{p.name}</b><PlanTag name={planOf(p.plan).name} /></span><Link className="btn alt small" href={`/owner/projects/${p.id}`}>Open</Link></div>
                <div className="hb" style={{ marginTop: 6 }}><span>{k} of {mine.length} stages paid</span><span className="tr"><i style={{ width: `${pc}%` }} /></span><span className="num">{pc}%</span></div>
                <div className="sm mute">{p.status === "submitted" ? (p.setupFeeConfirmedAt ? "Setup fee confirmed · waiting for SiteProof to accept" : p.paymentModel === "advance" ? "Waiting for SiteProof to confirm your setup fee, then we invite your contractor" : "Waiting for SiteProof to confirm your setup fee, then accept") : !p.contractorSignedAt ? "Waiting for the contractor to join" : p.paymentModel === "advance" && p.scheduleStatus !== "approved" ? (p.scheduleStatus === "submitted" ? "Proposed stages waiting for you" : p.scheduleStatus === "changes" ? "Contractor is revising the stages" : "Contractor is preparing the stages") : cur ? `Now: stage ${cur.idx + 1}, ${cur.name} · ${STAGE[cur.status][0]}` : "Complete"}</div>
              </div>
            );
          }) : <p className="sm mute">No projects yet.</p>}
        </section>
        <section className="card"><h2>Latest inspections</h2>
          {pub.length ? pub.slice(0, 4).map((x) => {
            const st = ss.find((s) => s.id === x.stageId);
            return <div className="kv" key={x.id}><span><b>Stage {(st?.idx ?? 0) + 1}: {st?.name}</b><span className="mute" style={{ display: "block" }}>{insNames.find((u) => u.id === x.inspectorId)?.name} · {media.filter((m) => m.inspectionId === x.id).length} captures · {when(x.publishedAt)}</span></span><span><Link className="btn alt" href={`/owner/projects/${x.projectId}#s${(st?.idx ?? 0) + 1}`}>View</Link></span></div>;
          }) : <p className="sm mute">No published inspections yet.</p>}
        </section>
        <section className="card"><h2>Recent alerts</h2><p className="sm mute">Emails also go to your inbox. WhatsApp alerts are shown here until WhatsApp is connected.</p><Notes notes={await notesFor(o.id, 3)} /></section>
      </div>
    </OwnerShell>
  );
}
