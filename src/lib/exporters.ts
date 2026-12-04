/* Report exports without third-party libraries: .xlsx (zipped SpreadsheetML, stored) and .pdf (Helvetica, A4 landscape). */
import type { ColType, Report } from "@/domain/finance";
import { ngn } from "./format";

export const pc = (v: number) => `${(Math.round(v * 1000) / 10).toFixed(1)}%`;
export const fmtCell = (v: string | number | undefined, t: ColType) => {
  if (t === "n") { const n = Math.round(Number(v ?? 0)) || 0; return n < 0 ? "-" + ngn(-n) : ngn(n); }
  if (t === "p") return pc(Number(v ?? 0));
  return String(v ?? "");
};
export const cellType = (r: Report, row: { p?: boolean }, i: number): ColType => (row.p && i > 0 ? "p" : r.cols[i][1]);

/* ---- zip (store only) ---- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zipStore(files: [string, string][]): Buffer {
  const parts: Buffer[] = [], cen: Buffer[] = []; let off = 0;
  for (const [name, str] of files) {
    const nb = Buffer.from(name, "utf8"), db = Buffer.from(str, "utf8"), crc = crc32(db);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(db.length, 18); h.writeUInt32LE(db.length, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(db.length, 20); c.writeUInt32LE(db.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nb, db); cen.push(c, nb); off += h.length + nb.length + db.length;
  }
  const cs = cen.reduce((a, b) => a + b.length, 0), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cs, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, ...cen, e]);
}

const x = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export function reportXlsx(reps: Report[], heading: string, generated: string): Buffer {
  const col = (i: number) => String.fromCharCode(65 + i);
  const cell = (r: number, c: number, v: string | number, s: number) => typeof v === "number"
    ? `<c r="${col(c)}${r}" s="${s}"><v>${Math.round(v * 10000) / 10000}</v></c>`
    : `<c r="${col(c)}${r}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  const st = (t: ColType, b?: boolean) => (t === "n" ? (b ? 5 : 2) : t === "p" ? (b ? 6 : 4) : b ? 1 : 0);
  const val = (v: string | number | undefined, t: ColType) => (t === "n" && typeof v === "number" ? Math.round(v) / 100 : v ?? ""); // kobo -> naira
  const sheets = reps.map((rep) => {
    let r = 1; const out: string[] = []; const row = (cells: string[]) => { out.push(`<row r="${r}">${cells.join("")}</row>`); r++; };
    row([cell(r, 0, rep.title, 3)]); row([cell(r, 0, "SiteProof · " + heading, 0)]); row([cell(r, 0, rep.note, 0)]); r++;
    row(rep.cols.map(([h], i) => cell(r, i, h, 1)));
    rep.rows.forEach((w) => row(rep.cols.map((_, i) => { const t = cellType(rep, w, i); return cell(r, i, val(w.c[i], t), st(t, w.b)); })));
    if (rep.total && rep.rows.length) row(rep.cols.map(([, t], i) => cell(r, i, val(rep.total![i], t), st(t, true))));
    r++; row([cell(r, 0, `Generated ${generated}. Powered by stratvanta.com`, 0)]);
    const w = rep.cols.map(([h, t], i) => Math.min(48, Math.max(h.length + 2, t === "t" ? Math.max(8, ...rep.rows.map((q) => String(q.c[i] ?? "").length)) + 2 : 16)));
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${w.map((v, i) => `<col min="${i + 1}" max="${i + 1}" width="${v}" customWidth="1"/>`).join("")}</cols><sheetData>${out.join("")}</sheetData></worksheet>`;
  });
  const names = reps.map((r) => r.title.replace(/\s*\(.*?\)/g, "").replace(/[[\]:*?/\\]/g, "").slice(0, 31));
  return zipStore([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;₦&quot;#,##0;-&quot;₦&quot;#,##0"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="2" applyFont="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/><xf numFmtId="165" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, s]),
  ]);
}

const HW: Record<string, number> = { " ": 278, ",": 278, ".": 278, "-": 333, "(": 333, ")": 333, ":": 278, "%": 889, "/": 278, I: 278, i: 222, l: 222, j: 222, t: 278, f: 278, r: 333, m: 833, w: 722, M: 833, W: 944 };
export const pw = (s: string, sz: number, b = false) => [...s].reduce((a, c) => a + (HW[c] ?? (/[0-9]/.test(c) ? 556 : /[A-Z]/.test(c) ? 667 : /[a-z]/.test(c) ? 520 : 556)), 0) * sz / 1000 * (b ? 1.06 : 1);
export const pt = (s: string) => s.replace(/₦/g, "N").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\xff]/g, "").replace(/([\\()])/g, "\\$1");
export function reportPdf(reps: Report[], heading: string, generated: string): Buffer {
  const W = 842, H = 595, M = 36, pages: string[][] = []; let ops: string[] = [], y = 0;
  const text = (xx: number, yy: number, s: string, sz = 9, b = false, col = "0.07 0.14 0.18") => ops.push(`BT ${col} rg /${b ? "F2" : "F1"} ${sz} Tf ${xx.toFixed(1)} ${yy.toFixed(1)} Td (${pt(s)}) Tj ET`);
  const gray = "0.3 0.37 0.41";
  const line = (yy: number, w = 0.5) => ops.push(`0.85 0.87 0.82 RG ${w} w ${M} ${yy} m ${W - M} ${yy} l S`);
  const newPage = () => { if (ops.length) pages.push(ops); ops = []; y = H - M; text(M, y - 4, "SiteProof", 15, true); ops.push(`0.84 0.07 0.49 rg ${W - M - 130} ${y - 8} 130 14 re f`); text(W - M - 124, y - 4, "Financial report", 9, true, "1 1 1"); y -= 26; text(M, y, heading, 9, false, gray); y -= 8; line(y); y -= 18; };
  const fit = (s: string, w: number, sz: number, b: boolean) => { if (pw(s, sz, b) <= w) return s; while (s.length > 1 && pw(s + "...", sz, b) > w) s = s.slice(0, -1); return s + "..."; };
  newPage();
  reps.forEach((r, ri) => {
    if (ri && y < 160) newPage();
    text(M, y, r.title, 13, true); y -= 14; text(M, y, fit(r.note, W - 2 * M, 8.5, false), 8.5, false, gray); y -= 16;
    const avail = W - 2 * M;
    const wt = r.cols.map(([h, t], i) => Math.max(pw(h, 8.5, true) + 10, t === "t" ? Math.min(220, Math.max(40, ...r.rows.map((q) => pw(String(q.c[i] ?? ""), 8.5))) + 10) : Math.max(70, ...r.rows.map((q) => pw(fmtCell(q.c[i], cellType(r, q, i)), 8.5) + 10))));
    const sc = Math.min(1.6, avail / wt.reduce((a, b) => a + b, 0)), cw = wt.map((v) => v * sc);
    const drawRow = (cells: string[], b: boolean) => { let xx = M; cells.forEach((c, i) => { const s = fit(c, cw[i] - 6, 8.5, b); if (r.cols[i][1] !== "t") text(xx + cw[i] - 4 - pw(s, 8.5, b), y, s, 8.5, b); else text(xx + 2, y, s, 8.5, b); xx += cw[i]; }); y -= 5; line(y, 0.3); y -= 11; };
    const head = () => { ops.push(`0.96 0.97 0.94 rg ${M} ${y - 5} ${avail} 16 re f`); drawRow(r.cols.map((c) => c[0]), true); };
    head();
    if (!r.rows.length) { text(M + 2, y, "Nothing in this period.", 8.5, false, gray); y -= 16; }
    r.rows.forEach((q) => { if (y < M + 30) { newPage(); head(); } drawRow(r.cols.map((_, i) => fmtCell(q.c[i], cellType(r, q, i))), !!q.b); });
    if (r.total && r.rows.length) { if (y < M + 30) { newPage(); head(); } drawRow(r.cols.map(([, t], i) => (t === "t" ? String(r.total![i] ?? "") : fmtCell(r.total![i], t))), true); }
    y -= 14;
  });
  pages.push(ops);
  const n = pages.length, objs: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
  const kids: number[] = [];
  pages.forEach((p, i) => {
    p.push(`BT ${gray} rg /F1 8 Tf ${M} 20 Td (${pt(`Generated ${generated}. Powered by stratvanta.com`)}) Tj ET`, `BT ${gray} rg /F1 8 Tf ${W - M - 50} 20 Td (Page ${i + 1} of ${n}) Tj ET`);
    const s = p.join("\n"); objs.push(`<< /Length ${Buffer.byteLength(s, "latin1")} >>\nstream\n${s}\nendstream`); const c = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`); kids.push(objs.length);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${n} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (SiteProof financial report) /Producer (SiteProof) >> >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
