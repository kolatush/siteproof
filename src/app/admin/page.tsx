import Link from "next/link";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/AdminShell";
import { Bars, Clip, Notes, Pid, pidHref, STAGE, Tile } from "@/components/ui";
import { requireAdmin } from "@/lib/adminGuard";
import { ADMIN_ROLES, can } from "@/lib/rbac";
import { notesFor } from "@/lib/queries";
import { allEarnings } from "@/domain/reports";
import { loadInspectors } from "@/lib/inspectors";
import { adminData } from "@/lib/adminData";
import { feeKobo, ngn, when } from "@/lib/format";
import { REPORTING } from "@/lib/config";

export const metadata = { title: "Admin dashboard" };

/* Same tiles, wording and panels per role as the prototype's admin dashboard. */
const BUCKETS: [string, string[], string][] = [
  ["Awaiting funding", ["unfunded", "funding", "advance"], "funding"], ["Building", ["funded"], "building"], ["Inspection under way", ["requested", "inspecting"], "inspection"],
  ["SiteProof review", ["review"], "review"], ["With owner", ["report"], "owner"], ["Disputed or on hold", ["disputed", "reinspect", "decision", "hold"], "disputed"],
  ["Approved, releasing", ["approved"], "approved"], ["Paid", ["paid"], "paid"],
];
const FIN_RE = /fund|release|paid|payment|fee|payout|report export/i;

export default async function Page() {
  const a = await requireAdmin();
  const d = await adminData(a), R = d.role;
  const { ps, ss, ins, pays, inspectors, admins, feeRows, queue, funds, toVerify, toConfirm } = d;
  const prj = can(R, "project") || can(R, "accept"), pay = can(R, "verify") || can(R, "confirm");
  const L = (ok: boolean, href: string) => (ok ? href : undefined);
  const s$ = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const sum = (x: { amount: number }[]) => x.reduce((t, v) => t + v.amount, 0);
  const paid = ss.filter((s) => s.status === "paid"), held = ss.filter((s) => !["unfunded", "paid"].includes(s.status));
  const cur = (pid: string) => ss.filter((s) => s.projectId === pid).sort((x, y) => x.idx - y.idx).find((s) => s.status !== "paid");
  const activeP = ps.filter((p) => p.status !== "rejected" && cur(p.id));
  const fk = (f: (typeof feeRows)[number]) => feeKobo(f, REPORTING.ngnPerGbp);
  const fees = feeRows.filter((f) => f.kind !== "escrow").reduce((t, f) => t + fk(f), 0);
  const actIns = inspectors.filter((i) => i.status === "active");
  const done = ins.filter((x) => x.submittedAt), ontime = done.filter((x) => x.submittedAt! <= x.deadline).length;
  const disputes = ss.filter((s) => ["disputed", "reinspect", "decision", "hold"].includes(s.status)).length;
  const due = pays.filter((p) => p.kind === "payout" && (p.status === "pending" || p.status === "verified"));
  const visits = ins.filter((x) => x.status === "assigned"), requested = ss.filter((s) => s.status === "requested").length;
  const fin = can(R, "earnings") ? await allEarnings() : null;
  const hour = Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const count = queue.length;

  const T: Record<string, ReactNode> = {
    projects: <Tile key="projects" k="Active projects" v={activeP.length} s={`${ps.length - activeP.length} complete · ${ps.length} total`} href={L(prj, "/admin/projects")} />,
    released: <Tile key="released" k="Released to contractors" v={ngn(sum(paid))} s={`${s$(paid.length, "stage")}, confirmed by the partner`} href={L(pay, "/admin/payments?f=done")} />,
    held: <Tile key="held" k="Funded with escrow partner" v={ngn(sum(held))} s={`${s$(held.length, "stage")} · held by the partner, not SiteProof`} href={L(can(R, "reports"), "/admin/reports?r=escrow")} />,
    fees: <Tile key="fees" k="SiteProof fees charged" v={ngn(fees)} s="Setup and inspection fees" href={L(can(R, "reports"), "/admin/reports?r=revenue")} />,
    ontime: <Tile key="ontime" k="Inspections on time" v={done.length ? `${Math.round((ontime / done.length) * 100)}%` : "–"} s={`${ontime} of ${done.length} within 72 hours · target 90%`} href={L(can(R, "inspectors"), "/admin/inspectors/quality")} />,
    disputes: <Tile key="disputes" k="Open disputes" v={disputes} s={disputes ? "Frozen until a decision" : "No stage is frozen"} href={L(prj, "/admin/projects?sg=disputed")} />,
    inspectors: <Tile key="inspectors" k="Inspectors" v={`${actIns.length} active`} s={`${inspectors.length - actIns.length} onboarding`} href={L(can(R, "inspectors"), "/admin/inspectors")} />,
    payouts: <Tile key="payouts" k="Inspector payouts due" v={ngn(sum(due))} s={`${s$(due.length, "payout")} · pay within 48 hours`} href={L(pay, "/admin/payments?f=open")} />,
    visits: <Tile key="visits" k="Visits in progress" v={visits.length} s={`${s$(requested, "request")} waiting for an inspector`} href={L(can(R, "project"), "/admin/inspections?f=open")} />,
    reports: <Tile key="reports" k="Reports to review" v={ss.filter((s) => s.status === "review").length} s="Check, spot-check if flagged, publish" href="/admin/queue" />,
    toverify: <Tile key="toverify" k="Payments to verify" v={toVerify.length} s={toVerify.length ? `${ngn(sum(toVerify))} waiting for a Project admin` : "Nothing waiting"} href={L(pay, "/admin/payments?f=pending")} />,
    toconfirm: <Tile key="toconfirm" k="Payments to confirm" v={toConfirm.length + funds.length} s={toConfirm.length || funds.length ? [funds.length ? `${s$(funds.length, "funding")} to verify (starts the stage)` : "", toConfirm.length ? `${ngn(sum(toConfirm))} payouts verified` : ""].filter(Boolean).join(" · ") : "Nothing waiting"} href={L(pay, "/admin/payments?f=open")} />,
    share: fin ? <Tile key="share" k="Company share" v={`${fin.share.toFixed(1)}%`} s={`${ngn(fin.total.kept)} kept of ${ngn(fin.total.revenue)} revenue`} href="/admin/earnings" /> : null,
    team: <Tile key="team" k="Admins" v={`${admins.filter((x) => x.status !== "disabled").length} active`} s={`${admins.filter((x) => x.status === "disabled").length} disabled`} href={L(can(R, "admins"), "/admin/accounts")} />,
  };
  const TILES = { super: ["projects", "released", "held", "fees", "share", "ontime", "disputes", "inspectors", "payouts", "toconfirm", "team"], project: ["projects", "visits", "reports", "ontime", "disputes", "inspectors", "toverify"], finance: ["share", "released", "held", "fees", "payouts", "toverify", "toconfirm"] }[R];

  const quality = can(R, "inspectors") || R === "project" ? (await loadInspectors()).list.filter((x) => x.u.status === "active") : [];
  const act = d.audit.filter((x) => (R === "finance" ? FIN_RE.test(x.action) : R === "project" ? !FIN_RE.test(x.action) : true)).slice(0, 7);
  const toV = toVerify.length, toC = toConfirm.length, completed = pays.filter((p) => p.status === "confirmed").length;
  const C: Record<string, ReactNode> = {
    notes: <section className="card" key="notes"><h2>Your notifications</h2><p className="sm mute">Emails also go to your inbox. WhatsApp alerts are shown here until WhatsApp is connected.</p><Notes notes={await notesFor(a.id, 4)} /></section>,
    need: <section className="card" key="need"><div className="row between"><h2>Needs attention</h2><Link className="btn alt" href="/admin/queue">Work queue</Link></div>
      {queue.slice(0, 6).map((x) => <div className="kv" key={x.k} style={{ gridTemplateColumns: "minmax(7.5em,1fr) minmax(0,1.6fr)" }}><span>{x.need[0]}</span><span className="mute" style={{ textAlign: "right" }}>{x.need[1]}</span></div>)}
      {count ? null : <p className="mute sm">All clear.</p>}{count > 6 ? <p className="sm mute" style={{ marginTop: 6 }}>and {count - 6} more in the work queue</p> : null}</section>,
    stages: <section className="card" key="stages"><h2>Stages by status</h2><p className="sm mute">All {ss.length} stages across {s$(ps.length, "project")}. Pink marks stages waiting on SiteProof.</p>
      <Bars rows={BUCKETS.map(([l, k]) => [l, ss.filter((s) => k.includes(s.status)).length] as [string, number])} hi={(l) => ["SiteProof review", "Disputed or on hold", "Approved, releasing"].includes(l)} links={(l) => (prj ? `/admin/projects?sg=${BUCKETS.find((b) => b[0] === l)![2]}` : null)} /></section>,
    progress: <section className="card" key="progress"><h2>Project progress</h2><p className="sm mute">Stages paid out of each project&apos;s total.</p>
      <Bars rows={ps.filter((p) => p.status !== "rejected").map((p) => { const m = ss.filter((s) => s.projectId === p.id); return [p.code, m.length ? Math.round((m.filter((s) => s.status === "paid").length / m.length) * 100) : 0] as [string, number]; })} max={100} fmt={(v) => `${v}%`} links={(l) => { const p = ps.find((x) => x.code === l); return p && prj ? `/admin/projects/${p.id}` : null; }} />
      <div style={{ marginTop: 8 }}>{ps.filter((p) => p.status !== "rejected").map((p) => { const c = cur(p.id); return <div className="kv" key={p.id}><span style={{ minWidth: 0, whiteSpace: "nowrap", display: "flex", gap: 6, alignItems: "baseline", overflow: "hidden" }}><Pid code={p.code} href={pidHref("admin", p.id)} /><Clip t={p.name} /></span><span className="sm" style={{ whiteSpace: "nowrap" }}>{p.status === "submitted" ? "Awaiting acceptance" : c ? STAGE[c.status][0] : "Complete"}</span></div>; })}</div></section>,
    activity: <section className="card" key="activity"><h2>{R === "finance" ? "Recent financial activity" : R === "project" ? "Recent project activity" : "Recent activity"}</h2>
      {act.length ? act.map((x) => <div className="kv" key={x.id}><span style={{ minWidth: 0 }}><b>{x.action}</b><span className="mute clip" style={{ display: "block", maxWidth: "100%" }} title={`${x.actorLabel}${x.detail ? " · " + x.detail : ""}`}>{x.actorLabel}{x.detail ? " · " + x.detail : ""}</span></span><span className="mute num">{when(x.at)}</span></div>) : <p className="sm mute">No activity yet.</p>}
      {can(R, "audit") ? <Link className="btn alt" href="/admin/audit" style={{ marginTop: 10 }}>Full audit log</Link> : null}</section>,
    quality: <section className="card" key="quality"><h2>Inspector quality scores</h2><p className="sm mute">On-time rate minus penalties for disputes and spot-check mismatches.</p>
      <Bars rows={quality.map((x) => [x.u.name, x.stats.score] as [string, number])} max={100} links={() => (can(R, "inspectors") ? "/admin/inspectors/quality" : null)} /></section>,
    feesby: <section className="card" key="feesby"><h2>Fees by type</h2><p className="sm mute">SiteProof&apos;s own charges to owners, in naira.</p>
      <Bars rows={([["Setup fees", "setup"], ["Inspections", "inspection"], ["Spot-checks", "spot"], ["Re-inspections", "reinspect"]] as const).map(([l, k]) => [l, feeRows.filter((f) => f.kind === k).reduce((t, f) => t + fk(f), 0)] as [string, number])} fmt={ngn} links={() => (can(R, "reports") ? "/admin/reports?r=revenue" : null)} /></section>,
    paystate: <section className="card" key="paystate"><h2>Payment approvals</h2><p className="sm mute">Every payment needs a Project admin to verify it and a different admin to confirm it.</p>
      <Bars rows={[["Waiting for verification", toV], ["Waiting for confirmation", toC], ["Completed", completed]]} hi={(l) => l === "Waiting for confirmation"} links={(l) => (pay ? `/admin/payments?f=${l === "Completed" ? "done" : l === "Waiting for verification" ? "pending" : "verified"}` : null)} />
      {pay ? <Link className="btn alt" href="/admin/payments" style={{ marginTop: 10 }}>Open payments</Link> : null}</section>,
    insp: <section className="card" key="insp"><h2>Inspections by type</h2><p className="sm mute">Every visit SiteProof has assigned, including spot-checks and re-inspections.</p>
      <Bars rows={([["Standard", "standard"], ["Spot-checks", "spot"], ["Re-inspections", "reinspect"]] as const).map(([l, k]) => [l, ins.filter((x) => x.kind === k).length] as [string, number])} links={() => (can(R, "project") ? "/admin/inspections" : null)} />
      {can(R, "project") ? <Link className="btn alt" href="/admin/inspections" style={{ marginTop: 10 }}>All inspections</Link> : null}</section>,
    money: <section className="card" key="money"><h2>Released per project</h2><p className="sm mute">Confirmed releases against each project&apos;s total, in naira.</p>
      <Bars rows={ps.filter((p) => p.status !== "rejected").map((p) => { const m = ss.filter((s) => s.projectId === p.id), tot = sum(m), rel = sum(m.filter((s) => s.status === "paid")); return [p.code, tot ? Math.round((rel / tot) * 100) : 0] as [string, number]; })} max={100} fmt={(v) => `${v}%`} links={() => (can(R, "reports") ? "/admin/reports?r=escrow" : null)} /></section>,
  };
  const CARDS = { super: ["notes", "need", "stages", "progress", "activity", "quality", "feesby", "paystate", "insp"], project: ["need", "stages", "progress", "insp", "quality", "activity"], finance: ["need", "paystate", "money", "feesby", "activity"] }[R];
  return (
    <AdminShell a={a} title="Overview" current="/admin">
      <section className="card row between hello"><span>{greet}, {a.name.split(" ")[0]} ({ADMIN_ROLES[R].title}). {count ? <b>{count} item{count === 1 ? "" : "s"} need{count === 1 ? "s" : ""} you</b> : "Nothing needs you right now."}{visits.length && R !== "finance" ? ` · ${s$(visits.length, "visit")} in progress` : ""}</span>
        {count ? <Link className="btn act" href="/admin/queue">Open work queue</Link> : null}</section>
      <div className="tiles">{TILES.map((k) => T[k])}</div>
      <div className="dash">{CARDS.map((k) => C[k])}</div>
    </AdminShell>
  );
}
