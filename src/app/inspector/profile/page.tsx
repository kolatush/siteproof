import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { InspectorFrame } from "@/components/InspectorFrame";
import { ProfileBody } from "@/components/Profile";
import { requireUser } from "@/lib/session";
import { F, reveal } from "@/lib/crypto";

export const dynamic = "force-dynamic";
export const metadata = { title: "My profile" };

export default async function Page() {
  const i = await requireUser("inspector");
  const [p] = await db.select().from(schema.inspectorProfiles).where(eq(schema.inspectorProfiles.userId, i.id));
  const creds = await db.select().from(schema.inspectorCredentials).where(eq(schema.inspectorCredentials.userId, i.id));
  return (
    <InspectorFrame>
      <Link className="btn alt small" href="/inspector">Back</Link>
      <h1 style={{ margin: "12px 0" }}>My profile</h1>
      <ProfileBody u={i} photo={p?.photoKey} sub={p?.inspectorType ?? "Inspector"} rows={[["Email", i.email], ["Phone", i.phone], ["App username", i.username], ["Certification", [p?.certName, p?.corenNumber ? `No. ${p.corenNumber}` : ""].filter(Boolean).join(" · ") || null], ["Home address", p?.residentialAddress], ["Payout bank", p?.bankName ? `${p.bankName} ····${(reveal(p.bankAccount, F.inspectorBank) ?? "").slice(-4)}` : null], ["Credentials", `${creds.length} uploaded`]]}
        note="To change these details, contact SiteProof. Your payout account and credentials are only visible to you and the Super admin." />
    </InspectorFrame>
  );
}
