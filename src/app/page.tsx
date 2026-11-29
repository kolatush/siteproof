import Link from "next/link";

export default function Home() {
  return (
    <div className="wrap" style={{ maxWidth: 880 }}>
      <h1 style={{ marginBottom: 8 }}>Build at home, from anywhere</h1>
      <p className="mute" style={{ marginBottom: 24 }}>Every stage is checked on site by an independent inspector before the escrow partner releases payment. SiteProof never holds your money.</p>
      <div className="grid2">
        <section className="card"><h2>Owners</h2><p className="sm mute">Plan your build, agree dates and approve each stage.</p><div className="row"><Link className="btn act" href="/signin/owner">Sign in</Link><Link className="btn alt" href="/register">Create an account</Link></div></section>
        <section className="card"><h2>Contractors</h2><p className="sm mute">Set dates, request inspections and get paid stage by stage.</p><Link className="btn" href="/signin/contractor">Sign in</Link></section>
        <section className="card"><h2>Inspectors</h2><p className="sm mute">Open the inspector app on your phone.</p><Link className="btn" href="/inspector/signin">Inspector app</Link></section>
        <section className="card"><h2>SiteProof team</h2><p className="sm mute">Operations, payments and finance.</p><Link className="btn alt" href="/signin/admin">Admin sign-in</Link></section>
      </div>
    </div>
  );
}
