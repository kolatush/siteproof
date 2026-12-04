import Link from "next/link";
import { ContractorShell } from "@/components/ContractorShell";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Chip, Due, Notes, Pid, pidHref, SCHED, STAGE, Tile } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { fundedAt, notesFor, projectsForContractor, stagesFor } from "@/lib/queries";
import { dueList } from "@/domain/reports";
import { ngn, when } from "@/lib/format";

export const metadata = { title: "Contractor dashboard" };

export default async function Page() {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.status === "active" || p.status === "complete");
  const ss = await stagesFor(ps.map((p) => p.id));
  const due = await dueList(ps.map((p) => p.id));
  const fat = await fundedAt(ps.map((p) => p.id));
  const todo: { key: string; title: string; sub: string; href: string; cta: string; ok?: string }[] = [];
  for (const p of ps) {
    if (p.paymentModel === "advance" && (p.scheduleStatus === "draft" || p.scheduleStatus === "changes"))
      todo.push({ key: "d" + p.id, title: p.scheduleStatus === "changes" ? "The owner asked for changes to your stages" : "Propose the stages, prices, dates and advance", sub: `${p.code} ${p.name}${p.scheduleNote ? " · Owner: " + p.scheduleNote : ""}`, href: `/contractor/proposal?p=${p.id}`, cta: p.scheduleStatus === "changes" ? "Revise stages" : "Propose stages" });
    else if (p.paymentModel === "advance" && p.scheduleStatus === "submitted")
      todo.push({ key: "d" + p.id, title: "Your stages are with the owner", sub: `${p.code} ${p.name} · You'll get an alert when they accept or ask for changes.`, href: "", cta: "" });
    else if (p.scheduleStatus === "draft" || p.scheduleStatus === "changes")
      todo.push({ key: "d" + p.id, title: p.scheduleStatus === "changes" ? "Update the project dates" : "Set the project dates", sub: `${p.code} ${p.name}${p.scheduleNote ? " · Owner: " + p.scheduleNote : ""}`, href: `/contractor/dates?p=${p.id}`, cta: p.scheduleStatus === "changes" ? "Update dates" : "Set dates" });
    for (const s of ss.filter((x) => x.projectId === p.id && x.status === "funded"))
      todo.push({ key: "s" + s.id, title: s.decisionNote ? "Redo the work, then request a re-check" : `Stage ${s.idx + 1} is funded. Start work`, sub: `${p.code} ${p.name} · stage ${s.idx + 1}: ${s.name} · ${ngn(s.amount)}`, ok: s.decisionNote ? undefined : `Funded${fat.get(s.id) ? " " + when(fat.get(s.id)) : ""}. The escrow partner holds the money. Request an inspection when the work is done.`, href: `/contractor/projects/${p.id}#s${s.idx + 1}`, cta: "Request inspection" });
    for (const s of ss.filter((x) => x.projectId === p.id && x.status === "advance"))
      todo.push({ key: "a" + s.id, title: `Stage ${s.idx + 1} is funded. Your advance is on the way`, sub: `${p.code} ${p.name} · stage ${s.idx + 1}: ${s.name} · ${s.advancePct}% advance · SiteProof is releasing it. Start once it arrives. You'll get an alert.`, href: "", cta: "" });
    const mine = ss.filter((x) => x.projectId === p.id).sort((a, b) => a.idx - b.idx), w = mine.find((x) => x.status !== "paid");
    if (w?.status === "funding") todo.push({ key: "f" + w.id, title: `Owner has paid in for stage ${w.idx + 1}`, sub: `${p.code} ${p.name} · stage ${w.idx + 1}: ${w.name} · ${ngn(w.amount)} · SiteProof is confirming the money with the escrow partner. Don't start yet. You'll get an alert the moment it's funded.`, href: "", cta: "" });
    if (w?.status === "unfunded") todo.push({ key: "w" + w.id, title: "Waiting for the owner to fund the next stage", sub: `${p.code} ${p.name} · stage ${w.idx + 1}: ${w.name} · ${ngn(w.amount)} · Don't start this stage until it's funded. You'll get an alert by push, WhatsApp and email.`, href: "", cta: "" });
  }
  const sum = (a: typeof ss) => a.reduce((t, s) => t + s.amount, 0);
  const owners = ps.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ps.map((p) => p.ownerId))) : [];
  const pipe = ss.filter((s) => ["requested", "inspecting", "review", "report", "approved", "disputed", "reinspect", "decision"].includes(s.status));
  const recent = ps.length ? (await db.select().from(schema.payments).where(and(inArray(schema.payments.projectId, ps.map((p) => p.id)), eq(schema.payments.kind, "release"), eq(schema.payments.status, "confirmed"))))
    .sort((a, b) => (b.confirmedAt?.getTime() ?? 0) - (a.confirmedAt?.getTime() ?? 0)).slice(0, 4) : [];
  return (
    <ContractorShell title="Dashboard" current="/contractor" need={todo.filter((t) => t.href).length}>
      {ps.flatMap((p) => ss.filter((s) => s.projectId === p.id && s.status === "funded" && !s.decisionNote).map((s) => (
        <div className="card fundban" role="status" key={"b" + s.id}><div><b>Stage {s.idx + 1} of {p.name} is funded.</b> <span className="num">{ngn(s.amount)}</span> is held by the escrow partner{fat.get(s.id) ? ` since ${when(fat.get(s.id))}` : ""}. You can start work.<div className="sm"><Pid code={p.code} href={pidHref("contractor", p.id)} /> {s.name}</div></div><Link className="btn act" href={`/contractor/projects/${p.id}#s${s.idx + 1}`}>Open project</Link></div>
      )))}
      <section className="card">Welcome back, {c.name.split(" ")[0]}. {todo.some((t) => t.key[0] === "s") ? <b>You have work ready to be inspected or started.</b> : due.length ? <b>{due.length} due date{due.length === 1 ? " is" : "s are"} close. Open the alert bell for details.</b> : "Nothing needs you right now."}</section>
      <div className="tiles">
        <Tile k="Contract value" v={ngn(sum(ss))} s={`${ps.length} project${ps.length === 1 ? "" : "s"} · ${ss.length} stages`} href="/contractor/projects" />
        <Tile k="Paid to you" v={ngn(sum(ss.filter((s) => s.status === "paid")))} s={`${ss.filter((s) => s.status === "paid").length} stage${ss.filter((s) => s.status === "paid").length === 1 ? "" : "s"} released by the escrow partner`} href="/contractor/payments" />
        <Tile k="Funded and secured" v={ngn(sum(ss.filter((s) => !["unfunded", "funding", "paid"].includes(s.status))))} s="Held by the escrow partner for your current stages" href="/contractor/payments" />
        <Tile k="In inspection or approval" v={ngn(sum(pipe))} s={pipe.length ? pipe.map((x) => `stage ${x.idx + 1}: ${STAGE[x.status][0].toLowerCase()}`).join(" · ") : "Nothing in progress"} href="/contractor/inspections" />
      </div>
      <div className="dash">
        <section className="card"><h2>Needs you</h2>
          {todo.length ? todo.map((t) => <div className="q" key={t.key}><div><b>{t.title}</b><div className="sm mute">{t.sub}</div>{t.ok ? <div className="sm ok">{t.ok}</div> : null}</div>{t.href ? <Link className="btn act small" href={t.href}>{t.cta}</Link> : null}</div>) : <p className="sm mute">All clear.</p>}
        </section>
        <section className="card"><h2>My projects</h2>
          {ps.length ? ps.map((p) => {
            const mine = ss.filter((s) => s.projectId === p.id).sort((a, b) => a.idx - b.idx), cur = mine.find((s) => s.status !== "paid"), n = mine.filter((s) => s.status === "paid").length, pc = mine.length ? Math.round((n / mine.length) * 100) : 0;
            return (
              <div key={p.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                <div className="row between"><span><Pid code={p.code} href={pidHref("contractor", p.id)} /> <b>{p.name}</b></span><Link className="btn alt small" href={`/contractor/projects/${p.id}`}>Open</Link></div>
                <div className="sm mute">{p.address} · Owner: {owners.find((u) => u.id === p.ownerId)?.name}</div>
                <div className="hb" style={{ marginTop: 6 }}><span>{n} of {mine.length} stages paid</span><span className="tr"><i style={{ width: `${pc}%` }} /></span><span className="num">{pc}%</span></div>
                <div className="sm">{cur ? `Now: stage ${cur.idx + 1}, ${cur.name} · ${STAGE[cur.status][0]}` : "Complete"}</div>
              </div>
            );
          }) : <p className="sm mute">No projects yet. You'll see a project here once you accept an invite.</p>}
        </section>
        <section className="card"><h2>Recent payments</h2>
          {recent.length ? recent.map((x) => {
            const st = ss.find((s) => s.id === x.stageId), pr = ps.find((p) => p.id === x.projectId);
            return <div className="kv" key={x.id}><span><b>Stage {(st?.idx ?? 0) + 1}: {st?.name}</b><span className="sm mute" style={{ display: "block" }}>{pr?.code}{x.externalRef ? " · " + x.externalRef : ""}</span></span><span style={{ textAlign: "right" }}><span className="num">{ngn(x.amount)}</span><span className="sm mute" style={{ display: "block" }}>{when(x.confirmedAt)}</span></span></div>;
          }) : <p className="sm mute">No payments yet.</p>}
          <Link className="btn alt" href="/contractor/payments" style={{ marginTop: 10 }}>All payments</Link>
        </section>
        <section className="card"><h2>Recent alerts</h2><p className="sm mute">Emails also go to your inbox. WhatsApp alerts are shown here until WhatsApp is connected.</p><Notes notes={await notesFor(c.id, 3)} /></section>
      </div>
    </ContractorShell>
  );
}
