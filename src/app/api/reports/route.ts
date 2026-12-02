import { db } from "@/db";
import { audit } from "@/domain/common";
import { buildReports, isPeriod, isReport, PERIODS, periodLabel, reportProjects, REPORTS, type ReportKey } from "@/domain/finance";
import { reportPdf, reportXlsx } from "@/lib/exporters";
import { can } from "@/lib/rbac";
import { currentUser } from "@/lib/session";

/* Excel or PDF export of the financial reports. Finance admins and Super admins only. */
export async function GET(req: Request) {
  const u = await currentUser();
  if (!u || u.kind !== "admin" || !can(u.adminRole, "reports")) return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const r = q.get("r") ?? "pl", p = q.get("p") ?? "all", fmt = q.get("format"), j = q.get("j");
  if ((r !== "all" && !isReport(r)) || !isPeriod(p) || (fmt !== "xlsx" && fmt !== "pdf")) return new Response("Bad request", { status: 400 });
  const keys: ReportKey[] = r === "all" ? REPORTS.map(([k]) => k) : [r];
  const proj = j ? (await reportProjects()).find((x) => x.id === j) : undefined;
  if (j && !proj) return new Response("Bad request", { status: 400 });
  const reps = await buildReports(keys, p, proj?.id);
  const now = new Date(), heading = `${r === "all" ? "All financial reports" + (proj ? ` · ${proj.code}` : "") : reps[0].title} · ${periodLabel(p, now)}`;
  const generated = now.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
  const body = fmt === "xlsx" ? reportXlsx(reps, heading, generated) : reportPdf(reps, heading, generated);
  const name = `SiteProof-${r === "all" ? "financial-reports" : r}${proj ? "-" + proj.code : ""}-${PERIODS.find(([k]) => k === p)![1].toLowerCase().replace(/\s+/g, "-")}-${now.toISOString().slice(0, 10)}.${fmt}`;
  await audit(db, u, "Financial report exported", `${heading} (${fmt === "xlsx" ? "Excel" : "PDF"})`);
  return new Response(new Uint8Array(body), { headers: {
    "content-type": fmt === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
    "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store",
  } });
}
