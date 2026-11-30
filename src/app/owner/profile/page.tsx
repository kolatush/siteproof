import { OwnerShell } from "@/components/OwnerShell";
import { ProfileBody } from "@/components/Profile";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "My profile" };

export default async function Page() {
  const u = await requireUser("owner");
  return (
    <OwnerShell title="My profile" current="/owner/profile">
      <ProfileBody u={u} sub="Owner account" rows={[["Email", u.email], ["Phone (WhatsApp)", u.phone], ["NIN", u.ninVerified ? <span className="ok">Verified</span> : "Not verified"], ["BVN", u.bvnVerified ? <span className="ok">Verified</span> : "Not verified"], ["SiteProof approval", u.status === "active" ? <span className="ok">Approved</span> : "Pending review"], ["Member since", u.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })]]}
        note="Identity was checked when you created your account. Your NIN and BVN numbers are never shown in full." />
    </OwnerShell>
  );
}
