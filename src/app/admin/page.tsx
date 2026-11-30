import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { DueCard } from "@/components/DueCard";
import { Bars, Notes, Tile } from "@/components/ui";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { allProjects, notesFor } from "@/lib/queries";
import { allEarnings } from "@/domain/reports";
import { feeKobo, ngn } from "@/lib/format";
import { REPORTING } from "@/lib/config";

export const metadata = { title: "Admin dashboard" };

export default async function Page() {
  const a = await requireAdmin();
  const role = a.adminRole!;
  const [ps, ss, pays, ins, owners, inspectors] = await Promise.all([
    allProjects(), db.select().from(schema.stages), db.select().from(schema.payments), db.select().from(schema.inspections),
    db.select().from(schema.users).where(eq(schema.users.kind, "owner")), db.select().from(schema.users).where(eq(schema.users.kind, "inspector")),
  ]);
  const queue: { k: string; title: string; sub: string; href: string }[] = [];
  const P = (id: string) => ps.find((p) => p.id === id)!;
  if (can(role, "accept")) ps.filter((p) => p.status === "submitted").forEach((p) => queue.push({ k: "a" + p.id, title: "Review the build plan and accept the project", sub: `${p.code} ${p.name}`, href: `/admin/projects/${p.id}` }));
  if (can(role, "kyc")) owners.filter((o) => o.status === "pending").forEach((o) => queue.push({ k: "o" + o.id, title: "Approve the new owner", sub: `${o.name} · NIN and BVN verified`, href: "/admin/owners" }));
  if (can(role, "onboard")) inspectors.filter((i) => i.status === "pending").forEach((i) => queue.push({ k: "i" + i.id, title: "Validate the inspector", sub: i.name, href: "/admin/inspectors" }));
  if (can(role, "project")) {
    ss.filter((s) => s.status === "requested").forEach((s) => queue.push({ k: "r" + s.id, title: "Assign an inspector", sub: `${P(s.projectId).code} stage ${s.idx + 1}: ${s.name}`, href: `/admin/projects/${s.projectId}#s${s.idx + 1}` }));
    ins.filter((x) => x.status === "submitted").forEach((x) => queue.push({ k: "p" + x.id, title: "Review and publish the report", sub: `${P(x.projectId).code} · ${x.kind}`, href: `/admin/projects/${x.projectId}` }));
    ss.filter((s) => s.status === "disputed").forEach((s) => queue.push({ k: "d" + s.id, title: "Assign a different inspector to re-check", sub: `${P(s.projectId).code} stage ${s.idx + 1}`, href: `/admin/projects/${s.projectId}#s${s.idx + 1}` }));
    ss.filter((s) => s.status === "decision").forEach((s) => queue.push({ k: "x" + s.id, title: "Decide the dispute", sub: `${P(s.projectId).code} stage ${s.idx + 1}`, href: `/admin/projects/${s.projectId}#s${s.idx + 1}` }));
  }
  const toVerify = pays.filter((p) => p.status === "pending"), toConfirm = pays.filter((p) => p.status === "verified");
  if (can(role, "verify")) toVerify.forEach((p) => queue.push({ k: "v" + p.id, title: `Verify ${p.kind} payment`, sub: `${P(p.projectId).code} · ${ngn(p.amount)}`, href: "/admin/payments" }));
  if (can(role, "confirm")) toConfirm.filter((p) => p.verifiedBy !== a.id).forEach((p) => queue.push({ k: "c" + p.id, title: `Confirm ${p.kind} payment`, sub: `${P(p.projectId).code} · ${ngn(p.amount)}`, href: "/admin/payments" }));
  const fin = can(role, "earnings") ? await allEarnings() : null;
  const sum = (a: typeof ss) => a.reduce((t, s) => t + s.amount, 0);
  const fees = (await db.select().from(schema.fees)).filter((f) => f.kind !== "escrow").reduce((t, f) => t + feeKobo(f, REPORTING.ngnPerGbp), 0);
  return (
    <AdminShell a={a} title="Overview" current="/admin">
      <section className="card">Hello, {a.name.split(" ")[0]}. {queue.length ? <b>{queue.length} item{queue.length === 1 ? "" : "s"} need{queue.length === 1 ? "s" : ""} you.</b> : "Nothing needs you right now."}</section>
      {can(role, "project") ? <DueCard projectIds={ps.map((p) => p.id)} who="admin" /> : null}
      <div className="tiles">
        {fin ? <Tile k="Company share" v={`${fin.share.toFixed(1)}%`} s={`${ngn(fin.total.kept)} kept of ${ngn(fin.total.revenue)}`} href="/admin/earnings" /> : null}
        {role !== "finance" ? <Tile k="Active projects" v={ps.filter((p) => p.status === "active").length} s={`${ps.length} total`} /> : null}
        {role !== "project" ? <Tile k="Released to contractors" v={ngn(sum(ss.filter((s) => s.status === "paid")))} s="Confirmed by the escrow partner" /> : null}
        {role !== "project" ? <Tile k="SiteProof fees charged" v={ngn(fees)} s="Setup and inspections" /> : null}
        {role !== "finance" ? <Tile k="Reports to review" v={ins.filter((x) => x.status === "submitted").length} s="Check, spot-check if needed, publish" /> : null}
        <Tile k="Payments to verify" v={toVerify.length} s={toVerify.length ? ngn(toVerify.reduce((t, p) => t + p.amount, 0)) : "Nothing waiting"} />
        <Tile k="Payments to confirm" v={toConfirm.length} s={toConfirm.length ? ngn(toConfirm.reduce((t, p) => t + p.amount, 0)) : "Nothing waiting"} />
      </div>
      <div className="grid2">
        <section className="card"><h2>Work queue</h2>
          {queue.length ? queue.map((q) => <div className="q" key={q.k}><div><b>{q.title}</b><div className="sm mute">{q.sub}</div></div><Link className="btn act small" href={q.href}>Open</Link></div>) : <p className="sm mute">All clear.</p>}
        </section>
        {role !== "finance" ? <section className="card"><h2>Stages by status</h2><Bars rows={[["Awaiting funding", ss.filter((s) => ["unfunded", "funding"].includes(s.status)).length], ["Building", ss.filter((s) => s.status === "funded").length], ["Inspection", ss.filter((s) => ["requested", "inspecting", "review"].includes(s.status)).length], ["With owner", ss.filter((s) => s.status === "report").length], ["Disputed", ss.filter((s) => ["disputed", "reinspect", "decision"].includes(s.status)).length], ["Paid", ss.filter((s) => s.status === "paid").length]]} /></section> : null}
        {role !== "project" ? <section className="card"><h2>Payment approvals</h2><Bars rows={[["Waiting for verification", toVerify.length], ["Waiting for confirmation", toConfirm.length], ["Completed", pays.filter((p) => p.status === "confirmed").length]]} /></section> : null}
        <section className="card"><h2>Your notifications</h2><Notes notes={await notesFor(a.id, 6)} /></section>
      </div>
    </AdminShell>
  );
}
