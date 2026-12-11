import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip } from "@/components/ui";
import { Score } from "@/components/InspectorBits";
import { validateInspectorAction } from "@/app/actions";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { INS_ST, loadInspectors, mask } from "@/lib/inspectors";
import { maskNin } from "@/lib/format";
import { F, reveal } from "@/lib/crypto";

export const metadata = { title: "All inspectors" };
const TABS: [string, string][] = [["all", "All"], ["active", "Active"], ["pending", "Awaiting validation"], ["invited", "Invited"]];

export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const a = await requireAdmin("inspectors");
  const f = (await searchParams).s ?? "all";
  const full = can(a.adminRole, "inspectorPrivate"), onboard = can(a.adminRole, "onboard");
  const { list } = await loadInspectors();
  const shown = list.filter((x) => f === "all" || x.u.status === f);
  return (
    <AdminShell a={a} title="All inspectors" current="/admin/inspectors">
      <section className="card">
        <div className="row between"><p className="sm mute" style={{ margin: 0 }}>{full ? "You can see private details and credentials." : "Credentials, home address, bank details, guarantor and NIN are visible to the Super admin only."}</p>
          <div className="row" style={{ gap: 6 }}>{TABS.map(([k, l]) => <Link key={k} className={`btn small ${k === f ? "" : "alt"}`} href={k === "all" ? "/admin/inspectors" : `/admin/inspectors?s=${k}`}>{l} {list.filter((x) => k === "all" || x.u.status === k).length}</Link>)}</div></div>
      </section>
      {shown.length ? <div className="grid2">{shown.map(({ u, p, stats, creds }) => (
        <section className="card" key={u.id}>
          <div className="row between" style={{ alignItems: "flex-start" }}><div><h2>{u.name}</h2><p className="sm mute" style={{ margin: 0 }}>{p?.inspectorType}{p?.certName ? ` · ${p.certName}` : ""}{p?.corenNumber ? ` No. ${p.corenNumber}` : ""}</p></div><Chip c={INS_ST[u.status][1]}>{INS_ST[u.status][0]}</Chip></div>
          <div className="kv"><span className="mute">Contact</span><span>{u.username ? "@" + u.username + " · " : ""}{u.email}{u.phone ? " · " + u.phone : ""}</span></div>
          <div className="kv"><span className="mute">Jobs</span><span className="num">{stats.jobs}{stats.jobs ? ` · ${Math.round(stats.rate * 100)}% on time` : ""}</span></div>
          <div className="kv"><span className="mute">Score</span><span style={{ minWidth: 140 }}><Score s={stats} /></span></div>
          {full ? <>
            <div className="kv"><span className="mute">Address</span><span>{p?.residentialAddress ?? "–"}</span></div>
            <div className="kv"><span className="mute">Payout account</span><span>{p?.bankName ? `${p.bankName} ${mask(reveal(p.bankAccount, F.inspectorBank))}` : "–"}</span></div>
            <div className="kv"><span className="mute">Guarantor</span><span>{p?.guarantorName ?? "–"} {p?.guarantorPhone ?? ""}</span></div>
            <div className="kv"><span className="mute">NIN · credentials</span><span>{maskNin(reveal(p?.nin, F.nin))} · {creds.length} file{creds.length === 1 ? "" : "s"}</span></div>
          </> : null}
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="btn small alt" href={`/admin/inspectors/${u.id}`}>Profile</Link>
            {u.status === "pending" && onboard ? <ActionForm action={validateInspectorAction} hidden={{ id: u.id }}><Submit small>Validate</Submit></ActionForm> : null}
          </div>
        </section>
      ))}</div> : <section className="card"><p className="mute">No inspectors in this view.</p></section>}
    </AdminShell>
  );
}
