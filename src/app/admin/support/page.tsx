import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { LogCaseForm } from "@/components/LogCaseForm";
import { StatusChip, TicketThread } from "@/components/Support";
import { Chip, Pid, pidHref } from "@/components/ui";
import { adminReplyAction } from "@/app/actions";
import { TicketProps } from "@/components/TicketProps";
import { CATEGORIES, CHANNELS, PRIORITIES, REOPEN_DAYS, REQUESTER_KINDS, STATUSES, allTickets, isOpen, raisedHow, replyBy, ticketEmails, late, targets, ticketFor, ticketNo, type Category, type Ticket } from "@/domain/support";
import { requireAdmin } from "@/lib/adminGuard";
import { ADMIN_ROLES, can } from "@/lib/rbac";
import { allProjects } from "@/lib/queries";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support tickets" };

type Q = { st?: string; ch?: string; pri?: string; who?: string; q?: string; t?: string; log?: string };
const PRI_ORDER = Object.keys(PRIORITIES);

export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const a = await requireAdmin("support");
  const sp = await searchParams, F = { st: sp.st || "active", ch: sp.ch || "all", pri: sp.pri || "all", who: sp.who || "all", q: sp.q || "" };
  const [all, projects, people] = await Promise.all([
    allTickets(), allProjects(),
    db.select().from(schema.users).where(inArray(schema.users.kind, ["owner", "contractor", "inspector", "admin"])),
  ]);
  const admins = people.filter((u) => u.kind === "admin" && u.status === "active" && can(u.adminRole, "support"));
  const P = (id: string | null) => projects.find((p) => p.id === id);
  const terms = F.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (t: Ticket) => [ticketNo(t), t.subject, t.requesterName, t.requesterContact ?? "", t.requesterPhone ?? "", P(t.projectId)?.code ?? ""].join(" ").toLowerCase();
  const list = all.filter((t) => (F.st === "all" || (F.st === "active" ? isOpen(t) : t.status === F.st)) && (F.ch === "all" || t.channel === F.ch) && (F.pri === "all" || t.priority === F.pri)
    && (F.who === "all" || (F.who === "me" ? t.assigneeId === a.id : F.who === "none" ? !t.assigneeId : t.assigneeId === F.who)) && terms.every((w) => hay(t).includes(w)))
    .sort((x, y) => PRI_ORDER.indexOf(x.priority) - PRI_ORDER.indexOf(y.priority) || x.createdAt.getTime() - y.createdAt.getTime());
  const count = (k: string) => all.filter((t) => t.status === k).length, overdue = all.filter((t) => late(t).respond || late(t).resolve).length;
  const open = sp.t ? await ticketFor(a, sp.t) : null;
  const href = (o: Partial<Q>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...F, ...o })) if (v && !(k === "st" ? v === "active" : v === "all")) u.set(k, v);
    return `/admin/support?${u}#ticket`;
  };
  const sel = (k: keyof typeof F, label: string, opts: [string, string][]) => (
    <div className="field" style={{ margin: 0, flex: "1 1 150px" }}><label htmlFor={`f-${k}`}>{label}</label><select id={`f-${k}`} name={k} defaultValue={F[k]}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
  );
  return (
    <AdminShell a={a} title="Support tickets" current="/admin/support">
      <section className="card">
        <div className="row between"><h2>Support tickets</h2><Link className="btn act" href={sp.log ? "/admin/support" : "/admin/support?log=1"}>{sp.log ? "Cancel" : "Log a case from another channel"}</Link></div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", margin: "6px 0 12px" }}>
          {(["open", "progress", "waiting", "resolved"] as const).map((k) => <Chip key={k} c={k === "open" ? "act" : k === "waiting" ? "hold" : k === "resolved" ? "done" : ""}>{STATUSES[k]}: {count(k)}</Chip>)}
          {overdue ? <Chip c="hold">Past target: {overdue}</Chip> : null}
        </div>
        {sp.log ? <div className="card" style={{ background: "var(--bg)", marginBottom: 14 }}><h3 style={{ marginTop: 0 }}>Log a case from another channel</h3>
          <LogCaseForm channels={Object.entries(CHANNELS).filter(([k]) => k !== "platform" && k !== "web")} categories={Object.entries(CATEGORIES)} priorities={Object.entries(PRIORITIES).map(([k, [l]]) => [k, l])}
            kinds={Object.entries(REQUESTER_KINDS)} people={people.filter((u) => u.kind !== "admin" && u.status !== "disabled").map((u) => ({ id: u.id, name: u.name, kind: u.kind }))}
            projects={projects.map((p) => ({ id: p.id, code: p.code, name: p.name, ownerId: p.ownerId, contractorId: p.contractorId }))} /></div> : null}
        <form method="get" className="row" style={{ gap: 10, alignItems: "flex-end", margin: "10px 0 14px", flexWrap: "wrap" }}>
          <div className="field" style={{ margin: 0, flex: "2 1 220px" }}><label htmlFor="f-q">Search</label><input id="f-q" name="q" type="search" defaultValue={F.q} placeholder="Ticket number, name, contact or project ID" /></div>
          {sel("st", "Status", [["active", "Not resolved yet"], ["all", "All"], ...Object.entries(STATUSES)])}
          {sel("ch", "Channel", [["all", "All channels"], ...Object.entries(CHANNELS)])}
          {sel("pri", "Priority", [["all", "All priorities"], ...Object.entries(PRIORITIES).map(([k, [l]]) => [k, l] as [string, string])])}
          {sel("who", "Assigned to", [["all", "Anyone"], ["me", "Me"], ["none", "Nobody yet"], ...admins.filter((x) => x.id !== a.id).map((x) => [x.id, x.name] as [string, string])])}
          <button className="btn alt">Filter</button>
        </form>
        {list.length ? <div className="scroll"><table><thead><tr><th>Ticket</th><th>Requester</th><th>Channel</th><th>Priority</th><th>Status</th><th>Assigned</th><th>Target</th><th /></tr></thead><tbody>
          {list.map((t) => {
            const l = late(t), g = targets(t), as = people.find((u) => u.id === t.assigneeId);
            return (
              <tr key={t.id} className={open?.t.id === t.id ? "sel" : ""}>
                <td data-l="Ticket"><b>{t.subject}</b><div className="sm mute">{ticketNo(t)} · {CATEGORIES[t.category as Category] ?? t.category}{P(t.projectId) ? ` · ${P(t.projectId)!.code}` : ""}</div></td>
                <td data-l="Requester" className="sm">{t.requesterName}<div className="mute">{REQUESTER_KINDS[t.requesterKind as keyof typeof REQUESTER_KINDS]}</div></td>
                <td data-l="Channel" className="sm">{CHANNELS[t.channel]}</td>
                <td data-l="Priority"><Chip c={t.priority === "urgent" || t.priority === "high" ? "hold" : ""}>{PRIORITIES[t.priority][0]}</Chip></td>
                <td data-l="Status"><StatusChip t={t} /></td>
                <td data-l="Assigned" className="sm">{as ? as.name : <span className="bad">Nobody yet</span>}</td>
                <td data-l="Target" className="sm">{!isOpen(t) ? <span className="mute">Done</span> : l.respond ? <span className="bad">First reply overdue</span> : l.resolve ? <span className="bad">Resolution overdue</span> : !t.firstResponseAt ? `Reply by ${when(g.respond)}` : `Resolve by ${when(g.resolve)}`}</td>
                <td data-l=""><Link className="btn alt small" href={href({ t: t.id })}>Open</Link></td>
              </tr>
            );
          })}
        </tbody></table></div> : <p className="mute">No tickets match.</p>}
        <p className="sm mute" style={{ marginTop: 8 }}>Targets by priority. First reply: {Object.values(PRIORITIES).map(([l, r]) => `${l.toLowerCase()} ${r} h`).join(", ")}. Resolution: {Object.values(PRIORITIES).map(([l, , d]) => `${l.toLowerCase()} ${d < 48 ? d + " h" : d / 24 + " days"}`).join(", ")}. Resolved tickets close after {REOPEN_DAYS} days unless the requester replies.</p>
      </section>
      {open ? <TicketAdmin a={a} open={open} admins={admins} project={P(open.t.projectId)} people={people} emails={await ticketEmails(open.t)} /> : null}
    </AdminShell>
  );
}

function TicketAdmin({ a, open, admins, project, people, emails }: {
  a: { id: string }; open: NonNullable<Awaited<ReturnType<typeof ticketFor>>>; admins: { id: string; name: string; adminRole: string | null }[];
  project?: { id: string; code: string; name: string }; people: { id: string; name: string }[];
  emails: { id: string; to: string; subject: string | null; createdAt: Date }[] | null;
}) {
  const t = open.t, g = targets(t), l = late(t), logged = people.find((u) => u.id === t.loggedBy);
  return (
    <section className="card" id="ticket">
      <div className="row between"><h2 style={{ margin: 0 }}>{t.subject}</h2><StatusChip t={t} /></div>
      <p className="sm mute">{ticketNo(t)} · raised {when(t.createdAt)} {raisedHow(t)}{logged ? ` · logged by ${logged.name}` : ""}</p>
      <div className="kv"><span className="mute">Requester</span><span>{t.requesterName} · {REQUESTER_KINDS[t.requesterKind as keyof typeof REQUESTER_KINDS]}{t.requesterContact ? ` · ${t.requesterContact}` : ""}{t.requesterPhone ? ` · ${t.requesterPhone}` : ""}</span></div>
      {project ? <div className="kv"><span className="mute">Project</span><span><Pid code={project.code} href={pidHref("admin", project.id)} /> {project.name}</span></div> : null}
      <div className="kv"><span className="mute">Targets</span><span className="sm">First reply by {when(g.respond)}{t.firstResponseAt ? <span className="ok"> · replied {when(t.firstResponseAt)}</span> : l.respond ? <span className="bad"> · overdue</span> : null} · resolve by {when(g.resolve)}{t.resolvedAt ? <span className="ok"> · resolved {when(t.resolvedAt)}</span> : l.resolve ? <span className="bad"> · overdue</span> : null}</span></div>
      <TicketProps key={t.updatedAt.getTime()} id={t.id} assignee={t.assigneeId ?? ""} priority={t.priority} category={t.category} status={t.status}
        open={isOpen(t)} closed={t.status === "closed"} resolved={t.status === "resolved"} mine={t.assigneeId === a.id}
        admins={admins.map((x) => [x.id, `${x.name} · ${ADMIN_ROLES[x.adminRole as keyof typeof ADMIN_ROLES]?.title ?? ""}`])}
        priorities={Object.entries(PRIORITIES).map(([k, [lb]]) => [k, lb])} categories={Object.entries(CATEGORIES)}
        statuses={(["open", "progress", "waiting"] as const).map((k) => [k, STATUSES[k]])} />
      <h3 style={{ margin: "14px 0 0" }}>Conversation</h3>
      <TicketThread messages={open.messages} />
      <details className="sm" style={{ marginTop: 10 }}><summary>Automatic emails to the requester ({emails?.length ?? 0})</summary>
        {emails ? (emails.length ? <div className="list">{emails.map((m) => <div className="kv" key={m.id}><span>{m.subject}<div className="mute">to {m.to}</div></span><span className="mute num">{when(m.createdAt)}</span></div>)}</div> : <p className="mute">None yet.</p>)
          : <p className="mute">No email address on file, so no automatic emails are sent. Reply by {replyBy(t)}.</p>}
      </details>
      {t.status === "closed" ? <p className="sm mute" style={{ marginTop: 12 }}>Closed {when(t.closedAt)}. Reopen it to reply.</p> : (
        <ActionForm action={adminReplyAction} hidden={{ ticketId: t.id }}>
          <div className="field" style={{ marginTop: 12 }}><label htmlFor="tk-body">{t.requesterKind === "external" ? (emails ? `Reply to ${t.requesterName} (emailed to ${t.requesterContact} automatically)` : `Reply to ${t.requesterName}: send it by ${replyBy(t)} to ${t.requesterContact} and keep a copy here`) : `Reply to ${t.requesterName} (shown in the app and sent ${t.requesterKind === "inspector" ? "by push" : "by WhatsApp and email"})`}, or an internal note</label><textarea id="tk-body" name="body" /></div>
          <label className="check"><input type="checkbox" name="internal" /><span>Internal note (only admins see it)</span></label>
          <div className="row">
            <Submit name="op" value="reply">Send</Submit>
            {t.status !== "waiting" && t.status !== "resolved" ? <Submit cls="alt" name="op" value="wait">Send and wait for the requester</Submit> : null}
            {t.status !== "resolved" ? <Submit cls="alt" name="op" value="resolve">Resolve with this reply</Submit> : null}
          </div>
          {t.status === "resolved" ? <p className="sm mute">Resolved {when(t.resolvedAt)}. It closes automatically after {REOPEN_DAYS} days unless the requester replies.</p> : null}
        </ActionForm>
      )}
    </section>
  );
}
