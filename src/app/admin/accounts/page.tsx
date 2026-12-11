import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip, Clip } from "@/components/ui";
import { adminResetLinkAction, lockAccountAction, lockAllAction, unlockAccountAction, unlockAllAction } from "@/app/actions";
import { requireAdmin } from "@/lib/adminGuard";
import { ADMIN_ROLES } from "@/lib/rbac";
import { accountsList } from "@/domain/security";
import { MAX_FAILED_SIGN_INS } from "@/lib/config";
import { AdminsPanel } from "@/components/AdminsPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accounts and admins" };

const TY: Record<string, string> = { owner: "Owner", contractor: "Contractor", inspector: "Inspector", admin: "Admin" };
const hhmm = (t: Date) => t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

export default async function Page({ searchParams }: { searchParams: Promise<{ f?: string; q?: string; tab?: string }> }) {
  const a = await requireAdmin("admins");
  const { f = "all", q = "", tab } = await searchParams;
  const tabNav = (
    <nav className="seg actabs" aria-label="Accounts">
      <Link href="/admin/accounts" className={tab !== "admins" ? "on" : ""} aria-current={tab !== "admins" ? "page" : undefined}>All accounts and sign-in</Link>
      <Link href="/admin/accounts?tab=admins" className={tab === "admins" ? "on" : ""} aria-current={tab === "admins" ? "page" : undefined}>Admins and roles</Link>
    </nav>
  );
  if (tab === "admins") return <AdminShell a={a} title="Accounts and admins" current="/admin/accounts">{tabNav}<AdminsPanel a={a} /></AdminShell>;
  const rows = await accountsList(a);
  const nL = rows.filter((r) => r.lock.locked).length;
  const qq = q.trim().toLowerCase();
  const shown = rows.filter((r) => (f === "all" || (f === "locked" ? r.lock.locked : r.kind === f)) && (!qq || `${r.name} ${r.email} ${r.username ?? ""}`.toLowerCase().includes(qq)));
  const tabs: [string, string][] = [["all", `All ${rows.length}`], ["locked", `Locked ${nL}`], ["owner", "Owners"], ["contractor", "Contractors"], ["inspector", "Inspectors"], ["admin", "Admins"]];
  const href = (k: string) => `/admin/accounts?f=${k}${q ? "&q=" + encodeURIComponent(q) : ""}`;
  return (
    <AdminShell a={a} title="Accounts and admins" current="/admin/accounts">
      {tabNav}
      <section className="card"><h2>Sign-in protection</h2>
        <p className="sm">After {MAX_FAILED_SIGN_INS} wrong passwords in a row, sign-in slows down: each further wrong password waits longer, from 1 minute up to 30. Owners, contractors and admins can still get in with the right password and the emailed code, so a stranger can't keep them out. You're alerted when an admin account gets 5 wrong passwords in a row. Admins also need a 6-digit code emailed at each sign-in. Password resets are always a one-time link emailed to the account's own address; nobody sees or sets another person's password. Super admin passwords can only be reset by their owner.</p>
        <div className="row" style={{ marginTop: 10 }}>
          <ActionForm action={unlockAllAction}><Submit cls="alt">{`Unlock all (${nL})`}</Submit></ActionForm>
          <details className="lockall"><summary className="btn alt">Lock all accounts…</summary>
            <ActionForm action={lockAllAction} hidden={{ confirm: "LOCK" }}>
              <p className="sm bad" style={{ margin: "8px 0" }}>Lock every account except Super admins? Everyone else is signed out and can't sign in until unlocked.</p>
              <Submit cls="warn">Yes, lock all</Submit>
            </ActionForm>
          </details>
        </div>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="row between">
          <span className="seg" style={{ flexWrap: "wrap", maxWidth: "100%" }}>{tabs.map(([k, l]) => <Link key={k} href={href(k)} aria-current={f === k ? "page" : undefined} className={f === k ? "on" : ""}>{l}</Link>)}</span>
          <form method="get" action="/admin/accounts" className="row" style={{ gap: 6 }}><input type="hidden" name="f" value={f} /><input id="acq" type="search" name="q" aria-label="Search accounts" placeholder="Name or email" defaultValue={q} style={{ maxWidth: 260 }} /><button type="submit" className="btn alt small">Search</button></form>
        </div>
        {shown.length ? (
          <div className="scroll" style={{ marginTop: 12 }}><table className="stack list"><thead><tr><th>Account</th><th>Email or username</th><th>Type</th><th>Status</th><th className="r">Failed tries</th><th>Actions</th></tr></thead><tbody>
            {shown.map((r) => {
              const self = r.id === a.id, sup = r.kind === "admin" && r.adminRole === "super";
              return (
                <tr key={r.id}>
                  <td data-l="Account" className="g" style={{ fontWeight: 700 }}><Clip t={r.name} /></td>
                  <td data-l="Email or username" className="sm g"><Clip t={`${r.email}${r.username ? ` · ${r.username}` : ""}`} /></td>
                  <td data-l="Type">{TY[r.kind]}{r.adminRole ? <span className="sm mute"> · {ADMIN_ROLES[r.adminRole].title}</span> : null}</td>
                  <td data-l="Status">{r.lock.locked ? <Chip c="hold">{r.lock.by === "admin" ? "Locked by admin" : `Locked until ${hhmm(r.lock.until!)}`}</Chip> : r.status === "disabled" ? <Chip c="hold">Disabled</Chip> : <Chip c="done">Active</Chip>}</td>
                  <td data-l="Failed tries" className="r num">{r.lock.locked ? 0 : r.failedSignIns}</td>
                  <td data-l="Actions"><div className="row" style={{ gap: 6 }}>
                    {self ? <span className="sm mute">This is you</span> : r.lock.locked
                      ? <ActionForm action={unlockAccountAction} hidden={{ id: r.id }}><Submit small cls="alt">Unlock</Submit></ActionForm>
                      : <ActionForm action={lockAccountAction} hidden={{ id: r.id }}><Submit small cls="alt">Lock</Submit></ActionForm>}
                    {self || sup ? null : <ActionForm action={adminResetLinkAction} hidden={{ id: r.id }}><Submit small cls="alt">Send reset link</Submit></ActionForm>}
                  </div></td>
                </tr>
              );
            })}
          </tbody></table></div>
        ) : <p className="mute" style={{ marginTop: 12 }}>No accounts match.</p>}
      </section>
    </AdminShell>
  );
}
