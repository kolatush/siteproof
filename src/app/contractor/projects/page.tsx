import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ContractorShell } from "@/components/ContractorShell";
import { Chip, Clip, Due, Pid, pidHref, SCHED, cStage } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { fundedAt, projectsForContractor, stagesFor } from "@/lib/queries";
import { when } from "@/lib/format";

export const metadata = { title: "My projects" };

export default async function Page() {
  const c = await requireUser("contractor");
  const ps = (await projectsForContractor(c.id)).filter((p) => p.status === "active" || p.status === "complete");
  const ss = await stagesFor(ps.map((p) => p.id));
  const fat = await fundedAt(ps.map((p) => p.id));
  const owners = ps.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ps.map((p) => p.ownerId))) : [];
  return (
    <ContractorShell title="My projects" current="/contractor/projects">
      <section className="card">{ps.length ? <div className="scroll"><table className="stack list"><thead><tr><th>Project ID</th><th>Project</th><th>Owner</th><th>Due</th><th title="Stages paid">Paid</th><th>Current stage</th><th>Status</th><th /></tr></thead><tbody>
        {ps.map((p) => {
          const mine = ss.filter((s) => s.projectId === p.id).sort((a, b) => a.idx - b.idx), cur = mine.find((s) => s.status !== "paid");
          return (
            <tr key={p.id}>
              <td data-l="Project ID"><Pid code={p.code} href={pidHref("contractor", p.id)} /></td>
              <td data-l="Project" className="g"><Clip t={p.name} /></td>
              <td data-l="Owner" className="g"><Clip t={owners.find((o) => o.id === p.ownerId)?.name} /></td>
              <td data-l="Due" className="sm num">{p.scheduleStatus === "approved" && p.endDate ? <Due end={p.endDate} done={p.status === "complete"} label="" /> : p.scheduleStatus === "submitted" || p.paymentModel === "advance" ? <Chip c={SCHED[p.scheduleStatus][1]}>{SCHED[p.scheduleStatus][0]}</Chip> : <Link className="btn act small" href={`/contractor/dates?p=${p.id}`}>Set dates</Link>}</td>
              <td data-l="Stages paid" className="num">{mine.filter((s) => s.status === "paid").length}/{mine.length}</td>
              <td data-l="Current stage" className="g">{cur ? <Clip t={`${cur.idx + 1}. ${cur.name}`} /> : "Complete"}</td>
              <td data-l="Status">{cur ? <span title={cur.status === "funded" && fat.get(cur.id) ? `Funded ${when(fat.get(cur.id))}` : undefined}><Chip c={cStage(cur)[1]}>{cStage(cur)[0]}</Chip></span> : null}</td>
              <td><Link className="btn alt small rowgo" href={`/contractor/projects/${p.id}`}>Open</Link></td>
            </tr>
          );
        })}
      </tbody></table></div> : <p className="mute">No projects yet. You&apos;ll see a project here once you accept an invite.</p>}</section>
    </ContractorShell>
  );
}
