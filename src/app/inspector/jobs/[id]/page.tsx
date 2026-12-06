import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { InspectorFrame } from "@/components/InspectorFrame";
import { ReportForm } from "@/components/ReportForm";
import { MapView } from "@/components/MapView";
import { Due } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { fd, when } from "@/lib/format";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const i = await requireUser("inspector");
  const [x] = await db.select().from(schema.inspections).where(eq(schema.inspections.id, (await params).id));
  if (!x || x.inspectorId !== i.id) notFound();
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, x.projectId));
  const [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, x.stageId));
  const [spot] = x.spotId ? await db.select().from(schema.spotChecks).where(eq(schema.spotChecks.id, x.spotId)) : [];
  return (
    <InspectorFrame>
      <p><Link href="/inspector">← All visits</Link></p>
      <section className="card">
        <h2>{p.name}</h2>
        <p className="sm mute">{p.address}{p.lat != null ? ` · site ${p.lat.toFixed(5)}, ${p.lng?.toFixed(5)}` : ""}</p>
        {p.lat != null && p.lng != null ? <>
          <MapView className="small" pin={{ lat: p.lat, lng: p.lng }} radius={p.geoRadiusM} live label="Map of the site pin, the capture limit and your position" />
          <p className="sm"><a href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`} target="_blank" rel="noopener">Directions to the site pin</a> · take every photo within {p.geoRadiusM} m of the pin. The blue dot is you.</p>
        </> : null}
        {x.kind === "owner_spot" ? <div className="alert err"><b>Unannounced spot-check requested by the owner.</b> What to check: {spot?.description}. The contractor hasn&apos;t been told.</div> : null}
        <p className="sm"><b>Stage {s.idx + 1}: {s.name}</b></p>
        <p className="sm"><b>Complete means:</b> {s.completeMeans}</p>
        {s.plannedStart ? <p className="sm"><b>Planned for this stage:</b> {fd(s.plannedStart)} – {fd(s.plannedEnd)}</p> : null}
        {p.scheduleStatus === "approved" ? <p><Due end={s.plannedEnd} done={s.status === "paid"} /></p> : null}
        <p className="sm">Visit by <b>{when(x.deadline)}</b>. Don't discuss your findings with the contractor on site.</p>
      </section>
      <section className="card"><h2>Your report</h2>{x.status === "assigned" ? <ReportForm inspectionId={x.id} radius={p.geoRadiusM} pin={p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null} /> : <p className="ok">Submitted {when(x.submittedAt)}.</p>}</section>
    </InspectorFrame>
  );
}
