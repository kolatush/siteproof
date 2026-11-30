import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { inspectorAcceptAction } from "@/app/actions";

export const metadata = { title: "Accept your invite" };

export default function Page() {
  return (
    <div className="wrap phone">
      <section className="card">
        <h1 style={{ marginBottom: 6 }}>Accept your invite</h1>
        <p className="sm mute">Enter the 6-digit code from your SiteProof email, choose a username and password, and add your details. You can sign in once SiteProof validates your account.</p>
        <ActionForm action={inspectorAcceptAction}>
          <div className="field"><label htmlFor="email">Email the invite was sent to</label><input id="email" name="email" type="email" required /></div>
          <div className="field"><label htmlFor="code">Invite code</label><input id="code" name="code" inputMode="numeric" maxLength={6} required /></div>
          <div className="field"><label htmlFor="username">Choose a username</label><input id="username" name="username" autoComplete="username" required /></div>
          <div className="field"><label htmlFor="password">Choose a password</label><input id="password" name="password" type="password" autoComplete="new-password" required /><span className="hint">At least 8 characters, including a number.</span></div>
          <div className="field"><label htmlFor="password2">Repeat password</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>
          <div className="field"><label htmlFor="nin">NIN</label><input id="nin" name="nin" inputMode="numeric" maxLength={11} required /></div>
          <h2 style={{ margin: "18px 0 4px" }}>Credentials</h2>
          <p className="sm"><b>Compulsory.</b> You can&apos;t submit without them. Upload clear copies as PDF, JPG or PNG. SiteProof checks them before validating your account.</p>
          <div className="field"><label htmlFor="cred_id">Government ID (NIN slip, passport or driver&apos;s licence) <span className="reqtag">Required</span></label><input id="cred_id" name="cred_id" type="file" accept=".pdf,image/jpeg,image/png" required /></div>
          <div className="field"><label htmlFor="cred_cert">Degree, HND, OND or professional certificate <span className="reqtag">Required</span></label><input id="cred_cert" name="cred_cert" type="file" accept=".pdf,image/jpeg,image/png" required /></div>
          <div className="field"><label htmlFor="cred_coren">COREN certificate <span className="reqtag">Required for COREN-registered engineers</span></label><input id="cred_coren" name="cred_coren" type="file" accept=".pdf,image/jpeg,image/png" /></div>
          <h2 style={{ margin: "18px 0 4px" }}>Your details</h2>
          <div className="field"><label htmlFor="address">Home address</label><input id="address" name="address" required /></div>
          <div className="field"><label htmlFor="bank">Bank (for inspection fees)</label><input id="bank" name="bank" required /></div>
          <div className="field"><label htmlFor="account">Account number</label><input id="account" name="account" inputMode="numeric" maxLength={10} required /></div>
          <label className="check"><input type="checkbox" name="agree" /><span>I accept the inspector agreement: independent contractor, no relationship with any contractor I inspect, and honest reports.</span></label>
          <Submit>Submit for validation</Submit>
        </ActionForm>
        <p className="sm" style={{ marginTop: 12 }}><Link href="/inspector/signin">Back to sign-in</Link></p>
      </section>
    </div>
  );
}
