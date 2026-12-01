import { AdminShell } from "@/components/AdminShell";
import { requireAdmin } from "@/lib/adminGuard";
import { buildReports, isPeriod, isReport, PERIODS, periodLabel, REPORTS, type Report, type ReportKey } from "@/domain/finance";
import { cellType, fmtCell } from "@/lib/exporters";

export const metadata = { title: "Financial reports" };

function Table({ r }: { r: Report }) {
  const two = r.cols.length === 2;
  return (
    <div className="scroll"><table className={two ? "rep" : "stack rep"}><thead><tr>{r.cols.map(([h, t]) => <th key={h} className={t !== "t" ? "r" : ""}>{h}</th>)}</tr></thead><tbody>
      {r.rows.length ? r.rows.map((row, j) => (
        <tr key={j} className={row.b ? "tot" : ""}>{r.cols.map(([h, t], i) => { const ty = cellType(r, row, i), v = row.c[i]; return <td key={h} data-l={h} className={t !== "t" ? `r num${typeof v === "number" && v < 0 && ty === "n" ? " neg" : ""}` : ""}>{fmtCell(v, ty)}</td>; })}</tr>
      )) : <tr><td colSpan={r.cols.length} className="mute">Nothing in this period.</td></tr>}
      {r.total && r.rows.length ? <tr className="tot">{r.cols.map(([h, t], i) => <td key={h} data-l={h} className={t !== "t" ? "r num" : ""}>{t === "t" ? String(r.total![i] ?? "") : fmtCell(r.total![i], t)}</td>)}</tr> : null}
    </tbody></table></div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; p?: string }> }) {
  const a = await requireAdmin("reports");
  const q = await searchParams;
  const r = q.r === "all" || (q.r && isReport(q.r)) ? q.r : "pl", p = q.p && isPeriod(q.p) ? q.p : "all";
  const keys: ReportKey[] = r === "all" ? REPORTS.map(([k]) => k) : [r as ReportKey];
  const reps = await buildReports(keys, p);
  const qs = `r=${r}&p=${p}`;
  return (
    <AdminShell a={a} title="Financial reports" current="/admin/reports">
      <section className="card">
        <h2>Financial reports</h2>
        <p className="sm mute">For Finance admins and Super admins only. Choose a report and a period, then export it to Excel or PDF. Every export is recorded.</p>
        <form method="get" className="repctl">
          <div className="grid2">
            <div className="field"><label htmlFor="rep-k">Report</label><select id="rep-k" name="r" defaultValue={r}>{REPORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}<option value="all">All reports (full pack)</option></select></div>
            <div className="field"><label htmlFor="rep-p">Period</label><select id="rep-p" name="p" defaultValue={p}>{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
          <div className="row"><button type="submit" className="btn alt">Show report</button>
            <a className="btn act" href={`/api/reports?${qs}&format=xlsx`} download>Export to Excel</a>
            <a className="btn alt" href={`/api/reports?${qs}&format=pdf`} download>Export to PDF</a>
            <span className="sm mute">{periodLabel(p)}</span></div>
        </form>
      </section>
      {reps.map((x) => <section className="card" key={x.key}><h2>{x.title}</h2><p className="sm mute">{x.note}</p><Table r={x} /></section>)}
    </AdminShell>
  );
}
