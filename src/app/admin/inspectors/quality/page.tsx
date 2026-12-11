import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { Chip, Clip, Pid, pidHref } from "@/components/ui";
import { Score } from "@/components/InspectorBits";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { INS_ST, loadInspectors, mask } from "@/lib/inspectors";
import { ngn, when } from "@/lib/format";
import { F, reveal } from "@/lib/crypto";

export const metadata = { title: "Inspectors and payouts" };
const PST: Record<string, [string, string]> = { pending: ["Waiting for verification", "act"], verified: ["Waiting for confirmation", "act"], confirmed: ["Paid", "done"] };

export default async function Page() {
  const a = await requireAdmin("inspectors");
  const seeBank = can(a.adminRole, "onboard") || can(a.adminRole, "confirm");
  const payLink = can(a.adminRole, "verify") || can(a.adminRole, "confirm");
  const { list, payouts, projects, stages, users } = await loadInspectors();
  return (
    <AdminShell a={a} title="Inspectors and payouts" current="/admin/inspectors/quality">
      <section className="card"><h2>Inspector quality</h2>
        <div className="scroll"><table className="stack list"><thead><tr><th>Inspector</th><th>Type</th><th>Status</th><th className="r">Jobs</th><th className="r">On time</th><th className="r">Disputes</th><th className="r">Spot-check mismatches</th><th>Score</th></tr></thead><tbody>
          {list.map(({ u, p, stats }) => (
            <tr key={u.id}>
              <td data-l="Inspector" className="g"><Link className="rowgo" href={`/admin/inspectors/${u.id}`}><Clip t={u.name} w="n" /></Link></td>
              <td data-l="Type" className="sm g"><Clip t={p?.inspectorType} w="n" /></td>
              <td data-l="Status"><Chip c={INS_ST[u.status][1]}>{INS_ST[u.status][0]}</Chip></td>
              <td data-l="Jobs" className="r num">{stats.jobs}</td>
              <td data-l="On time" className="r num">{stats.jobs ? Math.round(stats.rate * 100) + "%" : "–"}</td>
              <td data-l="Disputes" className="r num">{stats.disputes}</td>
              <td data-l="Mismatches" className="r num">{stats.mismatch}</td>
              <td data-l="Score" style={{ minWidth: 140 }}><Score s={stats} /></td>
            </tr>
          ))}
        </tbody></table></div>
        <p className="sm mute" style={{ marginTop: 8 }}>Score = on-time rate, minus 8 per dispute, minus 25 per spot-check mismatch. Best inspectors get more jobs.</p>
      </section>
      <section className="card"><div className="row between"><h2>Inspector payouts</h2>{payLink ? <Link className="btn small alt" href="/admin/payments">Verify or confirm in Payments</Link> : null}</div>
        {payouts.length ? <div className="scroll"><table className="stack list"><thead><tr><th>Inspector</th><th>Job</th><th>Date</th><th className="r">Amount</th><th>Status</th></tr></thead><tbody>
          {payouts.sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).map((x) => {
            const u = users.find((v) => v.id === x.payeeId), p = list.find((v) => v.u.id === x.payeeId)?.p;
            const pr = projects.find((v) => v.id === x.projectId), st = stages.find((v) => v.id === x.stageId);
            return (
              <tr key={x.id}>
                <td data-l="Inspector" className="g"><Clip t={u?.name} w="n" title={seeBank && p?.bankName ? `${u?.name} · ${p.bankName} ${mask(reveal(p.bankAccount, F.inspectorBank))}` : undefined} /></td>
                <td data-l="Job" className="sm">{pr ? <Pid code={pr.code} href={pidHref("admin", pr.id)} /> : null}{st ? ` stage ${st.idx + 1}` : ""}</td>
                <td data-l="Date" className="sm num">{when(x.createdAt)}</td>
                <td data-l="Amount" className="r num">{ngn(x.amount)}</td>
                <td data-l="Status"><Chip c={PST[x.status]?.[1] ?? ""}>{PST[x.status]?.[0] ?? x.status}</Chip></td>
              </tr>
            );
          })}
        </tbody></table></div> : <p className="mute">No payouts yet.</p>}
      </section>
    </AdminShell>
  );
}
