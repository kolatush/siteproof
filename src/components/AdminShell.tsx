import Link from "next/link";
import type { ReactNode } from "react";
import { Shell, type MenuEntry, type MenuItem } from "./ui";
import { ADMIN_ROLES, can, type Cap } from "@/lib/rbac";
import type { User } from "@/domain/common";
import { BgRot } from "./BgRot";
import { ADMIN_BG } from "@/lib/backgrounds";
import { Bell } from "./Bell";
import { allProjects } from "@/lib/queries";
import { adminCounts } from "@/lib/adminData";
import { when } from "@/lib/format";
import { signOutAction } from "@/app/actions";

type Row = [string, string, Cap | null, number?, boolean?];

/* Same menu, order and counts as the prototype's admin area. */
export async function AdminShell({ a, title, current, children }: { a: User; title: string; current: string; children: ReactNode }) {
  const r = a.adminRole!, n = await adminCounts(a);
  const OWNER: Row[] = [["/admin/relationships", "Owners and contractors", null], ["/admin/owners", "Owner approvals", "kyc", n.owners, true]];
  const INSPECTORS: Row[] = [["/admin/inspectors", "All inspectors", "inspectors", n.allInspectors, true], ["/admin/inspectors/onboard", "Onboard inspectors", "onboard", n.onboarding, true], ["/admin/inspectors/quality", "Inspectors and payouts", "inspectors"]];
  const CONFIG: Row[] = [["/admin/config", "Sign-in and timeouts", "settings"], ["/admin/settings", "Geo-tag settings", "settings"], ["/admin/pricing", "Plan pricing", "settings"], ["/admin/storage", "Document storage", "storage"], ["/admin/accounts", "Accounts and admins", "admins"]];
  const MENU: Row[] = [
    ["/admin", "Dashboard", null], ["/admin/queue", "Work queue", null, n.queue], ["/admin/projects", "Projects", "project", n.projects, true],
    ["/admin/inspections", "Inspections", "project", n.inspections, true], ["group:Owner", "Owner", null, n.owners], ["/admin/payments", "Payments", null, n.payments], ["/admin/support", "Support tickets", "support", n.support],
    ["/admin/earnings", "Earnings", "earnings"], ["/admin/reports", "Financial reports", "reports"], ["group:Inspectors", "Inspectors", null, n.inspectors],
    ["/admin/audit", "Audit log", "audit"], ["group:Configuration", "Configuration", null],
  ];
  const show = ([href, , cap]: Row) =>
    href === "/admin/payments" ? can(r, "verify") || can(r, "confirm")
      : href === "/admin/relationships" ? can(r, "project") || can(r, "earnings")
      : href === "/admin/projects" ? can(r, "project") || can(r, "accept")
      : !cap || can(r, cap);
  const item = ([h, l, , c, m]: Row): MenuItem => [h, l, c || undefined, m];
  const groups: Record<string, MenuItem[]> = { "group:Owner": OWNER.filter(show).map(item), "group:Inspectors": INSPECTORS.filter(show).map(item), "group:Configuration": CONFIG.filter(show).map(item) };
  const menu: MenuEntry[] = MENU.flatMap((row): MenuEntry[] => {
    const [h, l, , c] = row;
    return groups[h] ? (groups[h].length ? [{ group: l, items: groups[h], n: c || undefined }] : []) : show(row) ? [item(row)] : [];
  });
  menu.push(["---", "1"], ["/admin/profile", "My profile"]);
  const ids = can(r, "project") ? (await allProjects()).map((p) => p.id) : [];
  const initials = a.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const right = (
    <>
      {current !== "/admin/inspectors" && can(r, "inspectors") ? <Link className="btn" href="/admin/inspectors">All inspectors ({n.allInspectors})</Link> : null}
      <details className="me">
        <summary><span className="avatar sm initials" aria-hidden="true">{initials}</span><span><b>{a.name}</b><small>{ADMIN_ROLES[r].title}</small></span></summary>
        <div className="pop" role="dialog" aria-label="Admin profile">
          <div className="row" style={{ gap: 12 }}><span className="avatar initials" aria-hidden="true" style={{ width: 64, height: 64 }}>{initials}</span><div><b>{a.name}</b><div className="sm mute">{ADMIN_ROLES[r].title}</div><div className="sm">{a.email}</div></div></div>
          <div className="ci sm" style={{ marginTop: 10 }}><span className="mute">Signed in</span><span>{when(a.lastSignInAt)}</span></div>
          <div className="row" style={{ marginTop: 12 }}><Link className="btn" href="/admin/profile">View profile</Link><form action={signOutAction}><input type="hidden" name="kind" value="admin" /><button className="btn alt">Sign out</button></form></div>
        </div>
      </details>
    </>
  );
  const search = can(r, "project") ? (
    <form className="search" role="search" action="/admin/projects"><input type="search" name="q" aria-label="Search projects" placeholder="Search projects by Project ID, name, owner, contractor or address" /></form>
  ) : null;
  return (
    <>
    {ADMIN_BG[r] ? <BgRot imgs={ADMIN_BG[r]} cls="areabg" /> : null}
    <Shell title={title} label="SiteProof operations" kind="admin" theme="adm" current={current} menu={menu}
      bell={<Bell userId={a.id} projectIds={ids} who="admin" />} right={right} top={search}>
      {children}
    </Shell>
    </>
  );
}
