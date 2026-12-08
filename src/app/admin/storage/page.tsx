import { desc, isNull, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip, Clip, Pid, pidHref } from "@/components/ui";
import { connectArchiveAction, copyArchiveAction, disconnectArchiveAction, saveArchiveAction } from "@/app/actions";
import { ARCHIVE_FOLDERS, archiveBase, archiveItems, projectFolder, storageSettings } from "@/domain/agreements";
import { requireAdmin } from "@/lib/adminGuard";
import { archiveMode } from "@/lib/services";
import { allProjects } from "@/lib/queries";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Document storage" };

/* Super admin: the external archive (Google Drive) for every project's agreements, reports, photos and payment records. */
export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const a = await requireAdmin("storage");
  const open = (await searchParams).p;
  const [s, ps, copied, gone] = await Promise.all([storageSettings(), allProjects(), db.select().from(schema.archiveFiles),
    db.select({ key: schema.uploads.key, size: schema.uploads.size }).from(schema.uploads).where(isNull(schema.uploads.data))]);
  const only = new Set(gone.map((g) => g.key)), freed = gone.reduce((t, g) => t + (g.size ?? 0), 0);
  const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
  const driveLink = (ref: string | null) => (ref && !ref.startsWith("GD-F-") ? `https://drive.google.com/file/d/${ref}/view` : null);
  const mode = archiveMode(), emailLive = process.env.EMAIL_PROVIDER === "gmail" && !!process.env.SMTP_USER && !!process.env.SMTP_PASS;
  const on = s.provider === "gdrive", done = new Map(copied.map((f) => [f.itemKey, f]));
  const rows = await Promise.all(ps.map(async (p) => { const items = (await archiveItems(p)).filter((x) => s.folders.includes(x.folder)); return { p, items, n: items.filter((x) => done.has(x.key)).length }; }));
  const total = rows.reduce((t, r) => t + r.items.length, 0), have = rows.reduce((t, r) => t + r.n, 0), sel = rows.find((r) => r.p.id === open);
  const mails = await db.select().from(schema.outbox).where(like(schema.outbox.subject, "%project agreement%")).orderBy(desc(schema.outbox.createdAt)).limit(8);
  const example = ps[0] ?? { code: "SP-LAG-2026-0001", name: "Project name" };
  const tree = [s.space === "shared" ? s.spaceName : "My Drive", `└ ${s.root}`, `  └ ${projectFolder(s, example)}`,
    ...ARCHIVE_FOLDERS.filter(([k]) => s.folders.includes(k)).map(([, l], i, arr) => `    ${i === arr.length - 1 ? "└" : "├"} ${l}`)].join("\n");
  return (
    <AdminShell a={a} title="Document storage" current="/admin/storage">
      <section className="card">
        <div className="row between" style={{ alignItems: "flex-start" }}>
          <div><h2>External archive</h2><p className="sm mute" style={{ margin: 0 }}>A copy of every project&apos;s agreements, inspection reports, photos and payment records, in one folder per project. {s.offload ? "Agreements, reports and receipts are rebuilt by SiteProof whenever needed. Photos and videos are kept only in Drive once copied, and SiteProof opens them from there." : "SiteProof keeps its own copy as well."}</p></div>
          <Chip c={on ? "done" : "todo"}>{on ? (mode.live ? "Connected" : "Connected (simulated)") : "Not connected"}</Chip>
        </div>
        {on ? (
          <>
            <div className="kv" style={{ marginTop: 10 }}><span>Google Drive</span><span className="sm">{s.account} · {s.space === "shared" ? `Shared drive "${s.spaceName}"` : "My Drive"}</span></div>
            <div className="kv"><span>Connected</span><span className="sm">{when(s.connectedAt)}</span></div>
            <div className="kv"><span>Files in Drive</span><span className="num">{have} of {total}{total > have ? <span className="sm bad"> · {total - have} waiting</span> : null}</span></div>
            {s.offload ? <div className="kv"><span>App storage freed</span><span className="sm num">{gone.length ? `about ${mb(freed)} · ${gone.length} file${gone.length === 1 ? "" : "s"} kept only in Drive` : "Nothing yet"}</span></div> : null}
            <div className="kv"><span>Last copy</span><span className="sm">{s.lastSyncAt ? when(s.lastSyncAt) : "Never"}</span></div>
            <div className="row" style={{ marginTop: 12 }}>
              <ActionForm action={copyArchiveAction}><Submit>Copy everything now</Submit></ActionForm>
              <details><summary className="btn alt">Disconnect…</summary>
                <ActionForm action={disconnectArchiveAction}><p className="sm bad" style={{ margin: "8px 0" }}>Disconnect Google Drive? Files already copied stay in Drive.{gone.length ? ` The ${gone.length} file${gone.length === 1 ? "" : "s"} kept only in Drive are copied back into SiteProof first.` : ""}</p><Submit cls="warn">Yes, disconnect</Submit></ActionForm>
              </details>
            </div>
          </>
        ) : (
          <ActionForm action={connectArchiveAction}>
            <h3 style={{ marginTop: 14 }}>Connect Google Drive</h3>
            {mode.live
              ? <p className="sm">First, in Google Drive, add <b>{mode.serviceEmail}</b> to the Shared drive as a <b>Content manager</b>. SiteProof then uploads every project&apos;s files there.</p>
              : <p className="sm mute">A Shared drive is best: the files belong to the company, not to one person. The Google key isn&apos;t set up yet, so this records the settings and simulates the copies.</p>}
            <div className="two">
              <div className="field"><label htmlFor="st-acct">Google account that owns the archive</label><input id="st-acct" name="account" type="email" placeholder="records@stratvanta.com" required /></div>
              <div className="field"><label htmlFor="st-space">Where to keep it</label><select id="st-space" name="space" defaultValue="shared"><option value="shared">A Shared drive (recommended)</option>{mode.live ? null : <option value="my">The account&apos;s My Drive</option>}</select></div>
              <div className="field"><label htmlFor="st-sname">Shared drive name</label><input id="st-sname" name="spaceName" defaultValue={s.spaceName} /></div>
            </div>
            <Submit>Connect Google Drive</Submit>
          </ActionForm>
        )}
      </section>

      <section className="card">
        <h2>Folder layout and copying</h2>
        <ActionForm action={saveArchiveAction}>
          <div className="two">
            <div className="field"><label htmlFor="st-root">Archive folder</label><input id="st-root" name="root" defaultValue={s.root} /></div>
            <div className="field"><label htmlFor="st-pat">Name each project folder</label><select id="st-pat" name="pattern" defaultValue={s.pattern}><option value="code-name">Project ID and name</option><option value="code">Project ID only</option></select></div>
          </div>
          <fieldset className="field" style={{ border: 0, padding: 0 }}><legend className="sm" style={{ fontWeight: 600, marginBottom: 6 }}>Copy these into each project folder</legend>
            {ARCHIVE_FOLDERS.map(([k, l, h]) => <label className="check" key={k}><input type="checkbox" name="folders" value={k} defaultChecked={s.folders.includes(k)} /><span><b>{l}</b> <span className="mute">{h}</span></span></label>)}
          </fieldset>
          <label className="check"><input type="checkbox" name="autoCopy" defaultChecked={s.autoCopy} /><span><b>Copy new files automatically</b> <span className="mute">as soon as an agreement is issued, and daily for reports, photos and receipts.</span></span></label>
          <label className="check"><input type="checkbox" name="share" defaultChecked={s.shareWithParties} /><span><b>Give the owner and contractor read-only access to their project folder</b> <span className="mute">Off by default. They can always download the agreement in SiteProof.</span></span></label>
          <label className="check"><input type="checkbox" name="offload" defaultChecked={s.offload} /><span><b>Free up app storage</b> <span className="mute">On by default. Once a photo or video is safely in Drive (checked against Drive&apos;s checksum), SiteProof deletes its own copy and keeps a link. Everyone still sees it in the app as before; it just loads from Drive. Turning this off keeps copies of new files only.</span></span></label>
          <pre className="sm" style={{ background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 8, padding: "10px 12px", overflow: "auto" }} aria-label="Folder preview">{tree}</pre>
          <p className="sm mute">Agreements are emailed as PDFs to the owner and the contractor only. SiteProof&apos;s copy is kept in the app and in this archive, not emailed.</p>
          <Submit>Save settings</Submit>
        </ActionForm>
      </section>

      <section className="card">
        <h2>Projects in the archive</h2>
        <div className="scroll"><table className="stack list"><thead><tr><th>Project ID</th><th>Project</th><th>Folder</th><th className="r">Files</th><th /></tr></thead><tbody>
          {rows.map(({ p, items, n }) => (
            <tr key={p.id}><td data-l="Project ID"><Pid code={p.code} href={pidHref("admin", p.id)} /></td>
              <td data-l="Project" className="g"><Clip t={p.name} /></td>
              <td data-l="Folder" className="sm g">{on ? <Clip t={[...archiveBase(s), projectFolder(s, p)].join(" › ")} /> : <span className="mute">Not connected</span>}</td>
              <td data-l="Files" className="r num">{on ? `${n} of ${items.length}` : items.length}</td>
              <td data-l=""><a className="btn alt small rowgo" href={sel?.p.id === p.id ? "/admin/storage" : `/admin/storage?p=${p.id}#files`}>{sel?.p.id === p.id ? "Close" : "Files"}</a></td></tr>
          ))}
        </tbody></table></div>
        {sel ? (
          <div id="files" style={{ marginTop: 12 }}><h3>{sel.p.code} · {sel.items.length} file{sel.items.length === 1 ? "" : "s"}</h3>
            {ARCHIVE_FOLDERS.filter(([k]) => s.folders.includes(k)).map(([k, l]) => { const fs = sel.items.filter((x) => x.folder === k); return (
              <details key={k} open={k === "agreements"}><summary className="sm"><b>{l}</b> ({fs.length})</summary>
                {fs.length ? fs.map((x) => { const f = done.get(x.key), link = driveLink(f?.externalRef ?? null); return (
                  <div className="kv sm" key={x.key}><span>{x.name}{x.upload && only.has(x.upload) ? <span className="mute" style={{ display: "block" }}>Kept only in Drive · app copy removed</span> : null}</span>
                    <span className={f ? "ok" : "mute"}>{!on ? "Not connected" : f ? <>In Drive {when(f.copiedAt)}{link ? <> · <a href={link} target="_blank" rel="noopener noreferrer">Open in Drive</a></> : null}</> : "Waiting"}</span></div>); }) : <p className="sm mute">Nothing yet.</p>}
              </details>); })}
          </div>
        ) : null}
      </section>

      <section className="card">
        <h2>Recent agreement emails</h2>
        {mails.length ? mails.map((m) => <div className="kv sm" key={m.id}><span>{m.subject}<div className="mute">To {m.to}{m.attachments?.length ? ` · attached ${m.attachments.join(", ")}` : ""}</div></span><span className="mute">{when(m.createdAt)}</span></div>) : <p className="sm mute">None yet.</p>}
      </section>

      <section className="card">
        <h2>Connection status</h2>
        <div className="kv"><span>Google Drive uploads</span><span className="sm">{mode.live ? <Chip c="done">Live</Chip> : <Chip c="todo">Simulated</Chip>}</span></div>
        <div className="kv"><span>Agreement emails</span><span className="sm">{emailLive ? <Chip c="done">Live</Chip> : <Chip c="todo">Simulated</Chip>}</span></div>
        {mode.live ? null : <p className="sm mute" style={{ marginTop: 10 }}>To make Drive uploads live: create a Shared drive in the company&apos;s Google Workspace, add a Google Cloud service account to it as Content manager (with the Drive API on), and save its JSON key in Vercel as <code>GOOGLE_SERVICE_ACCOUNT_JSON</code>.</p>}
      </section>
    </AdminShell>
  );
}
