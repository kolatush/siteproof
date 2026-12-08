import Link from "next/link";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { dueList } from "@/domain/reports";
import { DUE_SOON_DAYS } from "@/lib/config";
import { notesFor } from "@/lib/queries";
import { when } from "@/lib/format";
import { BellPop } from "./BellPop";
import { Due, Pid, pidHref } from "./ui";
import { noteTarget, type Proj } from "@/lib/bellLinks";

/** Alert bell: due dates and the latest alerts in a dropdown. The counter shows unread alerts and clears when the
 *  bell is opened (they count as read). Every alert is a link to what it is about. */
export async function Bell({ userId, projectIds, who, allHref }: { userId: string; projectIds: string[]; who: "owner" | "contractor" | "admin"; allHref?: string }) {
  const [items, notes, [{ unread }], projs] = await Promise.all([
    dueList(projectIds),
    notesFor(userId, 5),
    db.select({ unread: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt))),
    projectIds.length ? db.select({ id: schema.projects.id, code: schema.projects.code, name: schema.projects.name }).from(schema.projects).where(inArray(schema.projects.id, projectIds)) : Promise.resolve([] as Proj[]),
  ]);
  const msg = { contractor: "Finish on time, or agree new dates with the owner before the due date.", owner: "Your contractor has been reminded about these dates.", admin: `Stages and projects due within ${DUE_SOON_DAYS} days or overdue.` }[who];
  return (
    <BellPop count={unread}>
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
      {notes.length ? notes.map((n) => {
        const t = noteTarget(n, who, projs, allHref);
        return (
          <Link key={n.id} href={t.href} className={`note bellnote bellgo sm${n.readAt ? "" : " unread"}`}>
            {n.title ? <b className="nt">{n.readAt ? null : <span className="newdot">New </span>}{n.title}</b> : n.readAt ? null : <b className="nt newdot">New</b>}
            <div>{n.text}</div>
            <div className="meta">{n.channels.join(" + ")} · {when(n.createdAt)}</div>
            <div className="bellwhere">{t.label} ›</div>
          </Link>
        );
      }) : <p className="sm mute">No alerts yet.</p>}
      {allHref ? <Link className="btn alt" href={allHref} style={{ marginTop: 10, width: "100%" }}>All alerts</Link> : null}
    </BellPop>
  );
}
