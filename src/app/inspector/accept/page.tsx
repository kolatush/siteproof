import Link from "next/link";
import { InspectorAcceptForm } from "@/components/InspectorAcceptForm";

export const metadata = { title: "Accept your invite" };

export default function Page() {
  return (
    <div className="wrap phone">
      <section className="card">
        <h1 style={{ marginBottom: 6 }}>Accept your invite</h1>
        <p className="sm mute">Enter the 6-digit code from your SiteProof email, choose a username and password, take your profile photo and add your details. You can sign in once SiteProof validates your account.</p>
        <InspectorAcceptForm />
        <p className="sm" style={{ marginTop: 12 }}><Link href="/inspector/signin">Back to sign-in</Link></p>
      </section>
    </div>
  );
}
