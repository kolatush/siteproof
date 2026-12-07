"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { updateTicketAction } from "@/app/actions";

type Opt = [string, string];
/** Assignee, priority, topic and status of a ticket. Controlled selects, so they keep the saved values after React resets the form. */
export function TicketProps({ id, assignee, priority, category, status, open, closed, resolved, mine, admins, priorities, categories, statuses }: {
  id: string; assignee: string; priority: string; category: string; status: string; open: boolean; closed: boolean; resolved: boolean; mine: boolean;
  admins: Opt[]; priorities: Opt[]; categories: Opt[]; statuses: Opt[];
}) {
  const [v, setV] = useState({ assignee, priority, category, status });
  const sel = (k: keyof typeof v, label: string, opts: Opt[], flex: string, extra?: Opt) => (
    <div className="field" style={{ margin: 0, flex }}><label htmlFor={`tk-${k}`}>{label}</label>
      <select id={`tk-${k}`} name={k === "assignee" ? "assigneeId" : k} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })}>
        {extra ? <option value={extra[0]}>{extra[1]}</option> : null}{opts.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select></div>
  );
  return (
    <ActionForm action={updateTicketAction} hidden={{ ticketId: id }}>
      <div className="row" style={{ gap: 10, alignItems: "flex-end", flexWrap: "wrap", margin: "10px 0" }}>
        {sel("assignee", "Assigned to", admins, "1 1 180px", ["", "Nobody yet"])}
        {sel("priority", "Priority", priorities, "1 1 140px")}
        {sel("category", "Topic", categories, "1 1 190px")}
        {open ? sel("status", "Status", statuses, "1 1 190px") : null}
        <Submit cls="alt" name="op" value="save">Save changes</Submit>
        {!mine ? <Submit cls="alt" name="op" value="mine">Assign to me</Submit> : null}
        {closed ? <Submit cls="alt" name="op" value="reopen">Reopen</Submit> : resolved ? <Submit cls="alt" name="op" value="close">Close now</Submit> : null}
      </div>
    </ActionForm>
  );
}
