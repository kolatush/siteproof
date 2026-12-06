/* Project agreement PDF (A4 portrait, Helvetica), built with the same dependency-free writer as the financial reports. */
import { ESCROW, INSPECTION_DEADLINE_HOURS, SITE_RADIUS_M, planOf } from "./config";
import { pt, pw } from "./exporters";
import { fd, ngn } from "./format";

export const ADVANCE_MAX_PCT = 60;
export const SP_ENTITY = "StratVanta Advisory and Technology Ltd, trading as SiteProof";

/** Everything the parties agreed, frozen on each agreement version. Amounts in kobo, dates as YYYY-MM-DD. */
export type Terms = {
  model: "escrow" | "advance";
  code: string; ref: string; name: string; address: string; pin: [number, number] | null;
  plan: string; escrow: boolean; extraMilestones: number;
  /** Prices and geo-tag radius frozen on the project (missing on agreements issued before they were added). */
  setupKobo?: number; perInspectionKobo?: number; geoRadiusM?: number;
  start: string | null; end: string | null;
  owner: { name: string; email: string; phone: string; country: string; idv: string };
  contractor: { name: string; company: string; email: string; phone: string; bank: string; idv: string };
  stages: { n: number; name: string; means: string; amount: number; adv: number; start: string | null; end: string | null }[];
  sign: { owner: string | null; contractor: string | null; sp: { by: string; at: string } | null };
};
export type PdfMeta = { draft: boolean; version?: number; issuedAt: Date; reason?: string; hash?: string; emailedTo?: string[] };

const stamp = (t: Date | string) => new Date(t).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
const advAmt = (s: Terms["stages"][number]) => Math.round((s.amount * s.adv) / 100);

export function agreementPdf(s: Terms, meta: PdfMeta): Buffer {
  const W = 595, H = 842, M = 46, CW = W - 2 * M, pages: string[][] = [], draft = meta.draft, pl = { ...planOf(s.plan), ...(s.setupKobo ? { setupKobo: s.setupKobo } : {}), ...(s.perInspectionKobo ? { perInspectionKobo: s.perInspectionKobo } : {}) }, R = s.geoRadiusM ?? SITE_RADIUS_M, adv = s.model === "advance";
  let ops: string[] = [], y = 0;
  const cl = (v: unknown) => String(v ?? "").replace(/₦/g, "NGN ").replace(/[–—]/g, "-").replace(/·/g, "-");
  const INK: Record<string, string> = { mute: "0.3 0.37 0.41", white: "1 1 1", ink: "0.07 0.14 0.18" };
  const text = (x: number, yy: number, str: unknown, sz = 9.5, b = false, g = "ink") =>
    ops.push(`BT ${INK[g]} rg /${b ? "F2" : "F1"} ${sz} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${pt(cl(str))}) Tj ET`);
  const tw = (str: unknown, sz: number, b = false) => pw(cl(str), sz, b);
  const line = (yy: number, w = 0.5) => ops.push(`0.85 0.87 0.82 RG ${w} w ${M} ${yy.toFixed(1)} m ${W - M} ${yy.toFixed(1)} l S`);
  const wrap = (str: unknown, w: number, sz = 9.5, b = false) => {
    const out: string[] = [];
    cl(str).split("\n").forEach((par) => {
      let ln = "";
      par.split(/\s+/).filter(Boolean).forEach((wd) => { const t = ln ? ln + " " + wd : wd; if (tw(t, sz, b) <= w) ln = t; else { if (ln) out.push(ln); ln = wd; } });
      out.push(ln);
    });
    return out;
  };
  const newPage = () => {
    if (ops.length) pages.push(ops);
    ops = [];
    if (draft) ops.push("q 0.93 0.92 0.9 rg BT /F2 120 Tf 0.766 0.643 -0.643 0.766 150 230 Tm (DRAFT) Tj ET Q");
    y = H - M; text(M, y - 8, "SiteProof", 17, true);
    const lbl = draft ? "DRAFT - not yet binding" : `Accepted agreement - version ${meta.version}`, bw = tw(lbl, 8.5, true) * 1.1 + 20;
    ops.push(`${draft ? "0.55 0.36 0.2" : "0.84 0.07 0.49"} rg ${(W - M - bw).toFixed(1)} ${y - 13} ${bw.toFixed(1)} 18 re f`);
    text(W - M - bw + 8, y - 7.5, lbl, 8.5, true, "white");
    y -= 28; text(M, y, `${s.ref} - Project ${s.code} - ${s.name}`, 8.5, false, "mute"); y -= 8; line(y); y -= 20;
  };
  const need = (h: number) => { if (y - h < M + 30) newPage(); };
  const h2 = (t: string) => { need(44); y -= 4; text(M, y, t, 11.5, true); y -= 7; line(y, 0.4); y -= 14; };
  const para = (t: string, sz = 9.5, g = "ink") => { wrap(t, CW, sz).forEach((l) => { need(13); text(M, y, l, sz, false, g); y -= sz + 3.6; }); y -= 4; };
  const list = (arr: (string | false)[]) => arr.filter(Boolean).forEach((t, i) => {
    const ls = wrap(t, CW - 18); need(ls.length * 13.1 + 2); text(M + 1, y, `${i + 1}.`, 9.5, true, "mute"); ls.forEach((l) => { text(M + 18, y, l); y -= 13.1; }); y -= 3;
  });
  const kv = (rows: ([string, string, boolean?] | false | null)[]) => rows.forEach((r) => {
    if (!r) return; const [k, v, b] = r; const ls = wrap(v, CW - 140, 9.5, !!b); need(ls.length * 13 + 2); text(M, y, k, 9, false, "mute"); ls.forEach((l) => { text(M + 140, y, l, 9.5, !!b); y -= 13; }); y -= 3;
  });
  const table = (cols: [string, number, "l" | "r"][], rows: string[][], tot?: string[]) => {
    const hdr = () => { need(34); ops.push(`0.95 0.96 0.93 rg ${M} ${y - 5} ${CW} 17 re f`); let x = M; cols.forEach(([h, w, a]) => { if (a === "r") text(x + w - 4 - tw(h, 8.5, true), y, h, 8.5, true); else text(x + 3, y, h, 8.5, true); x += w; }); y -= 19; };
    const row = (r: string[], b: boolean) => {
      const ls = r.map((c, i) => wrap(c, cols[i][1] - 8, 8.5, b)), h = Math.max(...ls.map((l) => l.length)) * 11;
      if (y - h < M + 30) { newPage(); hdr(); }
      let x = M; ls.forEach((l, i) => { const [, w, a] = cols[i]; l.forEach((s1, j) => { if (a === "r") text(x + w - 4 - tw(s1, 8.5, b), y - j * 11, s1, 8.5, b); else text(x + 3, y - j * 11, s1, 8.5, b); }); x += w; });
      y -= h - 4; line(y, 0.3); y -= 12;
    };
    hdr(); rows.forEach((r) => row(r, false)); if (tot) row(tot, true);
  };

  newPage();
  text(M, y, "Three-party construction stage agreement", 17, true); y -= 20;
  para(`Between the owner, the contractor and SiteProof for the project below. SiteProof generated this agreement from the terms the parties accepted in the SiteProof app.${draft ? " This is a draft for review. It becomes binding only when all three parties have accepted it, and SiteProof then emails the accepted version to the owner and the contractor." : ""}`, 9.5, "mute");
  kv([["Agreement reference", s.ref, true],
    ["Version", draft ? `Draft generated ${stamp(meta.issuedAt)}` : `Version ${meta.version}, issued ${stamp(meta.issuedAt)}. ${meta.reason ?? ""}`],
    ["Payment model", adv ? "Agreed advance per stage: an agreed advance is paid when a stage is funded, the rest after the inspection passes" : "Pay on approval: each stage is paid in full after the inspection passes and the owner approves"],
    ["SiteProof plan", `${pl.name}${s.escrow ? " with escrow handling" : ""}${s.extraMilestones ? `, plus ${s.extraMilestones} extra milestone${s.extraMilestones === 1 ? "" : "s"}` : ""}`]]);
  h2("1. The parties");
  kv([["Owner", s.owner.name, true], ["", [s.owner.email, s.owner.phone, s.owner.country && `lives in ${s.owner.country}`].filter(Boolean).join(" - ")], ["", `Identity: ${s.owner.idv}`]]); y -= 4;
  kv([["Contractor", s.contractor.company ? `${s.contractor.company} (${s.contractor.name})` : s.contractor.name, true],
    ["", [s.contractor.email, s.contractor.phone].filter(Boolean).join(" - ") || "Contact added when the contractor joins"], ["", `Identity: ${s.contractor.idv} - Payout account: ${s.contractor.bank}`]]); y -= 4;
  kv([["SiteProof", SP_ENTITY, true], ["", "Runs the platform, assigns independent inspectors and sends payment instructions to the escrow partner. SiteProof is not a bank and never holds customer money."]]);
  h2("2. The project");
  kv([["Project ID", s.code, true], ["Project", s.name], ["Site address", s.address], s.pin && ["Site pin (GPS)", `${s.pin[0].toFixed(5)}, ${s.pin[1].toFixed(5)}`],
    ["Planned dates", s.start && s.end ? `${fd(s.start)} to ${fd(s.end)}` : "To be agreed by the owner and contractor in SiteProof before stage 1 is funded. The agreed dates are added in a new version of this agreement."]]);
  h2("3. Stages and prices");
  const tot = s.stages.reduce((a, x) => a + x.amount, 0), advT = s.stages.reduce((a, x) => a + advAmt(x), 0);
  const dts = (x: Terms["stages"][number]) => (x.start && x.end ? `${fd(x.start)} to ${fd(x.end)}` : "To be agreed");
  if (adv) table([["#", 20, "l"], ["Stage", 86, "l"], ["Complete means", 140, "l"], ["Dates", 84, "l"], ["Price", 80, "r"], ["Advance", 93, "r"]],
    s.stages.map((x) => [String(x.n), x.name, x.means, dts(x), ngn(x.amount), x.adv ? `${x.adv}% - ${ngn(advAmt(x))}` : "None"]), ["", "Total", "", "", ngn(tot), ngn(advT)]);
  else table([["#", 20, "l"], ["Stage", 100, "l"], ["Complete means", 180, "l"], ["Dates", 105, "l"], ["Price", CW - 405, "r"]],
    s.stages.map((x) => [String(x.n), x.name, x.means, dts(x), ngn(x.amount)]), ["", "Total", "", "", ngn(tot)]);
  para(adv ? `Contract price ${ngn(tot)}. Advances total ${ngn(advT)} and are paid as each stage is funded. The remaining ${ngn(tot - advT)} is paid stage by stage after each inspection passes.`
    : `Contract price ${ngn(tot)}, paid stage by stage after each inspection passes and the owner approves.`, 9, "mute");
  h2("4. How the contractor is paid");
  list(adv ? [
    "Before work on a stage starts, the owner pays that stage's full price into the escrow partner. The next stage can't be funded until the current one passes inspection.",
    `When the escrow partner confirms the funds, the agreed advance for that stage (shown above, never more than ${ADVANCE_MAX_PCT}%) is paid to the contractor's verified account after two SiteProof admins sign off.`,
    "The rest of the stage price stays with the escrow partner until the inspection passes and the owner approves the report. It is then paid to the contractor.",
    "If a stage is not completed, the advance already paid counts towards the work done. Any balance is settled as described in clause 7 and clause 11.",
  ] : [
    "Before work on a stage starts, the owner pays that stage's full price into the escrow partner. The next stage can't be funded until the current one passes inspection.",
    "Nothing is paid to the contractor when a stage is funded. The contractor can see that the money is held before starting work.",
    "When the inspection passes and the owner approves the report, the full stage price is paid to the contractor's verified account.",
  ]);
  h2("5. Escrow and payment controls");
  list([
    "All project money is held by a licensed escrow partner. SiteProof only sends instructions to the partner and never receives the money.",
    "A SiteProof Finance admin or Super admin confirms when the owner's funding has arrived with the escrow partner. Every payment out of escrow is checked by two different SiteProof admins: one verifies it and another confirms it. No admin can do both on the same payment.",
    "Payments go only to the contractor's bank account verified in SiteProof. Each payment gets an escrow reference that all parties can see.",
  ]);
  h2("6. Inspections");
  list([
    'When a stage matches its "Complete means" description, the contractor requests an inspection in SiteProof.',
    `SiteProof assigns an independent inspector${s.plan === "engineer" || s.plan === "premium" ? " (a COREN-registered engineer)" : ""} who visits within ${INSPECTION_DEADLINE_HOURS} hours. Photos and video are taken in the SiteProof camera, stamped with GPS location and time, and must be within ${R} m of the site pin.`,
    "SiteProof may order unannounced spot-checks. The owner can also ask and pay for one, describing what to check. The contractor is told only if the owner sends them issues to fix; the contractor then fixes them and confirms closure. Work is paused only if the owner asks and SiteProof applies it.",
    "The owner and contractor can't choose or message inspectors.",
    "Reports confirm that the work is in place as described. They are not a structural safety or building code certificate.",
  ]);
  h2("7. Approval and disputes");
  list([
    "The owner approves the published report, which releases the payment, or disputes it with reasons.",
    "A dispute freezes that stage. A different inspector re-inspects, then SiteProof decides: hold the stage, require a partial redo, or confirm the fix back to the owner. SiteProof does not release payment itself: after a confirmed fix the owner reviews again and approves for payment or disputes again. Decisions are recorded in the audit log and shown to both parties.",
    "Money stays with the escrow partner while a stage is disputed or on hold.",
  ]);
  h2("8. Dates and delays");
  list([
    "Each stage should be finished by its planned end date. SiteProof sends reminders before a stage is due and when it is overdue.",
    "New dates apply only when the owner approves them in SiteProof.",
  ]);
  h2("9. Changes to this agreement");
  para("Any change to the stages, prices, dates or advances must be agreed by the owner and the contractor in SiteProof. SiteProof then issues a new version of this agreement and emails it to the owner and the contractor. The latest version replaces earlier ones. Earlier versions stay available for download.");
  h2("10. SiteProof fees (paid by the owner)");
  kv([["Setup fee", `${ngn(pl.setupKobo)} (paid when the project is set up)`], ["Inspection fee", `${ngn(pl.perInspectionKobo)} per stage inspection, prepaid for every stage (${adv ? "when the stages are agreed" : "with the setup fee"})`],
    ["Owner spot-check", `${ngn(pl.perInspectionKobo)} each, paid when requested`], ["Dispute re-inspection", `${ngn(Math.round(pl.perInspectionKobo / 2))} (50% of the inspection fee), paid when disputing`],
    s.escrow ? ["Escrow handling", `${ESCROW.partnerPct + ESCROW.marginPct}% of each funded amount, paid with the funding`] : ["Escrow handling", "Not included in this plan"]]);
  h2("11. Ending the agreement");
  list([
    "Either party can ask to end the agreement in SiteProof, giving reasons. SiteProof orders a final inspection of the work done.",
    "Work that passed inspection is paid as agreed. Money for stages not started is returned to the owner by the escrow partner. Work in progress is settled on the final inspection report, after any advance already paid.",
  ]);
  h2("12. Copies, records and law");
  list([
    "SiteProof emails a PDF of every accepted version to the owner and the contractor. The owner, the contractor and SiteProof admins can download it from SiteProof at any time.",
    "SiteProof keeps a copy with the project records and in its document archive, with the inspection reports, photos and payment references.",
    "Each party accepts this agreement electronically in SiteProof. Acceptance times are recorded below and in the audit log.",
    "This agreement is governed by the laws of the Federal Republic of Nigeria and the courts of Lagos State.",
  ]);
  h2("13. Acceptance");
  need(96);
  const bw = (CW - 20) / 3, top = y + 4, sg = s.sign;
  ([["Owner", s.owner.name, sg.owner], ["Contractor", s.contractor.company || s.contractor.name, sg.contractor], ["For SiteProof", sg.sp ? sg.sp.by : SP_ENTITY.split(",")[0], sg.sp?.at ?? null]] as [string, string, string | null][])
    .forEach(([r, n, t], i) => {
      const x = M + i * (bw + 10);
      ops.push(`0.85 0.87 0.82 RG 0.6 w ${x.toFixed(1)} ${top - 80} ${bw.toFixed(1)} 80 re S`); text(x + 8, top - 15, r, 8.5, true, "mute");
      wrap(n, bw - 16, 9.5, true).slice(0, 2).forEach((l, j) => text(x + 8, top - 29 - j * 11, l, 9.5, true));
      text(x + 8, top - 58, t ? "Accepted in SiteProof" : "Not yet accepted", 8.5, false, t ? "ink" : "mute"); if (t) text(x + 8, top - 70, stamp(t), 8.5);
    });
  y = top - 96;
  if (!draft && meta.emailedTo?.length) para(`Emailed as PDF on ${stamp(meta.issuedAt)} to: ${meta.emailedTo.join("; ")}.`, 8.5, "mute");
  pages.push(ops);

  const n = pages.length, objs: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
  const kids: number[] = [], gray = INK.mute, fp = meta.hash ? `Fingerprint SHA-256 ${meta.hash.slice(0, 24)}` : "Draft, no fingerprint";
  pages.forEach((p, i) => {
    p.push(`BT ${gray} rg /F1 7.5 Tf ${M} 26 Td (${pt(cl(`${s.ref}${draft ? " draft" : " v" + meta.version} - ${fp}`))}) Tj ET`,
      `BT ${gray} rg /F1 7.5 Tf ${M} 16 Td (${pt("Template agreement: have a Nigerian lawyer review it before live use. Powered by stratvanta.com")}) Tj ET`,
      `BT ${gray} rg /F1 7.5 Tf ${W - M - 48} 26 Td (Page ${i + 1} of ${n}) Tj ET`);
    const st = p.join("\n"); objs.push(`<< /Length ${Buffer.byteLength(st, "latin1")} >>\nstream\n${st}\nendstream`); const c = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`); kids.push(objs.length);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${n} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")
    + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (${pt(s.ref + " project agreement")}) /Producer (SiteProof) >> >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
