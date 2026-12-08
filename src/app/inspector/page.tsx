import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { InspectorFrame } from "@/components/InspectorFrame";
import { Chip, Clip } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/format";

export const metadata = { title: "Inspector" };

export default async function Page({ searchParams }: { searchParams: Promise<{ submitted?: string }> }) {
  const i = await requireUser("inspector");
  const jobs = await db.select({ x: schema.inspections, p: schema.projects, s: schema.stages }).from(schema.inspections)
    .innerJoin(schema.projects, eq(schema.projects.id, schema.inspections.projectId)).innerJoin(schema.stages, eq(schema.stages.id, schema.inspections.stageId))
    .where(and(eq(schema.inspections.inspectorId, i.id))).orderBy(desc(schema.inspections.assignedAt));
  const open = jobs.filter((j) => j.x.status === "assigned"), done = jobs.filter((j) => j.x.status !== "assigned");
  return (
    <InspectorFrame>
      {(await searchParams).submitted ? <div className="alert okb">Report submitted. Thank you.</div> : null}
      <div className="row between" style={{ marginBottom: 10 }}><span className="sm mute">Signed in as {i.username}</span><span className="row" style={{ gap: 6 }}><Link className="btn alt small" href="/inspector/support">Support</Link><Link className="btn alt small" href="/inspector/profile">My profile</Link></span></div>
      <section className="card"><h2>Hello, {i.name.split(" ")[0]}</h2><p className="sm mute">{open.length ? `${open.length} visit${open.length === 1 ? "" : "s"} to do` : "No visits assigned right now."}</p>
        {open.map(({ x, p, s }) => (
          <div className="q" key={x.id}>
            <div style={{ minWidth: 0 }}><b><Clip t={p.name} w="w" /></b><div className="sm">{x.kind === "standard" ? "Inspection" : x.kind === "spot" || x.kind === "owner_spot" ? "Spot-check" : "Re-inspection"} · stage {s.idx + 1} · by <b>{when(x.deadline)}</b></div></div>
            <Link className="btn act small rowgo" href={`/inspector/jobs/${x.id}`}>Start</Link>
          </div>
        ))}
      </section>
      <section className="card"><h2>Done</h2>{done.length ? done.map(({ x, p, s }) => <div className="kv" key={x.id}><span style={{ minWidth: 0 }}><Clip t={p.name} w="w" /><div className="sm mute">Stage {s.idx + 1} · {when(x.submittedAt)}</div></span><Chip c={x.status === "published" ? "done" : ""}>{x.status === "published" ? "Published" : "Under review"}</Chip></div>) : <p className="sm mute">Nothing yet.</p>}</section>
    </InspectorFrame>
  );
}
