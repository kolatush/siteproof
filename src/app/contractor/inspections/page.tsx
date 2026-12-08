import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import Link from "next/link";
import { ContractorShell } from "@/components/ContractorShell";
import { Chip, Clip, Pid, pidHref } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { projectsForContractor, stagesFor } from "@/lib/queries";
import { when } from "@/lib/format";

export const metadata = { title: "Inspections" };

export default async function Page() {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.status === "active" || p.status === "complete");
  const ss = await stagesFor(ps.map((p) => p.id));
  const xs = ps.length ? (await db.select().from(schema.inspections).where(inArray(schema.inspections.projectId, ps.map((p) => p.id)))).filter((x) => x.kind !== "owner_spot" && (x.kind !== "spot" || x.status === "published")).sort((a, b) => b.assignedAt.getTime() - a.assignedAt.getTime()) : [];
  return (
    <ContractorShell title="Inspections" current="/contractor/inspections">
      <section className="card"><h2>Inspections on your sites</h2><p className="sm mute">SiteProof assigns inspectors within 72 hours of your request. Spot-checks are unannounced, so they appear here only after they&apos;re published.</p>
        {xs.length ? <div className="scroll"><table className="stack list"><thead><tr><th>Project</th><th>Stage</th><th>Status</th><th>Date</th><th /></tr></thead><tbody>
          {xs.map((x) => { const p = ps.find((v) => v.id === x.projectId)!, s = ss.find((v) => v.id === x.stageId); return (
            <tr key={x.id}><td data-l="Project"><Pid code={p.code} href={pidHref("contractor", p.id)} /></td><td data-l="Stage" className="g"><Clip t={`${s ? `${s.idx + 1}. ${s.name}` : ""}${x.kind === "reinspect" ? " · Re-inspection" : ""}`} /></td>
              <td data-l="Status">{x.status === "published" ? <Chip c="done">Report published</Chip> : x.status === "submitted" ? <Chip>With SiteProof</Chip> : x.status === "aborted" ? <Chip c="hold">Visit aborted</Chip> : <Chip c="act">Inspector visiting</Chip>}</td>
              <td data-l="Date" className="sm">{when(x.publishedAt ?? x.submittedAt ?? x.assignedAt)}</td>
              <td data-l="">{x.status === "published" && s ? <Link className="btn alt small rowgo" href={`/contractor/projects/${p.id}#s${s.idx + 1}`}>Report</Link> : null}</td></tr>); })}
        </tbody></table></div> : <p className="mute">No inspections yet. Request one from a funded stage when the work is done.</p>}
      </section>
    </ContractorShell>
  );
}
