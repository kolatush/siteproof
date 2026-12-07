/* Admin capabilities. Super: everything. Project: project work and payment verification. Finance: confirm payments, earnings and financial reports (no audit log). */
export type Cap = "kyc" | "accept" | "inspectors" | "onboard" | "admins" | "project" | "verify" | "confirm" | "audit" | "earnings" | "reports" | "inspectorPrivate" | "storage" | "settings" | "support";
export type AdminRole = "super" | "project" | "finance";

export const ADMIN_ROLES: Record<AdminRole, { title: string; caps: Cap[] }> = {
  super: { title: "Super admin", caps: ["kyc", "accept", "inspectors", "onboard", "admins", "project", "verify", "confirm", "audit", "earnings", "reports", "inspectorPrivate", "storage", "settings", "support"] },
  project: { title: "Project admin", caps: ["project", "inspectors", "verify", "support"] },
  finance: { title: "Finance admin", caps: ["confirm", "earnings", "reports", "support"] },
};

export const can = (role: AdminRole | null | undefined, cap: Cap) => !!role && ADMIN_ROLES[role].caps.includes(cap);
