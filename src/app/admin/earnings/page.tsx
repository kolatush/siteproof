import { AdminShell } from "@/components/AdminShell";
import { Bars, Clip, Pid, pidHref, Tile } from "@/components/ui";
import { requireAdmin } from "@/lib/adminGuard";
import { allEarnings } from "@/domain/reports";
import { ESCROW, REPORTING, planOf } from "@/lib/config";
import { ngn } from "@/lib/format";

export const metadata = { title: "Company earnings" };
const pc = (v: number) => `${(Math.round(v * 10) / 10).toFixed(1)}%`;

export default async function Page() {
  const a = await requireAdmin("earnings");
  const { rows, total: t, share } = await allEarnings();
  const of = (v: number) => (t.revenue ? (v / t.revenue) * 100 : 0);
  return (
    <AdminShell a={a} title="Company earnings" current="/admin/earnings">
      <div className="tiles">
        <Tile k="SiteProof revenue" v={ngn(t.revenue)} s="Setup and inspection fees plus our escrow margin" />
        <Tile k="Paid to inspectors" v={ngn(t.inspectorPay)} s={`${pc(of(t.inspectorPay))} of revenue`} />
        <Tile k="Other project costs" v={ngn(t.otherCosts)} s={`${pc(of(t.otherCosts))} of revenue`} />
        <Tile k="Company share" v={pc(share)} s={`${ngn(t.kept)} kept after inspectors and all project costs`} />
      </div>
      <section className="card"><h2>Where each ₦100 of revenue goes</h2><p className="sm mute">Escrow money never passes through SiteProof and isn't counted here.</p>
        <div className="split" role="img" aria-label={`Inspectors ${pc(of(t.inspectorPay))}, other costs ${pc(of(t.otherCosts))}, SiteProof ${pc(share)}`}>
          <i style={{ width: `${of(t.inspectorPay)}%`, background: "var(--seaink)" }} /><i style={{ width: `${of(t.otherCosts)}%`, background: "var(--brown)" }} /><i style={{ width: `${Math.max(0, share)}%`, background: "var(--pin)" }} />
        </div>
        <p className="sm">Inspectors {pc(of(t.inspectorPay))} · Other costs {pc(of(t.otherCosts))} · <b>SiteProof {pc(share)}</b></p>
      </section>
      <section className="card"><h2>By project</h2>
        <div className="scroll"><table className="stack list"><thead><tr><th>Project ID</th><th>Project</th><th className="r">Revenue</th><th className="r">Inspectors</th><th className="r">Other costs</th><th className="r">Kept</th><th className="r">Share</th></tr></thead><tbody>
          {rows.map(({ project: p, e }) => (
            <tr key={p.id}><td data-l="Project ID"><Pid code={p.code} href={pidHref("admin", p.id)} /></td><td data-l="Project" className="g"><Clip t={`${p.name} · ${planOf(p.plan).name}`} /></td><td data-l="Revenue" className="r num">{ngn(e.revenue)}</td><td data-l="Inspectors" className="r num">{ngn(e.inspectorPay)}</td><td data-l="Other costs" className="r num">{ngn(e.otherCosts)}</td><td data-l="Kept" className="r num">{ngn(e.kept)}</td><td data-l="Share" className="r num"><b>{e.revenue ? pc((e.kept / e.revenue) * 100) : "–"}</b></td></tr>
          ))}
          <tr className="tot"><td data-l="Total" colSpan={2}>All projects</td><td data-l="Revenue" className="r num">{ngn(t.revenue)}</td><td data-l="Inspectors" className="r num">{ngn(t.inspectorPay)}</td><td data-l="Other costs" className="r num">{ngn(t.otherCosts)}</td><td data-l="Kept" className="r num">{ngn(t.kept)}</td><td data-l="Share" className="r num">{pc(share)}</td></tr>
        </tbody></table></div>
      </section>
      <div className="grid2">
        <section className="card"><h2>Revenue by type</h2><Bars fmt={ngn} rows={[["Setup fees", t.setup], ["Inspection fees", t.inspections], ["Escrow margin", t.margin]]} /></section>
        <section className="card"><h2>Costs by type</h2><Bars fmt={ngn} rows={[["Inspector pay", t.inspectorPay], ["Card processing", t.card], ["Identity checks", t.identity], ["Messages", t.messages], ["Hosting and storage", t.hosting]]} /></section>
      </div>
      <section className="card" style={{ marginTop: 18 }}><h2>Assumptions</h2><p className="sm mute">Placeholder rates until real supplier prices are agreed. Only SiteProof's {ESCROW.marginPct}% escrow margin counts as revenue; the partner's {ESCROW.partnerPct}% passes straight through. Charges keep the rate they were made at.</p>
        <div className="kv"><span>Older fees charged in pounds</span><span>counted at ₦{REPORTING.ngnPerGbp.toLocaleString("en-GB")} per £1</span></div>
        <div className="kv"><span>Card processing</span><span>{REPORTING.cardPct}% + ₦{(REPORTING.cardFixedKobo / 100).toLocaleString("en-GB")} per charge</span></div>
        <div className="kv"><span>Identity check (NIN or BVN)</span><span>{ngn(REPORTING.idCheckKobo)} each</span></div>
        <div className="kv"><span>Messages</span><span>WhatsApp {ngn(REPORTING.messageKobo.WhatsApp)} · SMS {ngn(REPORTING.messageKobo.SMS)} · Email {ngn(REPORTING.messageKobo.Email)}</span></div>
        <div className="kv"><span>Hosting and storage</span><span>{ngn(REPORTING.hostingKoboPerProjectMonth)} per project per month</span></div>
      </section>
    </AdminShell>
  );
}
