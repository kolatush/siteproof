import { AdminShell } from "@/components/AdminShell";
import { ProfileBody } from "@/components/Profile";
import { requireAdmin } from "@/lib/adminGuard";
import { ADMIN_ROLES } from "@/lib/rbac";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "My profile" };

export default async function Page() {
  const a = await requireAdmin();
  const r = ADMIN_ROLES[a.adminRole!];
  return (
    <AdminShell a={a} title="My profile" current="/admin/profile">
      <ProfileBody u={a} sub={r.title} rows={[["Email", a.email], ["Phone", a.phone], ["Role", r.title], ["Last sign-in", when(a.lastSignInAt)], ["Admin since", a.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })]]}
        note="Admins never hold or move customer money. Releases are instructions to the escrow partner." />
    </AdminShell>
  );
}
