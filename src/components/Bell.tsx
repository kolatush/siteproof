import Link from "next/link";
import { dueList } from "@/domain/reports";
import { DUE_SOON_DAYS } from "@/lib/config";
import { notesFor } from "@/lib/queries";
import { when } from "@/lib/format";
import { BellPop } from "./BellPop";
import { Due, Pid, pidHref } from "./ui";

/** Alert bell: due dates and the latest alerts in a dropdown, instead of a banner on the page. */
export async function Bell({ userId, projectIds, who, allHref }: { userId: string; projectIds: string[]; who: "owner" | "contractor" | "admin"; allHref?: string }) {
  const [items, notes] = await Promise.all([dueList(projectIds), notesFor(userId, 5)]);
  const fresh = notes.filter((n) => Date.now() - n.createdAt.getTime() < 3 * 86_400_000).length;
  const msg = { contractor: "Finish on time, or agree new dates with the owner before the due date.", owner: "Your contractor has been reminded about these dates.", admin: `Stages and projects due within ${DUE_SOON_DAYS} days or overdue.` }[who];
  return (
    <BellPop count={items.length + fresh}>
      <div className="row between"><h3>Due within {DUE_SOON_DAYS} days</h3>{items.length ? <span className="chip soon">{items.length} flagged</span> : null}</div>
      {items.length ? <>
        <p className="sm mute">{msg}</p>
        {items.map((x) => (
          <div className="kv" key={x.project.id + (x.stage?.id ?? "")}>
            <span><Pid code={x.project.code} href={pidHref(who, x.project.id)} /> {x.project.name}<div className="sm mute">{x.stage ? `Stage ${x.stage.idx + 1}: ${x.stage.name}` : "Whole project"}</div></span>
            <Due end={x.end} />
          </div>
        ))}
      </> : <p className="sm mute">Nothing due soon.</p>}
      <h3 style={{ marginTop: 14 }}>Recent alerts</h3>
      {notes.length ? notes.map((n) => <div className="bellnote" key={n.id}><span className="sm mute">{n.channels.join(" + ")} · {when(n.createdAt)}</span><div className="sm">{n.text}</div></div>) : <p className="sm mute">No alerts yet.</p>}
      {allHref ? <Link className="btn alt" href={allHref} style={{ marginTop: 10, width: "100%" }}>All alerts</Link> : null}
    </BellPop>
  );
}
