import Link from "next/link";
import { ContractorShell } from "@/components/ContractorShell";
import { DueCard } from "@/components/DueCard";
import { Chip, Due, Notes, Pid, SCHED, STAGE, Tile } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { notesFor, projectsForContractor, stagesFor } from "@/lib/queries";
import { dueList } from "@/domain/reports";
import { ngn } from "@/lib/format";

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
  return (
    <ContractorShell title="Dashboard" current="/contractor" need={todo.length + due.length}>
      <section className="card">Welcome back, {c.name.split(" ")[0]}. {due.length ? <b>{due.length} due date{due.length === 1 ? " is" : "s are"} close. See below.</b> : todo.length ? <b>{todo.length} thing{todo.length === 1 ? "" : "s"} need{todo.length === 1 ? "s" : ""} you.</b> : "Nothing needs you right now."}</section>
      <DueCard projectIds={ps.map((p) => p.id)} who="contractor" />
      <div className="tiles">
        <Tile k="Contract value" v={ngn(sum(ss))} s={`${ps.length} project${ps.length === 1 ? "" : "s"} · ${ss.length} stages`} />
        <Tile k="Paid to you" v={ngn(sum(ss.filter((s) => s.status === "paid")))} s="Released by the escrow partner" />
        <Tile k="Funded and secured" v={ngn(sum(ss.filter((s) => ["funded", "requested", "inspecting", "review", "report", "approved"].includes(s.status))))} s="Held by the escrow partner" />
      </div>
      <div className="grid2">
        <section className="card"><h2>Needs you</h2>
          {todo.length ? todo.map((t) => <div className="q" key={t.key}><div><b>{t.title}</b><div className="sm mute">{t.sub}</div></div><Link className="btn act small" href={t.href}>{t.cta}</Link></div>) : <p className="sm mute">All clear.</p>}
        </section>
        <section className="card"><h2>My projects</h2>
          {ps.length ? ps.map((p) => {
            const cur = ss.filter((s) => s.projectId === p.id).find((s) => s.status !== "paid");
            return (
              <div className="q" key={p.id}>
                <div><Pid code={p.code} /> <b>{p.name}</b><div className="row sm" style={{ marginTop: 4 }}><Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip>{cur ? <Chip c={STAGE[cur.status][1]}>{`Stage ${cur.idx + 1}: ${STAGE[cur.status][0]}`}</Chip> : null}</div>
                  {p.scheduleStatus === "approved" ? <Due end={p.endDate} done={p.status === "complete"} label="Project due" /> : null}</div>
                <Link className="btn alt small" href={`/contractor/projects/${p.id}`}>Open</Link>
              </div>
            );
          }) : <p className="sm mute">No projects yet. You'll see a project here once you accept an invite.</p>}
        </section>
        <section className="card"><h2>Recent alerts</h2><Notes notes={await notesFor(c.id, 6)} /></section>
      </div>
    </ContractorShell>
  );
}
