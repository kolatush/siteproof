import Link from "next/link";
import { ContractorShell } from "@/components/ContractorShell";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Chip, Due, Notes, Pid, SCHED, STAGE, Tile } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { notesFor, projectsForContractor, stagesFor } from "@/lib/queries";
import { dueList } from "@/domain/reports";
import { ngn, when } from "@/lib/format";

export const metadata = { title: "Contractor dashboard" };

export default async function Page() {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.status === "active" || p.status === "complete");
  const ss = await stagesFor(ps.map((p) => p.id));
  const due = await dueList(ps.map((p) => p.id));
  const todo: { key: string; title: string; sub: string; href: string; cta: string }[] = [];
  for (const p of ps) {
    if (p.scheduleStatus === "draft" || p.scheduleStatus === "changes")
      todo.push({ key: "d" + p.id, title: p.scheduleStatus === "changes" ? "Update the project dates" : "Set the project dates", sub: `${p.code} ${p.name}${p.scheduleNote ? " · Owner: " + p.scheduleNote : ""}`, href: `/contractor/dates?p=${p.id}`, cta: p.scheduleStatus === "changes" ? "Update dates" : "Set dates" });
    for (const s of ss.filter((x) => x.projectId === p.id && x.status === "funded"))
      todo.push({ key: "s" + s.id, title: s.decisionNote ? "Redo the work, then request a re-check" : "Stage funded. Request an inspection when work is done", sub: `${p.code} ${p.name} · stage ${s.idx + 1}: ${s.name}`, href: `/contractor/projects/${p.id}#s${s.idx + 1}`, cta: "Open stage" });
  }
  const sum = (a: typeof ss) => a.reduce((t, s) => t + s.amount, 0);
  const pipe = ss.filter((s) => ["requested", "inspecting", "review", "report", "approved", "disputed", "reinspect", "decision"].includes(s.status));
  const recent = ps.length ? (await db.select().from(schema.payments).where(and(inArray(schema.payments.projectId, ps.map((p) => p.id)), eq(schema.payments.kind, "release"), eq(schema.payments.status, "confirmed"))))
    .sort((a, b) => (b.confirmedAt?.getTime() ?? 0) - (a.confirmedAt?.getTime() ?? 0)).slice(0, 4) : [];
  return (
    <ContractorShell title="Dashboard" current="/contractor" need={todo.length + due.length}>
      <section className="card">Welcome back, {c.name.split(" ")[0]}. {due.length ? <b>{due.length} due date{due.length === 1 ? " is" : "s are"} close. Open the alert bell for details.</b> : todo.length ? <b>{todo.length} thing{todo.length === 1 ? "" : "s"} need{todo.length === 1 ? "s" : ""} you.</b> : "Nothing needs you right now."}</section>
      <div className="tiles">
        <Tile k="Contract value" v={ngn(sum(ss))} s={`${ps.length} project${ps.length === 1 ? "" : "s"} · ${ss.length} stages`} />
        <Tile k="Paid to you" v={ngn(sum(ss.filter((s) => s.status === "paid")))} s="Released by the escrow partner" />
        <Tile k="Funded and secured" v={ngn(sum(ss.filter((s) => ["funded", "requested", "inspecting", "review", "report", "approved"].includes(s.status))))} s="Held by the escrow partner" />
        <Tile k="In inspection or approval" v={ngn(sum(pipe))} s={pipe.length ? pipe.map((x) => `stage ${x.idx + 1}: ${STAGE[x.status][0].toLowerCase()}`).join(" · ") : "Nothing in progress"} />
      </div>
      <div className="dash">
        <section className="card"><h2>Needs you</h2>
          {todo.length ? todo.map((t) => <div className="q" key={t.key}><div><b>{t.title}</b><div className="sm mute">{t.sub}</div></div><Link className="btn act small" href={t.href}>{t.cta}</Link></div>) : <p className="sm mute">All clear.</p>}
        </section>
        <section className="card"><h2>My projects</h2>
          {ps.length ? ps.map((p) => {
            const mine = ss.filter((s) => s.projectId === p.id), cur = mine.find((s) => s.status !== "paid"), n = mine.filter((s) => s.status === "paid").length, pc = mine.length ? Math.round((n / mine.length) * 100) : 0;
            return (
              <div className="q" key={p.id}>
                <div><Pid code={p.code} /> <b>{p.name}</b><div className="row sm" style={{ marginTop: 4 }}><Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip>{cur ? <Chip c={STAGE[cur.status][1]}>{`Stage ${cur.idx + 1}: ${STAGE[cur.status][0]}`}</Chip> : null}</div>
                  <div className="pbar" role="img" aria-label={`${n} of ${mine.length} stages paid`}><i style={{ width: `${pc}%` }} /></div><div className="sm mute">{n} of {mine.length} stages paid · {pc}%</div>
                  {p.scheduleStatus === "approved" ? <Due end={p.endDate} done={p.status === "complete"} label="Project due" /> : null}</div>
                <Link className="btn alt small" href={`/contractor/projects/${p.id}`}>Open</Link>
              </div>
            );
          }) : <p className="sm mute">No projects yet. You'll see a project here once you accept an invite.</p>}
        </section>
        <section className="card"><h2>Recent payments</h2>
          {recent.length ? recent.map((x) => {
            const st = ss.find((s) => s.id === x.stageId), pr = ps.find((p) => p.id === x.projectId);
            return <div className="kv" key={x.id}><span><b>Stage {(st?.idx ?? 0) + 1}: {st?.name}</b><span className="sm mute" style={{ display: "block" }}>{pr?.code}{x.externalRef ? " · " + x.externalRef : ""}</span></span><span style={{ textAlign: "right" }}><span className="num">{ngn(x.amount)}</span><span className="sm mute" style={{ display: "block" }}>{when(x.confirmedAt)}</span></span></div>;
          }) : <p className="sm mute">No payments yet. Money is released to you when the owner approves a stage report.</p>}
        </section>
        <section className="card"><h2>Recent alerts</h2><Notes notes={await notesFor(c.id, 6)} /></section>
      </div>
    </ContractorShell>
  );
}
