import { ContractorShell } from "@/components/ContractorShell";
import { ProfileBody } from "@/components/Profile";
import { requireUser } from "@/lib/session";
import { F, reveal } from "@/lib/crypto";

export const dynamic = "force-dynamic";
export const metadata = { title: "My profile" };

export default async function Page() {
  const u = await requireUser("contractor");
  return (
    <ContractorShell title="My profile" current="/contractor/profile">
      <ProfileBody u={u} sub={u.company ?? "Independent contractor"} rows={[["Company", u.company ?? "–"], ["Email", u.email], ["Phone (WhatsApp)", u.phone], ["Payout bank", u.payoutBank ? `${u.payoutBank} ····${(reveal(u.payoutAccount, F.payoutAccount) ?? "").slice(-4)} · ${u.payoutAccountName ?? ""}` : "Not added"], ["Identity check", u.ninVerified ? <span className="ok">Verified</span> : "Not verified"], ["Member since", u.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })]]}
        note="Stage payments come from the escrow partner to your bank account after the owner approves each inspection. SiteProof never holds the money." />
    </ContractorShell>
  );
}
