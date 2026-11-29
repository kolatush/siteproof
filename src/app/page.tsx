import Link from "next/link";
import { DEMO } from "@/lib/demo";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <div className="wrap" style={{ maxWidth: 880 }}>
      <h1 style={{ marginBottom: 8 }}>Build at home, from anywhere</h1>
      <p className="mute" style={{ marginBottom: 24 }}>Every stage is checked on site by an independent inspector before the escrow partner releases payment. SiteProof never holds your money.</p>
      {DEMO ? (
        <section className="card duecard">
          <h2>Test site</h2>
          <p className="sm">No real money, messages or identity checks. Emails and WhatsApp messages (reset codes, invites) appear in the <Link href="/demo/outbox">demo outbox</Link>. The inspector GPS check is relaxed so you can test from anywhere. Demo data is reset on every deployment.</p>
          <div className="scroll"><table><thead><tr><th>Role</th><th>Sign in with</th><th>Password</th></tr></thead><tbody>
            <tr><td>Owner</td><td>adaeze@example.com</td><td>Owner#2026</td></tr>
            <tr><td>Contractor</td><td>emeka@emekabuilders.ng</td><td>Build#2026</td></tr>
            <tr><td>Super admin</td><td>ngozi@siteproof.ng</td><td>Admin#2026</td></tr>
            <tr><td>Project admin</td><td>tayo@siteproof.ng</td><td>Admin#2026</td></tr>
            <tr><td>Finance admin</td><td>amaka@siteproof.ng</td><td>Admin#2026</td></tr>
            <tr><td>Inspector (phone)</td><td>funmi.adeyemi or bayo.ogun</td><td>Inspect#2026</td></tr>
          </tbody></table></div>
          <p className="sm mute" style={{ marginTop: 8 }}>New-account ideas: sign up as a new owner (any 11-digit NIN and BVN work; ending in 000 fails), or invite an inspector as the Super admin and accept the invite with the code from the outbox.</p>
        </section>
      ) : null}
      <div className="grid2">
        <section className="card"><h2>Owners</h2><p className="sm mute">Plan your build, agree dates and approve each stage.</p><div className="row"><Link className="btn act" href="/signin/owner">Sign in</Link><Link className="btn alt" href="/register">Create an account</Link></div></section>
        <section className="card"><h2>Contractors</h2><p className="sm mute">Set dates, request inspections and get paid stage by stage.</p><Link className="btn" href="/signin/contractor">Sign in</Link></section>
        <section className="card"><h2>Inspectors</h2><p className="sm mute">Open the inspector app on your phone.</p><Link className="btn" href="/inspector/signin">Inspector app</Link></section>
        <section className="card"><h2>SiteProof team</h2><p className="sm mute">Operations, payments and finance.</p><Link className="btn alt" href="/signin/admin">Admin sign-in</Link></section>
      </div>
    </div>
  );
}
