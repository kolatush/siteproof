import { dueList } from "@/domain/reports";
import { DUE_SOON_DAYS } from "@/lib/config";
import { Due, Pid, pidHref } from "./ui";

export async function DueCard({ projectIds, who }: { projectIds: string[]; who: "owner" | "contractor" | "admin" }) {
  const items = await dueList(projectIds);
  if (!items.length) return null;
  const msg = { contractor: "These dates are close or have passed. Finish on time, or agree new dates with the owner before the due date.", owner: "Your contractor has been reminded about these dates.", admin: "Stages and projects due within 10 days or already overdue." }[who];
  return (
    <section className="card duecard">
      <div className="row between"><h2>Due within {DUE_SOON_DAYS} days</h2><span className="chip soon">{items.length} flagged</span></div>
      <p className="sm mute">{msg}</p>
      {items.map((x) => (
        <div className="kv" key={x.project.id + (x.stage?.id ?? "")}>
          <span><Pid code={x.project.code} href={pidHref(who, x.project.id)} /> {x.project.name}<div className="sm mute">{x.stage ? `Stage ${x.stage.idx + 1}: ${x.stage.name}` : "Whole project"}</div></span>
          <Due end={x.end} />
        </div>
      ))}
    </section>
  );
}
