import Link from "next/link";
import { OwnerShell } from "@/components/OwnerShell";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Chip, Due, Notes, PROJ, Pid, SCHED, STAGE, Tile } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { notesFor, projectsForOwner, stagesFor } from "@/lib/queries";
import { feeKobo, ngn, when } from "@/lib/format";
import { REPORTING } from "@/lib/config";

export const metadata = { title: "Dashboard" };

export default async function Page() {
  const o = await requireUser("owner");
  const ps = await projectsForOwner(o.id);
  const ss = await stagesFor(ps.map((p) => p.id));
  const todo: { key: string; title: string; sub: string; href: string; cta: string }[] = [];
  for (const p of ps) {
    if (p.scheduleStatus === "submitted") todo.push({ key: "d" + p.id, title: "Approve the project dates", sub: `${p.code} ${p.name}`, href: `/owner/projects/${p.id}#dates`, cta: "Review dates" });
    for (const s of ss.filter((x) => x.projectId === p.id)) {
      if (s.status === "report") todo.push({ key: "r" + s.id, title: `Review the stage ${s.idx + 1} report`, sub: `${p.code} ${p.name} · ${s.name}`, href: `/owner/projects/${p.id}#s${s.idx + 1}`, cta: "Review report" });
    }
    const next = ss.filter((x) => x.projectId === p.id).find((x) => x.status !== "paid");
    if (next?.status === "unfunded" && p.status === "active" && p.scheduleStatus === "approved" && o.status === "active")
      todo.push({ key: "f" + next.id, title: `Fund stage ${next.idx + 1}`, sub: `${p.code} ${p.name} · ${next.name} · ${ngn(next.amount)}`, href: `/owner/projects/${p.id}#s${next.idx + 1}`, cta: "Fund stage" });
  }
  const sum = (a: typeof ss) => a.reduce((t, s) => t + s.amount, 0);
  const paid = ss.filter((s) => s.status === "paid"), held = ss.filter((s) => !["unfunded", "funding", "paid"].includes(s.status));
  const ids = ps.map((p) => p.id);
  const [ins, fees] = ids.length ? await Promise.all([
    db.select().from(schema.inspections).where(inArray(schema.inspections.projectId, ids)),
    db.select().from(schema.fees).where(inArray(schema.fees.projectId, ids)),
  ]) : [[], []];
  const pub = ins.filter((x) => x.status === "published").sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
  const media = pub.length ? await db.select().from(schema.inspectionMedia).where(inArray(schema.inspectionMedia.inspectionId, pub.map((x) => x.id))) : [];
  const insNames = pub.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, [...new Set(pub.map((x) => x.inspectorId))])) : [];
  const feeTotal = fees.filter((f) => f.kind !== "escrow").reduce((t, f) => t + feeKobo(f, REPORTING.ngnPerGbp), 0);
  return (
    <OwnerShell title="Dashboard" current="/owner" need={todo.length}>
      <section className="card"><span>Welcome back, {o.name.split(" ")[0]}. </span>{o.status !== "active" ? <b>SiteProof is checking your account. We'll let you know when it's approved.</b> : todo.length ? <b>{todo.length} thing{todo.length === 1 ? "" : "s"} need{todo.length === 1 ? "s" : ""} you.</b> : "Nothing needs you right now."}</section>
      <div className="tiles">
        <Tile k="Projects" v={ps.length} s={`${ps.filter((p) => p.status === "complete").length} complete`} />
        <Tile k="Total budget" v={ngn(sum(ss))} s={`${ss.length} stages`} />
        <Tile k="Released to contractors" v={ngn(sum(paid))} s={`${paid.length} stages approved by you`} />
        <Tile k="Held by escrow partner" v={ngn(sum(held))} s="Not with SiteProof" />
        <Tile k="Inspections published" v={pub.length} s="Photos, video and GPS for each" />
        <Tile k="SiteProof fees" v={ngn(feeTotal)} s="Setup and inspections" />
      </div>
      <div className="dash">
        <section className="card"><h2>Needs you</h2>
          {todo.length ? todo.map((t) => <div className="q" key={t.key}><div><b>{t.title}</b><div className="sm mute">{t.sub}</div></div><Link className="btn act small" href={t.href}>{t.cta}</Link></div>) : <p className="sm mute">All clear.</p>}
        </section>
        <section className="card"><div className="row between"><h2>My projects</h2><Link className="btn alt small" href="/owner/projects/new">Start a new project</Link></div>
          {ps.length ? ps.map((p) => {
            const mine = ss.filter((s) => s.projectId === p.id), cur = mine.find((s) => s.status !== "paid"), n = mine.filter((s) => s.status === "paid").length, pc = mine.length ? Math.round((n / mine.length) * 100) : 0;
            return (
              <div className="q" key={p.id}>
                <div><Pid code={p.code} /> <b>{p.name}</b>
                  <div className="row sm" style={{ marginTop: 4 }}><Chip c={PROJ[p.status][1]}>{PROJ[p.status][0]}</Chip><Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip></div>
                  <div className="pbar" role="img" aria-label={`${n} of ${mine.length} stages paid`}><i style={{ width: `${pc}%` }} /></div><div className="sm mute">{n} of {mine.length} stages paid · {pc}%</div>
                  {cur ? <div className="sm mute">Now: stage {cur.idx + 1}, {cur.name} · {STAGE[cur.status][0]}</div> : null}
                  {p.scheduleStatus === "approved" ? <Due end={p.endDate} done={p.status === "complete"} label="Project due" /> : null}
                </div>
                <Link className="btn alt small" href={`/owner/projects/${p.id}`}>Open</Link>
              </div>
            );
          }) : <p className="sm mute">No projects yet.</p>}
        </section>
        <section className="card"><h2>Latest inspections</h2>
          {pub.length ? pub.slice(0, 4).map((x) => {
            const st = ss.find((s) => s.id === x.stageId), pr = ps.find((p) => p.id === x.projectId);
            return <div className="kv" key={x.id}><span><b>Stage {(st?.idx ?? 0) + 1}: {st?.name}</b><span className="sm mute" style={{ display: "block" }}>{insNames.find((u) => u.id === x.inspectorId)?.name} · {media.filter((m) => m.inspectionId === x.id).length} captures · {when(x.publishedAt)}</span></span><Link className="btn alt small" href={`/owner/projects/${pr?.id}#s${(st?.idx ?? 0) + 1}`}>View</Link></div>;
          }) : <p className="sm mute">No published inspections yet.</p>}
        </section>
        <section className="card"><h2>Recent alerts</h2><Notes notes={await notesFor(o.id, 6)} /></section>
      </div>
    </OwnerShell>
  );
}
