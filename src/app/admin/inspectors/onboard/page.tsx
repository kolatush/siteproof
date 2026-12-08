import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip, Clip } from "@/components/ui";
import { inviteInspectorAction, useApplicationAction, validateInspectorAction } from "@/app/actions";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { openApplications } from "@/domain/security";
import { requireAdmin } from "@/lib/adminGuard";
import { INS_ST, loadInspectors } from "@/lib/inspectors";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Onboard inspectors" };

const TYPES = ["COREN-registered engineer", "Experienced builder", "Quantity surveyor"];

export default async function Page({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const a = await requireAdmin("onboard");
  const appId = (await searchParams).app;
  const [{ list }, apps] = await Promise.all([loadInspectors(), openApplications(a)]);
  const [fill] = appId && /^[0-9a-f-]{36}$/.test(appId) ? await db.select().from(schema.inspectorApplications).where(eq(schema.inspectorApplications.id, appId)) : [];
  const types = fill && !TYPES.includes(fill.background) ? [...TYPES, fill.background] : TYPES;
  const queue = list.filter((x) => x.u.status === "pending" || x.u.status === "invited");
  return (
    <AdminShell a={a} title="Onboard inspectors" current="/admin/inspectors/onboard">
      {apps.length ? <section className="card"><h2>Applications from the website</h2>
        <p className="sm mute">People who used Apply to inspect. Check them, then use one to fill the invite form.</p>
        {apps.map((x) => <div className="kv" key={x.id}><span><b>{x.name}</b> <span className="sm mute">{x.background} · {x.zone} · {x.email} · {x.phone}{x.certName ? ` · ${x.certName}` : ""}{x.coren ? ` No. ${x.coren}` : ""} · {when(x.createdAt)}</span></span>
          <ActionForm action={useApplicationAction} hidden={{ id: x.id }}><Submit small cls="alt">Use in invite form</Submit></ActionForm></div>)}
      </section> : null}
      <section className="card"><h2>Waiting to finish onboarding</h2>
        <p className="sm mute">Invited inspectors choose a username and password and submit their details. Validate them once the checks are done; only then can they sign in.</p>
        {queue.length ? <div className="scroll"><table className="stack list"><thead><tr><th>Inspector</th><th>Email</th><th>Type</th><th>Status</th><th>Details submitted</th><th /></tr></thead><tbody>
          {queue.map(({ u, p, creds }) => (
            <tr key={u.id}>
              <td data-l="Inspector" className="g"><Clip t={u.name} w="n" /></td>
              <td data-l="Email" className="sm g"><Clip t={u.email} /></td>
              <td data-l="Type" className="sm g"><Clip t={`${p?.inspectorType ?? ""}${p?.corenNumber ? ` · COREN ${p.corenNumber}` : ""}`} w="n" /></td>
              <td data-l="Status"><Chip c={INS_ST[u.status][1]}>{INS_ST[u.status][0]}</Chip></td>
              <td data-l="Submitted" className="sm">{p?.submittedAt ? `${when(p.submittedAt)} · ${creds.length} credential file${creds.length === 1 ? "" : "s"}` : "Not yet"}</td>
              <td><div className="row" style={{ gap: 6 }}><Link className="btn small alt rowgo" href={`/admin/inspectors/${u.id}`}>Profile</Link>{u.status === "pending" ? <ActionForm action={validateInspectorAction} hidden={{ id: u.id }}><Submit small>Validate</Submit></ActionForm> : null}</div></td>
            </tr>
          ))}
        </tbody></table></div> : <p className="mute">Nobody is waiting.</p>}
      </section>
      <section className="card"><h2>Onboard an inspector</h2><p className="sm mute">We email a 6-digit invite code. They choose a username and password, submit their details, and can sign in once you validate them.</p>
        {fill ? <div className="alert okb" role="status">Filled from {fill.name}&apos;s application. Add a guarantor, then send the invite.</div> : null}
        <ActionForm action={inviteInspectorAction} key={fill?.id ?? "new"}>
          <div className="grid2">
            <div className="field"><label htmlFor="iname">Full name <span className="reqtag">Required</span></label><input id="iname" name="name" required defaultValue={fill?.name} /></div>
            <div className="field"><label htmlFor="iemail">Email <span className="reqtag">Required</span></label><input id="iemail" name="email" type="email" required defaultValue={fill?.email} /></div>
            <div className="field"><label htmlFor="iphone">Phone <span className="reqtag">Required</span></label><input id="iphone" name="phone" type="tel" required defaultValue={fill?.phone} /></div>
            <div className="field"><label htmlFor="itype">Type <span className="reqtag">Required</span></label><select id="itype" name="type" required defaultValue={fill?.background ?? TYPES[0]}>{types.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div className="field"><label htmlFor="icertName">Certification name <span className="reqtag">Required</span></label><input id="icertName" name="certName" required placeholder="e.g. COREN registration, NIQS membership" defaultValue={fill?.certName ?? ""} /></div>
            <div className="field"><label htmlFor="icoren">Certification number <span className="sm mute">Optional</span></label><input id="icoren" name="coren" placeholder="e.g. R.21877" defaultValue={fill?.coren ?? ""} /></div>
            <div className="field"><label htmlFor="igname">Guarantor&apos;s name <span className="reqtag">Required</span></label><input id="igname" name="gname" required /></div>
            <div className="field"><label htmlFor="igphone">Guarantor&apos;s phone <span className="reqtag">Required</span></label><input id="igphone" name="gphone" type="tel" required /></div>
          </div>
          <Submit>Create profile and email invite</Submit>
        </ActionForm>
      </section>
    </AdminShell>
  );
}
