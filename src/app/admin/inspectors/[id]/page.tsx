import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip, Clip, Pid, pidHref } from "@/components/ui";
import { Score } from "@/components/InspectorBits";
import { resendInspectorInviteAction, validateInspectorAction } from "@/app/actions";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { INS_ST, loadInspectors, mask } from "@/lib/inspectors";
import { maskNin } from "@/lib/format";
import { ngn, when } from "@/lib/format";
import { F, reveal } from "@/lib/crypto";

export const metadata = { title: "Inspector profile" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireAdmin("inspectors");
  const { id } = await params;
  const { list, projects, stages } = await loadInspectors();
  const x = list.find((v) => v.u.id === id);
  if (!x) notFound();
  const { u, p, stats, creds, inspections, payouts } = x;
  const full = can(a.adminRole, "inspectorPrivate");
  return (
    <AdminShell a={a} title={u.name} current="/admin/inspectors">
      <p className="sm"><Link href="/admin/inspectors">All inspectors</Link></p>
      <div className="grid2">
        <section className="card">
          <div className="row between"><h2>Profile</h2><Chip c={INS_ST[u.status][1]}>{INS_ST[u.status][0]}</Chip></div>
          {p?.photoKey ? <img className="avatar" src={`/api/files/${p.photoKey}`} alt={`${u.name}, profile photo`} style={{ margin: "8px 0" }} /> : <p className="sm mute">No profile photo yet.</p>}
          <div className="kv"><span className="mute">Type</span><span>{p?.inspectorType}</span></div>
          <div className="kv"><span className="mute">Certification</span><span>{[p?.certName, p?.corenNumber ? `No. ${p.corenNumber}` : ""].filter(Boolean).join(" · ")} </span></div>
          <div className="kv"><span className="mute">Username</span><span>{u.username ? "@" + u.username : "Not chosen yet"}</span></div>
          <div className="kv"><span className="mute">Email</span><span>{u.email}</span></div>
          <div className="kv"><span className="mute">Phone</span><span>{u.phone ?? "–"}</span></div>
          {full ? <>
            <div className="kv"><span className="mute">Address</span><span>{p?.residentialAddress ?? "–"}</span></div>
            <div className="kv"><span className="mute">Payout account</span><span>{p?.bankName ? `${p.bankName} ${mask(reveal(p.bankAccount, F.inspectorBank))}` : "–"}</span></div>
            <div className="kv"><span className="mute">Guarantor</span><span>{p?.guarantorName ?? "–"} {p?.guarantorPhone ?? ""}</span></div>
            <div className="kv"><span className="mute">NIN</span><span>{maskNin(reveal(p?.nin, F.nin))}</span></div>
            <div className="kv"><span className="mute">Credentials</span><span>{creds.length ? creds.map((c) => <div key={c.id}><a href={`/api/files/${c.fileKey}`}>{c.label}</a></div>) : "None uploaded"}</span></div>
          </> : <p className="sm mute" style={{ marginTop: 8 }}>Credentials, home address, bank details, guarantor and NIN are visible to the Super admin only.</p>}
          {u.status === "invited" ? <div className="kv"><span className="mute">Invite</span><span>{!p?.inviteCodeHash ? `Code cancelled after ${p?.inviteTries ?? 0} wrong tries` : p.inviteExpiresAt && p.inviteExpiresAt.getTime() < Date.now() ? "Code expired" : `Waiting to accept${p.inviteTries ? ` · ${p.inviteTries} wrong ${p.inviteTries === 1 ? "try" : "tries"}` : ""}`}
            {can(a.adminRole, "onboard") ? <ActionForm action={resendInspectorInviteAction} hidden={{ id: u.id }} className="inline"><Submit small cls={!p?.inviteCodeHash ? "act" : "alt"}>Send a new code</Submit></ActionForm> : null}</span></div> : null}
          {u.status === "pending" && can(a.adminRole, "onboard") ? <div style={{ marginTop: 10 }}><ActionForm action={validateInspectorAction} hidden={{ id: u.id }}><Submit small>Validate</Submit></ActionForm></div> : null}
        </section>
        <section className="card"><h2>Quality</h2>
          <div className="kv"><span className="mute">Jobs submitted</span><span className="num">{stats.jobs}</span></div>
          <div className="kv"><span className="mute">On time (72 hours)</span><span className="num">{stats.jobs ? `${stats.onTime} of ${stats.jobs} · ${Math.round(stats.rate * 100)}%` : "–"}</span></div>
          <div className="kv"><span className="mute">Disputes</span><span className="num">{stats.disputes}</span></div>
          <div className="kv"><span className="mute">Spot-check mismatches</span><span className="num">{stats.mismatch}</span></div>
          <div className="kv"><span className="mute">Score</span><span style={{ minWidth: 140 }}><Score s={stats} /></span></div>
        </section>
      </div>
      <section className="card"><h2>Inspections</h2>
        {inspections.length ? <div className="scroll"><table className="stack list"><thead><tr><th>Project</th><th>Stage</th><th>Assigned</th><th>Submitted</th><th>Result</th></tr></thead><tbody>
          {inspections.sort((m, n) => n.assignedAt.getTime() - m.assignedAt.getTime()).map((i) => {
            const pr = projects.find((v) => v.id === i.projectId), st = stages.find((v) => v.id === i.stageId);
            return (
              <tr key={i.id}>
                <td data-l="Project">{pr ? <Pid code={pr.code} href={pidHref("admin", pr.id)} /> : null}</td>
                <td data-l="Stage" className="g"><Clip t={`${st ? `${st.idx + 1}. ${st.name}` : ""}${i.kind !== "standard" ? (i.kind === "spot" ? " · Spot-check" : " · Re-inspection") : ""}`} /></td>
                <td data-l="Assigned" className="sm">{when(i.assignedAt)}</td>
                <td data-l="Submitted" className="sm">{i.submittedAt ? <>{when(i.submittedAt)}{i.submittedAt > i.deadline ? <span className="bad"> · Late</span> : null}</> : <span className="mute">Not yet</span>}</td>
                <td data-l="Result">{i.verdict ? <Chip c={i.verdict === "pass" ? "done" : "hold"}>{i.verdict === "pass" ? "Pass" : "Fail"}</Chip> : <span className="sm mute">{i.status}</span>}</td>
              </tr>
            );
          })}
        </tbody></table></div> : <p className="mute">No inspections yet.</p>}
      </section>
      <section className="card"><h2>Payouts</h2>
        {payouts.length ? payouts.map((x) => <div className="kv" key={x.id}><span>{when(x.createdAt)} · {x.status === "confirmed" ? "Paid" : x.status === "verified" ? "Waiting for confirmation" : "Waiting for verification"}</span><span className="num">{ngn(x.amount)}</span></div>) : <p className="mute">No payouts yet.</p>}
      </section>
    </AdminShell>
  );
}
