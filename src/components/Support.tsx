import Link from "next/link";
import { ActionForm, Submit } from "./ActionForm";
import { Chip } from "./ui";
import { raiseTicketAction, requesterReplyAction } from "@/app/actions";
import { CATEGORIES, CHANNELS, PRIORITIES, REOPEN_DAYS, STATUSES, ticketNo, type Category, type Ticket, type TicketMessage } from "@/domain/support";
import { when } from "@/lib/format";

export const STATUS_CHIP: Record<string, string> = { open: "act", progress: "", waiting: "hold", resolved: "done", closed: "" };
export const StatusChip = ({ t }: { t: Pick<Ticket, "status"> }) => <Chip c={STATUS_CHIP[t.status]}>{STATUSES[t.status]}</Chip>;
const how = (t: Ticket) => (t.channel === "platform" ? "in the SiteProof app" : `by ${CHANNELS[t.channel].toLowerCase()}`);

/** The conversation on a ticket. Internal notes only reach this when an admin is looking. */
export function TicketThread({ messages }: { messages: TicketMessage[] }) {
  return (
    <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
      {messages.map((m) => (
        <div key={m.id} className="card" style={{
          padding: "10px 12px", margin: 0, boxShadow: m.kind === "system" ? "none" : undefined,
          background: m.kind === "system" ? "transparent" : m.kind === "internal" ? "var(--soonbg)" : m.fromRequester ? "var(--bg)" : "var(--sea)",
          border: m.kind === "system" ? "1px dashed var(--line)" : undefined, borderLeft: m.kind === "internal" ? "4px solid #c98a12" : undefined,
        }}>
          <div className="sm"><b>{m.kind === "system" ? "SiteProof" : m.authorLabel}</b> <span className="mute">· {when(m.createdAt)}{m.kind === "internal" ? " · internal note, not shown to the requester" : ""}{m.via ? ` · sent by ${m.via}` : ""}</span></div>
          <div className={m.kind === "system" ? "sm mute" : ""} style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{m.body}</div>
        </div>
      ))}
    </div>
  );
}

/** Owners, contractors and inspectors: raise a ticket, follow their tickets (including ones SiteProof logged for them), reply, reopen. */
export function RequesterSupport({ base, tickets, open, projects, push }: {
  base: string; tickets: Ticket[]; open: { t: Ticket; messages: TicketMessage[] } | null; projects: { id: string; code: string; name: string }[]; push?: boolean;
}) {
  if (open) {
    const t = open.t;
    return (
      <>
        <p><Link href={base}>← My tickets</Link></p>
        <section className="card">
          <div className="row between"><h2 style={{ margin: 0 }}>{t.subject}</h2><StatusChip t={t} /></div>
          <p className="sm mute">{ticketNo(t)} · {CATEGORIES[t.category as Category] ?? t.category} · raised {when(t.createdAt)} {how(t)}{t.projectId ? ` · ${projects.find((p) => p.id === t.projectId)?.code ?? ""}` : ""}</p>
          <TicketThread messages={open.messages} />
          {t.status === "closed" ? <p className="sm mute" style={{ marginTop: 12 }}>This ticket is closed. Raise a new ticket if you need more help.</p> : (
            <ActionForm action={requesterReplyAction} hidden={{ ticketId: t.id }}>
              <div className="field" style={{ marginTop: 12 }}><label htmlFor="tk-reply">{t.status === "resolved" ? "Not fixed? Reply to reopen it" : "Reply"}</label><textarea id="tk-reply" name="body" /></div>
              <div className="row"><Submit name="op" value="reply">{t.status === "resolved" ? "Reply and reopen" : "Send reply"}</Submit>{t.status === "resolved" ? <Submit cls="alt" name="op" value="close">Yes, it&apos;s sorted: close the ticket</Submit> : null}</div>
              {t.status === "resolved" ? <p className="sm mute">Resolved {when(t.resolvedAt)}. It closes automatically after {REOPEN_DAYS} days unless you reply.</p> : null}
            </ActionForm>
          )}
        </section>
      </>
    );
  }
  return (
    <>
      <section className="card"><h2>Contact SiteProof support</h2>
        <p className="sm mute">Tell us what&apos;s wrong and we&apos;ll reply here{push ? " and by push notification" : " and by WhatsApp and email"}. You can also call, email or WhatsApp us; we log those cases here too, so you can follow them in one place.</p>
        <ActionForm action={raiseTicketAction}>
          <div className="field"><label htmlFor="tk-sub">Subject</label><input id="tk-sub" name="subject" placeholder="For example: stage 3 funding not showing" /></div>
          <div className="grid2">
            <div className="field"><label htmlFor="tk-cat">What is it about?</label><select id="tk-cat" name="category" defaultValue=""><option value="">Choose a topic</option>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="field"><label htmlFor="tk-pri">How urgent?</label><select id="tk-pri" name="priority" defaultValue="normal">{Object.entries(PRIORITIES).map(([k, [l, r]]) => <option key={k} value={k}>{l} (reply within {r} h)</option>)}</select></div>
          </div>
          {projects.length ? <div className="field"><label htmlFor="tk-pid">Project (optional)</label><select id="tk-pid" name="projectId" defaultValue=""><option value="">Not about one project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div> : null}
          <div className="field"><label htmlFor="tk-body">Describe the problem</label><textarea id="tk-body" name="body" /></div>
          <Submit>Send to SiteProof support</Submit>
        </ActionForm>
      </section>
      <section className="card"><h2>My tickets</h2>
        {tickets.length ? tickets.map((t) => (
          <div className="kv" key={t.id}><span><b>{t.subject}</b><div className="sm mute">{ticketNo(t)} · {CATEGORIES[t.category as Category] ?? t.category} · {CHANNELS[t.channel]} · {when(t.createdAt)}</div></span>
            <span className="row" style={{ gap: 8 }}><StatusChip t={t} /><Link className="btn alt small" href={`${base}?t=${t.id}`}>Open</Link></span></div>
        )) : <p className="sm mute">No tickets yet.</p>}
      </section>
    </>
  );
}
