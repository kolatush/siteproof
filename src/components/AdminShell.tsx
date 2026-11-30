import type { ReactNode } from "react";
import { Shell } from "./ui";
import { ADMIN_ROLES, can, type Cap } from "@/lib/rbac";
import type { User } from "@/domain/common";

const MENU: [string, string, Cap | null][] = [
  ["/admin", "Dashboard", null],
  ["/admin/projects", "Projects", "project"],
  ["/admin/relationships", "Owners and contractors", null],
  ["/admin/owners", "Owner approvals", "kyc"],
  ["/admin/payments", "Payments", null],
  ["/admin/inspectors", "Inspectors", "inspectors"],
  ["/admin/earnings", "Earnings", "earnings"],
  ["/admin/control", "Control", "admins"],
  ["/admin/audit", "Audit log", "audit"],
];

export function AdminShell({ a, title, current, children }: { a: User; title: string; current: string; children: ReactNode }) {
  const menu = MENU.filter(([href, , cap]) => (href === "/admin/payments" ? can(a.adminRole, "verify") || can(a.adminRole, "confirm") : href === "/admin/relationships" ? can(a.adminRole, "project") || can(a.adminRole, "earnings") : !cap || can(a.adminRole, cap)))
    .map(([h, l]) => [h, l] as [string, string]);
  return (
    <Shell title={title} label="SiteProof operations" kind="admin" current={current} menu={menu}
      right={<span className="sm"><b>{a.name}</b> <span className="mute">· {ADMIN_ROLES[a.adminRole!].title}</span></span>}>
      {children}
    </Shell>
  );
}
