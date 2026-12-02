import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { Bars, Notes, Tile } from "@/components/ui";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { allProjects, notesFor } from "@/lib/queries";
import { allEarnings } from "@/domain/reports";
import { feeKobo, ngn, when } from "@/lib/format";
import { REPORTING } from "@/lib/config";

export const metadata = { title: "Admin dashboard" };

export default async function Page() {
  const a = await requireAdmin();
  const role = a.adminRole!;
  const [ps, ss, pays, ins, owners, inspectors, feeRows, disputes, activity] = await Promise.all([
    allProjects(), db.select().from(schema.stages), db.select().from(schema.payments), db.select().from(schema.inspections),
    db.select().from(schema.users).where(eq(schema.users.kind, "owner")), db.select().from(schema.users).where(eq(schema.users.kind, "inspector")),
    db.select().from(schema.fees), db.select().from(schema.disputes), (can(role, "audit") ? db.select().from(schema.auditLog) : db.select().from(schema.auditLog).where(eq(schema.auditLog.actorId, a.id))).orderBy(desc(schema.auditLog.at)).limit(6),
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
  const fk = (f: (typeof feeRows)[number]) => feeKobo(f, REPORTING.ngnPerGbp);
  const fees = feeRows.filter((f) => f.kind !== "escrow").reduce((t, f) => t + fk(f), 0);
  const done = ins.filter((x) => x.submittedAt), onTime = done.filter((x) => x.submittedAt! <= x.deadline).length;
  const openDisputes = disputes.filter((d) => !d.decision).length;
  const feeBy = (k: string) => feeRows.filter((f) => f.kind === k).reduce((t, f) => t + (k === "escrow" ? f.marginAmount ?? 0 : fk(f)), 0);
  const live = ps.filter((p) => p.status === "active" || p.status === "complete");
  return (
    <AdminShell a={a} title="Overview" current="/admin">
      <section className="card">Hello, {a.name.split(" ")[0]}. {queue.length ? <b>{queue.length} item{queue.length === 1 ? "" : "s"} need{queue.length === 1 ? "s" : ""} you.</b> : "Nothing needs you right now."}</section>
      <div className="tiles">
        {fin ? <Tile k="Company share" v={`${fin.share.toFixed(1)}%`} s={`${ngn(fin.total.kept)} kept of ${ngn(fin.total.revenue)}`} href="/admin/earnings" /> : null}
        {role !== "finance" ? <Tile k="Active projects" v={ps.filter((p) => p.status === "active").length} s={`${ps.length} total`} /> : null}
        {role !== "project" ? <Tile k="Released to contractors" v={ngn(sum(ss.filter((s) => s.status === "paid")))} s="Confirmed by the escrow partner" /> : null}
        {role !== "project" ? <Tile k="SiteProof fees charged" v={ngn(fees)} s="Setup and inspections" /> : null}
        {role !== "finance" ? <Tile k="Reports to review" v={ins.filter((x) => x.status === "submitted").length} s="Check, spot-check if needed, publish" /> : null}
        <Tile k="Payments to verify" v={toVerify.length} s={toVerify.length ? ngn(toVerify.reduce((t, p) => t + p.amount, 0)) : "Nothing waiting"} />
        {role !== "finance" ? <Tile k="Inspections on time" v={done.length ? `${Math.round((onTime / done.length) * 100)}%` : "–"} s={`${onTime} of ${done.length} submitted before the deadline`} /> : null}
        {role !== "finance" ? <Tile k="Open disputes" v={openDisputes} s={openDisputes ? "Re-inspection or decision pending" : "None open"} /> : null}
        {role !== "finance" ? <Tile k="Inspectors" v={inspectors.filter((i) => i.status === "active").length} s={`${inspectors.filter((i) => i.status === "pending").length} waiting for validation`} /> : null}
        {role !== "project" ? <Tile k="Held by escrow partner" v={ngn(sum(ss.filter((s) => !["unfunded", "funding", "paid"].includes(s.status))))} s="Client money, not SiteProof's" /> : null}
        <Tile k="Owners" v={owners.filter((o) => o.status === "active").length} s={`${owners.filter((o) => o.status === "pending").length} waiting for approval`} />
        <Tile k="Payments to confirm" v={toConfirm.length} s={toConfirm.length ? ngn(toConfirm.reduce((t, p) => t + p.amount, 0)) : "Nothing waiting"} />
      </div>
      <div className="dash">
        <section className="card"><h2>Work queue</h2>
          {queue.length ? queue.map((q) => <div className="q" key={q.k}><div><b>{q.title}</b><div className="sm mute">{q.sub}</div></div><Link className="btn act small" href={q.href}>Open</Link></div>) : <p className="sm mute">All clear.</p>}
        </section>
        {role !== "finance" ? <section className="card"><h2>Stages by status</h2><Bars rows={[["Awaiting funding", ss.filter((s) => ["unfunded", "funding"].includes(s.status)).length], ["Building", ss.filter((s) => s.status === "funded").length], ["Inspection", ss.filter((s) => ["requested", "inspecting", "review"].includes(s.status)).length], ["With owner", ss.filter((s) => s.status === "report").length], ["Disputed", ss.filter((s) => ["disputed", "reinspect", "decision"].includes(s.status)).length], ["Paid", ss.filter((s) => s.status === "paid").length]]} /></section> : null}
        {role !== "project" ? <section className="card"><h2>Payment approvals</h2><Bars rows={[["Waiting for verification", toVerify.length], ["Waiting for confirmation", toConfirm.length], ["Completed", pays.filter((p) => p.status === "confirmed").length]]} /></section> : null}
        {role !== "finance" ? <section className="card"><h2>Project progress</h2>{live.length ? <Bars rows={live.map((p) => { const m = ss.filter((s) => s.projectId === p.id); return [`${p.code}`, m.length ? Math.round((m.filter((s) => s.status === "paid").length / m.length) * 100) : 0] as [string, number]; })} fmt={(v) => `${v}%`} /> : <p className="sm mute">No active projects yet.</p>}<p className="sm mute" style={{ marginTop: 8 }}>Share of stages paid on each project.</p></section> : null}
        {role !== "finance" ? <section className="card"><h2>Inspections by type</h2><Bars rows={[["Standard", ins.filter((x) => x.kind === "standard").length], ["Spot-check", ins.filter((x) => x.kind === "spot").length], ["Re-inspection", ins.filter((x) => x.kind === "reinspect").length], ["Published", ins.filter((x) => x.status === "published").length], ["In progress", ins.filter((x) => x.status === "assigned" || x.status === "submitted").length]]} /></section> : null}
        {role !== "project" ? <section className="card"><h2>Fees by type</h2><Bars rows={[["Setup", feeBy("setup")], ["Inspection", feeBy("inspection")], ["Spot-check", feeBy("spot")], ["Re-inspection", feeBy("reinspect")], ["Escrow margin", feeBy("escrow")]]} fmt={ngn} /></section> : null}
        <section className="card"><h2>{can(role, "audit") ? "Recent activity" : "Your recent actions"}</h2>{activity.length ? activity.map((x) => <div className="kv" key={x.id}><span><b>{x.action}</b><span className="sm mute" style={{ display: "block" }}>{x.actorLabel}{x.detail ? " · " + x.detail : ""}</span></span><span className="sm mute">{when(x.at)}</span></div>) : <p className="sm mute">No activity yet.</p>}{can(role, "audit") ? <Link className="btn alt small" href="/admin/audit" style={{ marginTop: 10 }}>Full audit log</Link> : null}</section>
        <section className="card"><h2>Your notifications</h2><Notes notes={await notesFor(a.id, 6)} /></section>
      </div>
    </AdminShell>
  );
}
