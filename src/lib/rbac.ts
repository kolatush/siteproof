/* Admin capabilities. Super: everything. Project: project work and payment verification. Finance: confirm payments and reports. */
export type Cap = "kyc" | "accept" | "inspectors" | "onboard" | "admins" | "project" | "verify" | "confirm" | "audit" | "earnings" | "inspectorPrivate";
export type AdminRole = "super" | "project" | "finance";

export const ADMIN_ROLES: Record<AdminRole, { title: string; caps: Cap[] }> = {
  super: { title: "Super admin", caps: ["kyc", "accept", "inspectors", "onboard", "admins", "project", "verify", "confirm", "audit", "earnings", "inspectorPrivate"] },
  project: { title: "Project admin", caps: ["project", "inspectors", "verify"] },
  finance: { title: "Finance admin", caps: ["confirm", "audit", "earnings"] },
};

export const can = (role: AdminRole | null | undefined, cap: Cap) => !!role && ADMIN_ROLES[role].caps.includes(cap);
