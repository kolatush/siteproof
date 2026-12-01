import { describe, expect, it } from "vitest";
import { periodRange, type Report } from "@/domain/finance";
import { fmtCell, reportPdf, reportXlsx } from "@/lib/exporters";

const rep: Report = { key: "pl", title: "Profit and loss", note: "Test (note)", cols: [["Line", "t"], ["Amount", "n"]],
  rows: [{ c: ["Setup fees", 60_000_000] }, { c: ["Inspector pay", -2_400_000] }, { c: ["Net profit", 57_600_000], b: true }, { c: ["Net margin", 0.96], p: true }] };

describe("financial reports", () => {
  it("works out report periods", () => {
    const now = new Date(Date.UTC(2026, 11, 1, 12));
    expect(periodRange("lastmonth", now)[0].toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(periodRange("quarter", now)[0].toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(periodRange("all", now)[0].getTime()).toBe(0);
  });
  it("formats naira and negatives", () => {
    expect(fmtCell(-2_400_000, "n")).toBe("-₦24,000");
    expect(fmtCell(-0.2, "n")).toBe("₦0");
    expect(fmtCell(0.962, "p")).toBe("96.2%");
  });
  it("builds a real xlsx (zip) and pdf", () => {
    const x = reportXlsx([rep], "All time", "1 Dec 2026");
    expect(x.subarray(0, 2).toString()).toBe("PK");
    expect(x.toString("utf8")).toContain("<v>600000</v>");
    const p = reportPdf([rep], "All time", "1 Dec 2026").toString("latin1");
    expect(p.startsWith("%PDF-1.4")).toBe(true);
    expect(p).toContain("(N600,000)");
    expect(p).toContain("Powered by stratvanta.com");
    expect(p.trimEnd().endsWith("%%EOF")).toBe(true);
  });
});
