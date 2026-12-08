"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { logTicketAction } from "@/app/actions";

type Person = { id: string; name: string; kind: string };
type Proj = { id: string; code: string; name: string; ownerId: string; contractorId: string | null };

/** Admin: log a case that came in by email, phone, WhatsApp, a visit or social media. */
export function LogCaseForm({ channels, categories, priorities, kinds, people, projects }: {
  channels: [string, string][]; categories: [string, string][]; priorities: [string, string][]; kinds: [string, string][]; people: Person[]; projects: Proj[];
}) {
  const [kind, setKind] = useState("owner"), [rid, setRid] = useState("");
  const list = people.filter((p) => p.kind === kind);
  const projs = kind === "owner" && rid ? projects.filter((p) => p.ownerId === rid) : kind === "contractor" && rid ? projects.filter((p) => p.contractorId === rid) : projects;
  return (
    <ActionForm action={logTicketAction}>
      <p className="sm mute">For a call, email, WhatsApp message, visit or social media post. If the requester has a SiteProof account they can follow it in the app.</p>
      <div className="grid2">
        <div className="field"><label htmlFor="lc-ch">Channel</label><select id="lc-ch" name="channel" defaultValue="phone">{channels.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label htmlFor="lc-kind">Who raised it?</label><select id="lc-kind" name="requesterKind" value={kind} onChange={(e) => { setKind(e.target.value); setRid(""); }}>{kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      {kind === "external" ? (
        <div className="grid2">
          <div className="field"><label htmlFor="lc-name">Name</label><input id="lc-name" name="name" /></div>
          <div className="field"><label htmlFor="lc-contact">Phone or email to reply to</label><input id="lc-contact" name="contact" /></div>
        </div>
      ) : (
        <div className="field"><label htmlFor="lc-rid">{kinds.find(([k]) => k === kind)?.[1]}</label><select id="lc-rid" name="requesterId" value={rid} onChange={(e) => setRid(e.target.value)}><option value="">Choose</option>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      )}
      <div className="grid2">
        <div className="field"><label htmlFor="lc-cat">Topic</label><select id="lc-cat" name="category" defaultValue=""><option value="">Choose a topic</option>{categories.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label htmlFor="lc-pri">Priority</label><select id="lc-pri" name="priority" defaultValue="normal">{priorities.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="lc-pid">Project (optional)</label><select id="lc-pid" name="projectId" defaultValue=""><option value="">Not about one project</option>{projs.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div>
      <div className="field"><label htmlFor="lc-sub">Subject</label><input id="lc-sub" name="subject" /></div>
      <div className="field"><label htmlFor="lc-body">What did they say?</label><textarea id="lc-body" name="body" /></div>
      <label className="check"><input type="checkbox" name="mine" /><span>Assign it to me</span></label>
      <Submit>Log the case</Submit>
    </ActionForm>
  );
}
