import { desc, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { Clip } from "@/components/ui";
import { IdleForm } from "@/components/SettingsForms";
import { IDLE_AUDIT, IDLE_AUDIT_OLD, mins } from "@/domain/settings";
import { requireAdmin } from "@/lib/adminGuard";
import { inspectorIdleSeconds } from "@/lib/auth";
import { INSPECTOR_IDLE_MAX_MINUTES, INSPECTOR_IDLE_MIN_MINUTES, INSPECTOR_IDLE_SECONDS, LOGIN_CODE_MINUTES } from "@/lib/config";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign-in and timeouts" };

/* Super admin (Configuration > Sign-in and timeouts): the inactivity timeout for every account (editable) and the emailed code expiry (fixed). */
export default async function Page() {
  const a = await requireAdmin("settings");
  const [idle, log] = await Promise.all([
    inspectorIdleSeconds(),
    db.select().from(schema.auditLog).where(inArray(schema.auditLog.action, [IDLE_AUDIT, IDLE_AUDIT_OLD])).orderBy(desc(schema.auditLog.at)).limit(20),
  ]);
  const now = Math.round(idle / 60), def = INSPECTOR_IDLE_SECONDS / 60;
  return (
    <AdminShell a={a} title="Sign-in and timeouts" current="/admin/config">
      <section className="card"><h2>Inactivity timeout</h2>
        <p className="sm mute">Every account (owners, contractors, admins and the inspector app) is signed out after this long without a tap, click, key press or scroll. A warning shows 30 seconds before. It is now <b>{mins(now)}</b>{now === def ? " (the default)" : ` (the default is ${mins(def)})`}. A change applies straight away, including to anyone already signed in.</p>
        <IdleForm current={now} min={INSPECTOR_IDLE_MIN_MINUTES} max={INSPECTOR_IDLE_MAX_MINUTES} def={def} />
        {log.length ? <><h3 style={{ marginTop: 16 }}>Changes</h3><div className="scroll"><table className="list"><thead><tr><th>When</th><th>By</th><th>Detail</th></tr></thead><tbody>
          {log.map((l) => <tr key={l.id}><td data-l="When" className="sm num">{when(l.at)}</td><td data-l="By" className="sm">{l.actorLabel}</td><td data-l="Detail" className="sm g"><Clip t={l.detail} w="w" /></td></tr>)}
        </tbody></table></div></> : null}
      </section>
      <section className="card"><h2>Emailed sign-in codes</h2>
        <div className="kv"><span className="mute">Code expires after</span><span><b>{mins(LOGIN_CODE_MINUTES)}</b></span></div>
        <div className="kv"><span className="mute">Who gets a code</span><span>Owners, contractors and admins, after their password</span></div>
        <div className="kv"><span className="mute">Wrong codes allowed</span><span>3, then it counts as a failed sign-in</span></div>
        <p className="sm mute">Fixed for every account. Inspectors use the phone app and don&apos;t get a code.</p>
      </section>
    </AdminShell>
  );
}
