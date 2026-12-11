"use client";
/* Public site: a visitor without an account sends a support request, and checks a ticket by number and email. */
import { useState, type ReactNode } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { publicTicketAction, publicTicketStatusAction } from "@/app/actions";
import { Turnstile } from "./Turnstile";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/* The contact cards, with "Submit support ticket" opening the request form below them. */
export function ContactSupport({ categories, children }: { categories: [string, string][]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = () => {
    setOpen(true);
    setTimeout(() => { document.getElementById("pubsup")?.scrollIntoView({ behavior: "smooth", block: "start" }); document.getElementById("pt-name")?.focus({ preventScroll: true }); }, 40);
  };
  return (
    <>
      <div className="contactrow">
        {children}
        <button type="button" className={`contactcard${open ? " on" : ""}`} aria-expanded={open} aria-controls="pubsup" onClick={show}>
          <span className="ci" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z" /><path d="M14 5v14" strokeDasharray="2 2" /></svg></span>
          <span><small>Need help?</small><b>Submit support ticket</b></span>
        </button>
      </div>
      {open ? <PublicSupport categories={categories} /> : null}
    </>
  );
}

export function PublicSupport({ categories }: { categories: [string, string][] }) {
  const [round, setRound] = useState(0); // remounts the form for "Send another request"
  const [q, setQ] = useState({ no: "", email: "" }); // kept after each check, so a typo can be fixed without retyping
  return (
    <div className="pubsup" id="pubsup">
      <ActionForm key={round} action={publicTicketAction} className="card" render={(st) => st?.data ? (
        <div role="status">
          {st.data.no ? <>
            <h3>Thanks{st.data.name ? `, ${st.data.name}` : ""}. Your ticket is {st.data.no}.</h3>
            <p className="sm">A support person will reply to <b>{st.data.email}</b> within {st.data.hours} hours. Keep the ticket number: you can use it to check the status here.</p>
          </> : <h3>Thanks. We&apos;ve got your request.</h3>}
          <button type="button" className="btn alt" onClick={() => setRound((n) => n + 1)}>Send another request</button>
        </div>
      ) : (
        <>
          <h3>Send us a support request</h3>
          <p className="sm mute">No account needed. We&apos;ll give you a ticket number and reply by email.</p>
          <div className="two">
            <div className="field"><label htmlFor="pt-name">Your name</label><input id="pt-name" name="name" required minLength={2} maxLength={120} autoComplete="name" /></div>
            <div className="field"><label htmlFor="pt-email">Email</label><input id="pt-email" name="email" type="email" required maxLength={200} autoComplete="email" /></div>
          </div>
          <div className="two">
            <div className="field"><label htmlFor="pt-phone">Phone or WhatsApp (optional)</label><input id="pt-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" /></div>
            <div className="field"><label htmlFor="pt-cat">What is it about?</label><select id="pt-cat" name="category" required defaultValue=""><option value="" disabled>Choose one</option>{categories.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
          <div className="field"><label htmlFor="pt-subject">Subject</label><input id="pt-subject" name="subject" required minLength={4} maxLength={160} /></div>
          <div className="field"><label htmlFor="pt-body">How can we help?</label><textarea id="pt-body" name="body" required minLength={10} maxLength={4000} /></div>
          <div className="hp" aria-hidden="true"><label htmlFor="pt-website">Leave this empty</label><input id="pt-website" name="website" tabIndex={-1} autoComplete="off" /></div>
          <Turnstile action="contact" reset={st} />
          <Submit>Send request</Submit>
        </>
      )} />
      <ActionForm action={publicTicketStatusAction} className="card" render={(st) => (
        <>
          <h3>Check a ticket</h3>
          <div className="two">
            <div className="field"><label htmlFor="pq-no">Ticket number</label><input id="pq-no" name="no" required placeholder="TKT-0001" value={q.no} onChange={(e) => setQ({ ...q, no: e.target.value })} /></div>
            <div className="field"><label htmlFor="pq-email">Email you used</label><input id="pq-email" name="email" type="email" required autoComplete="email" value={q.email} onChange={(e) => setQ({ ...q, email: e.target.value })} /></div>
          </div>
          <Submit cls="alt">Check status</Submit>
          {st?.data ? (
            <div className="pubres" role="status">
              <p><b>{st.data.no}</b> · {st.data.subject} · <b>{st.data.status}</b></p>
              <p className="sm mute">Sent {when(st.data.sent)}</p>
              {st.data.reply ? <p className="sm"><b>Latest reply from SiteProof:</b> {st.data.reply}</p> : <p className="sm mute">No reply yet. We&apos;ll email you as soon as someone picks it up.</p>}
            </div>
          ) : null}
        </>
      )} />
    </div>
  );
}
