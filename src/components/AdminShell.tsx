import type { ReactNode } from "react";
import { Shell, type MenuEntry, type MenuItem } from "./ui";
import { ADMIN_ROLES, can, type Cap } from "@/lib/rbac";
import type { User } from "@/domain/common";
import { BgRot } from "./BgRot";
import { ADMIN_BG } from "@/lib/backgrounds";
import { Bell } from "./Bell";
import { allProjects } from "@/lib/queries";

const OWNER: [string, string, Cap | null][] = [
  ["/admin/relationships", "Owners and contractors", null],
  ["/admin/owners", "Owner approvals", "kyc"],
];

const INSPECTORS: [string, string, Cap | null][] = [
  ["/admin/inspectors", "All inspectors", "inspectors"],
  ["/admin/inspectors/onboard", "Onboard inspectors", "onboard"],
  ["/admin/inspectors/quality", "Inspectors and payouts", "inspectors"],
];

const MENU: [string, string, Cap | null][] = [
  ["/admin", "Dashboard", null],
  ["/admin/projects", "Projects", "project"],
  ["group:Owner", "Owner", null],
  ["/admin/payments", "Payments", null],
  ["group:Inspectors", "Inspectors", null],
  ["/admin/earnings", "Earnings", "earnings"],
  ["/admin/reports", "Financial reports", "reports"],
  ["/admin/audit", "Audit log", "audit"],
  ["/admin/accounts", "Accounts and admins", "admins"],
  ["/admin/profile", "My profile", null],
];

export async function AdminShell({ a, title, current, children }: { a: User; title: string; current: string; children: ReactNode }) {
  const show = ([href, , cap]: [string, string, Cap | null]) =>
    href === "/admin/payments" ? can(a.adminRole, "verify") || can(a.adminRole, "confirm")
      : href === "/admin/relationships" ? can(a.adminRole, "project") || can(a.adminRole, "earnings")
      : !cap || can(a.adminRole, cap);
  const groups: Record<string, MenuItem[]> = {
    "group:Owner": OWNER.filter(show).map(([h, l]) => [h, l]),
    "group:Inspectors": INSPECTORS.filter(show).map(([h, l]) => [h, l]),
  };
  const menu: MenuEntry[] = MENU.flatMap(([h, l, cap]): MenuEntry[] =>
    groups[h] ? (groups[h].length ? [{ group: l, items: groups[h] }] : []) : show([h, l, cap]) ? [[h, l]] : []);
  const ids = can(a.adminRole, "project") ? (await allProjects()).map((p) => p.id) : [];
  return (
    <>
    {ADMIN_BG[a.adminRole!] ? <BgRot imgs={ADMIN_BG[a.adminRole!]} cls="areabg" /> : null}
    <Shell title={title} label="SiteProof operations" kind="admin" current={current} menu={menu}
      bell={<Bell userId={a.id} projectIds={ids} who="admin" />}
      right={<span className="sm"><b>{a.name}</b> <span className="mute">· {ADMIN_ROLES[a.adminRole!].title}</span></span>}>
      {children}
    </Shell>
    </>
  );
}
