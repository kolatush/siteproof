import { notFound } from "next/navigation";
import { DEMO } from "@/lib/demo";
import { APP_ENV } from "@/lib/env";
import { emailHtml, inAppText, pushText, whatsappText } from "@/lib/notices/render";
import { SAMPLES } from "@/lib/notices/samples";
import { whatsappTemplates } from "@/lib/notices/whatsapp";

export const metadata = { title: "Notification designs" };
export const dynamic = "force-dynamic";

/* Test sites only: every notification SiteProof sends, as each channel shows it. The words live in src/lib/notices/catalog.ts. */
export default function Page() {
  if (!DEMO && APP_ENV === "production") notFound();
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const groups = [...new Set(SAMPLES.map((s) => s.group))];
  const wa = whatsappTemplates(appUrl);
  return (
    <div className="wrap ntf" style={{ maxWidth: 1180 }}>
      <style>{CSS}</style>
      <h1 style={{ marginBottom: 6 }}>Notification designs</h1>
      <p className="mute">Every email, WhatsApp, push and in-app alert SiteProof sends, with example details. Emails come from info@siteproofsolutions.com. WhatsApp messages are ready as templates for when WhatsApp is connected.</p>
      <nav className="row" style={{ gap: 8, flexWrap: "wrap", margin: "10px 0 18px" }}>{groups.map((g) => <a key={g} className="chip" href={`#${g.replace(/\W+/g, "-")}`}>{g}</a>)}<a className="chip" href="#wa-templates">WhatsApp templates</a></nav>
      {groups.map((g) => (
        <section key={g} id={g.replace(/\W+/g, "-")}>
          <h2>{g}</h2>
          {SAMPLES.filter((s) => s.group === g).map((s) => {
            const push = pushText(s.notice), ia = inAppText(s.notice);
            return (
              <article className="card ntf-item" key={s.key}>
                <div className="ntf-head"><b>{s.notice.title}</b><span className="sm mute">To {s.who} · {s.when}</span><span>{s.channels.map((c) => <span key={c} className="chip">{c}</span>)}</span></div>
                <div className="ntf-grid">
                  {s.channels.includes("Email") ? <div><div className="ntf-lbl">Email · {s.notice.subject}</div><iframe title={s.notice.subject} srcDoc={emailHtml(s.notice, { appUrl, year: 2026 })} sandbox="" className="ntf-mail" /></div> : null}
                  <div className="ntf-side">
                    {s.channels.includes("WhatsApp") ? <div><div className="ntf-lbl">WhatsApp</div><div className="ntf-wa">{waFormat(whatsappText({ ...s.notice, greet: undefined }, { appUrl }))}</div></div> : null}
                    {s.channels.includes("Push") ? <div><div className="ntf-lbl">Push</div><div className="ntf-push"><img src="/siteproof-app-icon-192.png" alt="" width={34} height={34} /><span><b>{push.title}</b><br />{push.body}</span></div></div> : null}
                    {s.channels.includes("In-app") ? <div><div className="ntf-lbl">In-app alert</div><div className="note"><b className="nt">{ia.title}</b><div>{ia.text}</div><div className="meta">{s.channels.filter((c) => c !== "In-app").join(" + ")} · just now</div></div></div> : null}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      ))}
      <section id="wa-templates" className="card">
        <h2>WhatsApp templates ({wa.length})</h2>
        <p className="sm mute">WhatsApp only lets a business start a chat with a template Meta has approved. Submit these when the WhatsApp Business account is connected. Category: Utility. Language: English (UK).</p>
        <div className="scroll"><table className="stack"><thead><tr><th>Name</th><th>Header</th><th>Body</th><th>Example values</th></tr></thead><tbody>
          {wa.map((t) => <tr key={t.name}><td data-l="Name" className="sm"><code>{t.name}</code></td><td data-l="Header">{t.header}</td><td data-l="Body" className="sm" style={{ whiteSpace: "pre-wrap" }}>{t.body}</td><td data-l="Examples" className="sm mute">{[...t.headerExamples, ...t.bodyExamples].join(" · ")}</td></tr>)}
        </tbody></table></div>
      </section>
    </div>
  );
}

/** Show WhatsApp's *bold* and _italic_ the way the app does. */
const waFormat = (t: string) => t.split(/(\*[^*\n]+\*|_[^_\n]+_)/).map((x, i) =>
  /^\*.+\*$/.test(x) ? <b key={i}>{x.slice(1, -1)}</b> : /^_.+_$/.test(x) ? <i key={i}>{x.slice(1, -1)}</i> : x);

const CSS = `
.ntf h2{margin:26px 0 10px}
.ntf-item{margin-bottom:16px}
.ntf-head{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin-bottom:12px}
.ntf-head .chip{margin-right:4px}
.ntf-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:18px;align-items:start}
.ntf-grid>.ntf-side:only-child{grid-column:1/-1}
@media (max-width:860px){.ntf-grid{grid-template-columns:1fr}}
.ntf-lbl{font-size:.75rem;font-weight:600;color:var(--mute);text-transform:uppercase;letter-spacing:.04em;margin:0 0 6px}
.ntf-mail{width:100%;height:560px;border:1px solid var(--line);border-radius:12px;background:#f4f3ec}
.ntf-side{display:grid;gap:16px}
.ntf-wa{background:#e7f8dc;color:#111b21;border-radius:10px 10px 10px 2px;padding:10px 12px;font-size:.88rem;line-height:1.45;white-space:pre-wrap;box-shadow:0 1px 1px rgba(0,0,0,.08);max-width:420px}
.ntf-push{display:flex;gap:10px;align-items:flex-start;background:rgba(245,245,247,.95);color:#111;border-radius:16px;padding:10px 12px;font-size:.85rem;line-height:1.35;box-shadow:0 4px 18px rgba(0,0,0,.12);max-width:420px}
.ntf-push img{border-radius:8px;flex:none}
`;
