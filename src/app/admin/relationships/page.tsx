import Link from "next/link";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { Chip, Due, PROJ, Pid, pidHref, SCHED, STAGE, Tile } from "@/components/ui";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { feeKobo, ngn } from "@/lib/format";
import { REPORTING } from "@/lib/config";
import type { Project, User } from "@/domain/common";

export const metadata = { title: "Owners and contractors" };

type Row = {
  p: Project; owner: User | undefined; contractor: User | undefined;
  budget: number; held: number; released: number; waiting: number; waitingN: number; fees: number; paidN: number; stagesN: number;
  cur: { idx: number; name: string; status: string } | undefined;
};
const HELD = ["funded", "requested", "inspecting", "review", "report", "approved", "disputed", "reinspect", "decision", "hold"];
const USER_ST: Record<string, [string, string]> = { active: ["Active", "done"], pending: ["Waiting for approval", "act"], invited: ["Invited", "todo"], disabled: ["Disabled", "hold"] };

export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string; q?: string; st?: string }> }) {
  const a = await requireAdmin(["project", "earnings"]);
  const { v = "owner", q = "", st = "" } = await searchParams;
  const [users, projects, stages, pays, fees] = await Promise.all([
    db.select().from(schema.users), db.select().from(schema.projects), db.select().from(schema.stages), db.select().from(schema.payments), db.select().from(schema.fees),
  ]);
  const U = (id: string | null) => users.find((u) => u.id === id);
  const rows: Row[] = projects.map((p) => {
    const ss = stages.filter((s) => s.projectId === p.id).sort((x, y) => x.idx - y.idx);
    const open = pays.filter((x) => x.projectId === p.id && x.kind !== "payout" && (x.status === "pending" || x.status === "verified"));
    const cur = ss.find((s) => s.status !== "paid");
    return {
      p, owner: U(p.ownerId), contractor: U(p.contractorId),
      budget: ss.reduce((t, s) => t + s.amount, 0),
      held: ss.filter((s) => HELD.includes(s.status)).reduce((t, s) => t + s.amount, 0),
      released: ss.filter((s) => s.status === "paid").reduce((t, s) => t + s.amount, 0),
      waiting: open.reduce((t, x) => t + x.amount, 0), waitingN: open.length,
      fees: fees.filter((f) => f.projectId === p.id && f.kind !== "escrow").reduce((t, f) => t + feeKobo(f, REPORTING.ngnPerGbp), 0),
      paidN: ss.filter((s) => s.status === "paid").length, stagesN: ss.length,
      cur: cur ? { idx: cur.idx, name: cur.name, status: cur.status } : undefined,
    };
  });
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!st || r.p.status === st) && (!needle || [r.p.code, r.p.name, r.owner?.name, r.owner?.email, r.contractor?.name, r.contractor?.company, r.p.contractorInviteName]
    .some((x) => (x ?? "").toLowerCase().includes(needle))));
  const byContractor = v === "contractor";
  const groups = new Map<string, { person: User | undefined; label: string; rows: Row[] }>();
  for (const r of shown) {
    // A project not yet accepted has no contractor account linked; match the invite email to an existing contractor if there is one.
    const person = byContractor ? r.contractor ?? users.find((u) => u.kind === "contractor" && u.email.toLowerCase() === (r.p.contractorInviteEmail ?? "").toLowerCase()) : r.owner;
    const key = person?.id ?? `invite:${r.p.contractorInviteEmail}`;
    if (!groups.has(key)) groups.set(key, { person, label: person?.name ?? `${r.p.contractorInviteName} (not invited yet)`, rows: [] });
    groups.get(key)!.rows.push(r);
  }
  const list = [...groups.values()].sort((x, y) => x.label.localeCompare(y.label));
  const sum = (rs: Row[], k: "budget" | "held" | "released" | "waiting") => rs.reduce((t, r) => t + r[k], 0);
  const linkable = can(a.adminRole, "project") || can(a.adminRole, "accept");
  const owners = new Set(rows.map((r) => r.p.ownerId)), contractors = new Set(rows.map((r) => r.p.contractorId).filter(Boolean));
  const qs = (o: Record<string, string>) => "?" + new URLSearchParams({ v, q, st, ...o }).toString();

  return (
    <AdminShell a={a} title="Owners and contractors" current="/admin/relationships">
      <div className="tiles">
        <Tile k="Owners" v={owners.size} s={`${users.filter((u) => u.kind === "owner" && u.status === "pending").length} waiting for approval`} />
        <Tile k="Contractors" v={contractors.size} s={`${rows.filter((r) => r.contractor?.status === "invited").length} invited, not joined yet`} />
        <Tile k="Released to contractors" v={ngn(sum(rows, "released"))} s={`of ${ngn(sum(rows, "budget"))} total budget`} />
        <Tile k="Waiting for approval" v={ngn(sum(rows, "waiting"))} s={`${rows.reduce((t, r) => t + r.waitingN, 0)} funding or release payments`} />
      </div>

      <section className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="sm mute">Group by</span>
          <Link className={`btn small ${byContractor ? "alt" : ""}`} href={qs({ v: "owner" })}>Owner</Link>
          <Link className={`btn small ${byContractor ? "" : "alt"}`} href={qs({ v: "contractor" })}>Contractor</Link>
        </div>
        <form className="row" style={{ alignItems: "end" }}>
          <input type="hidden" name="v" value={v} />
          <div className="field" style={{ flex: "2 1 240px", margin: 0 }}><label htmlFor="q">Search</label><input id="q" name="q" type="search" defaultValue={q} placeholder="Name, company, email or project" /></div>
          <div className="field" style={{ flex: "1 1 180px", margin: 0 }}><label htmlFor="st">Project status</label><select id="st" name="st" defaultValue={st}><option value="">All statuses</option>{Object.entries(PROJ).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <button className="btn alt">Filter</button>{q || st ? <Link className="btn alt" href={qs({ q: "", st: "" })}>Clear</Link> : null}
        </form>
      </section>

      {list.length ? list.map((g) => (
        <section className="card" key={g.person?.id ?? g.label}>
          <div className="row between" style={{ alignItems: "start" }}>
            <div>
              <h2>{g.label}{g.person?.company ? <span className="mute" style={{ fontWeight: 600 }}> · {g.person.company}</span> : null}</h2>
              <p className="sm mute" style={{ margin: 0 }}>{byContractor ? "Contractor" : "Owner"}{g.person ? ` · ${g.person.email}${g.person.phone ? " · " + g.person.phone : ""}` : ""}{byContractor && g.person && (can(a.adminRole, "confirm") || can(a.adminRole, "onboard")) ? <><br />Payout account: {g.person.payoutBank ? `${g.person.payoutBank} ····${(g.person.payoutAccount ?? "").slice(-4)} · ${g.person.payoutAccountName ?? ""}` : "Not added"}</> : null}</p>
            </div>
            <div className="row">{g.person ? <Chip c={USER_ST[g.person.status][1]}>{USER_ST[g.person.status][0]}</Chip> : <Chip c="todo">Not invited yet</Chip>}
              <span className="chip">{g.rows.length} project{g.rows.length === 1 ? "" : "s"}</span>
              <span className="chip">{new Set(g.rows.map((r) => (byContractor ? r.p.ownerId : r.p.contractorId ?? r.p.contractorInviteEmail))).size} {byContractor ? "owner" : "contractor"}{new Set(g.rows.map((r) => (byContractor ? r.p.ownerId : r.p.contractorId ?? r.p.contractorInviteEmail))).size === 1 ? "" : "s"}</span></div>
          </div>
          <div className="scroll" style={{ marginTop: 10 }}><table className="stack"><thead><tr>
            <th style={{ width: "26%" }}>Project</th><th style={{ width: "20%" }}>{byContractor ? "Owner" : "Contractor"}</th><th style={{ width: "22%" }}>Status</th><th style={{ width: "26%" }}>Payments</th><th />
          </tr></thead><tbody>
            {g.rows.map((r) => {
              const other = byContractor ? r.owner : r.contractor;
              return (
                <tr key={r.p.id}>
                  <td data-l="Project"><Pid code={r.p.code} href={pidHref("admin", r.p.id)} /><div>{r.p.name}</div>{r.p.scheduleStatus === "approved" ? <Due end={r.p.endDate} done={r.p.status === "complete"} label="Due" /> : <div><Chip c={SCHED[r.p.scheduleStatus][1]}>{SCHED[r.p.scheduleStatus][0]}</Chip></div>}</td>
                  <td data-l={byContractor ? "Owner" : "Contractor"}>{other ? <>{other.name}{other.company ? <div className="sm mute">{other.company}</div> : null}<div><Chip c={USER_ST[other.status][1]}>{USER_ST[other.status][0]}</Chip></div></> : <>{r.p.contractorInviteName}<div className="sm mute">Invited after SiteProof accepts</div></>}</td>
                  <td data-l="Status"><Chip c={PROJ[r.p.status][1]}>{PROJ[r.p.status][0]}</Chip>{r.cur && r.p.status === "active" ? <div className="sm" style={{ marginTop: 4 }}>Stage {r.cur.idx + 1}: {STAGE[r.cur.status][0]}</div> : null}
                    <div className="sm num" style={{ marginTop: 6 }}>{r.paidN} of {r.stagesN} stages paid</div><div className="tr" style={{ marginTop: 4, maxWidth: 140 }}><i style={{ width: `${r.stagesN ? (r.paidN / r.stagesN) * 100 : 0}%` }} /></div></td>
                  <td data-l="Payments"><Money r={r} /></td>
                  <td>{linkable ? <Link className="btn alt small" href={`/admin/projects/${r.p.id}`}>View</Link> : null}</td>
                </tr>
              );
            })}
            {g.rows.length > 1 ? <tr className="tot"><td data-l="Total" colSpan={3}>Total for {g.label.split(" (")[0]}</td><td data-l="Payments"><Money r={{ budget: sum(g.rows, "budget"), held: sum(g.rows, "held"), released: sum(g.rows, "released"), waiting: sum(g.rows, "waiting"), waitingN: g.rows.reduce((t, x) => t + x.waitingN, 0) }} /></td><td /></tr> : null}
          </tbody></table></div>
          {!byContractor && g.rows.some((r) => r.fees) ? <p className="sm mute" style={{ marginTop: 8 }}>SiteProof fees paid by this owner: {ngn(g.rows.reduce((t, r) => t + r.fees, 0))}</p> : null}
        </section>
      )) : <section className="card"><p className="mute">No owners or contractors match.</p></section>}
      <p className="sm mute">"With escrow" is held by the escrow partner, not SiteProof. "Waiting approval" is funding or release payments still waiting for the two-admin check.</p>
    </AdminShell>
  );
}

function Money({ r }: { r: Pick<Row, "budget" | "held" | "released" | "waiting" | "waitingN"> }) {
  const line = (k: string, v: number, cls = "") => <div className="row between sm" style={{ gap: 8, flexWrap: "nowrap" }}><span className="mute" style={{ fontWeight: 400 }}>{k}</span><span className={`num ${cls}`}>{ngn(v)}</span></div>;
  return (
    <div style={{ display: "grid", gap: 2, minWidth: 190 }}>
      {line("Budget", r.budget)}
      {line("With escrow", r.held)}
      {line("Released", r.released, "ok")}
      {r.waitingN ? line(`Waiting approval (${r.waitingN})`, r.waiting, "bad") : null}
    </div>
  );
}
