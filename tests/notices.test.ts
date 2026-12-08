import { describe, expect, it } from "vitest";
import { mailOptions } from "@/lib/services";
import { N } from "@/lib/notices/catalog";
import { LOGO_CID } from "@/lib/notices/logo";
import { emailHtml, emailText, inAppText, pushText, whatsappText } from "@/lib/notices/render";
import { SAMPLES } from "@/lib/notices/samples";
import { whatsappTemplates } from "@/lib/notices/whatsapp";

const o = { appUrl: "https://www.siteproofsolutions.com" };

describe("notification design", () => {
  it("renders one notice for every channel", () => {
    const n = { greet: "Ada", ...N.signinCode({ code: "123456", minutes: 2 }) };
    const html = emailHtml(n, { ...o, logoSrc: `cid:${LOGO_CID}` });
    expect(html).toContain(`src="cid:${LOGO_CID}"`);
    expect(html).toContain("123456");
    expect(html).toContain("Hi Ada,");
    expect(emailText(n, o)).toMatch(/^Hi Ada,\n\nYour sign-in code\n\n[\s\S]*Your code is 123456/);
    expect(whatsappText(n, o)).toMatch(/^\*Your sign-in code\*[\s\S]*Code: \*123456\*[\s\S]*_SiteProof_$/);
    expect(pushText(n).title).toBe("Your sign-in code");
    expect(inAppText(n)).toEqual({ title: "Your sign-in code", text: expect.stringContaining("expires in 2 minutes") });
  });

  it("turns app paths into full links and escapes what people typed", () => {
    const n = N.datesChanges({ p: { id: "p1", code: "SP-1", name: "A <b>house</b>" }, owner: "Ada", note: "Use \"care\" & <script>" });
    const html = emailHtml(n, o);
    expect(html).toContain('href="https://www.siteproofsolutions.com/contractor/dates"');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(whatsappText(n, o)).toContain("Update the dates: https://www.siteproofsolutions.com/contractor/dates");
  });

  it("attaches the logo inline only when the email uses it", () => {
    const html = emailHtml(N.ownerWelcome(), { ...o, logoSrc: `cid:${LOGO_CID}` });
    const m = mailOptions("a@x.com", "text", "Hi", undefined, html);
    expect(m.html).toBe(html);
    expect(m.attachments).toEqual([expect.objectContaining({ cid: LOGO_CID, contentType: "image/png" })]);
    expect(mailOptions("a@x.com", "text", "Hi", undefined).attachments).toBeUndefined();
  });

  it("keeps every notification short: a title of a few words and one button", () => {
    expect(SAMPLES.length).toBe(Object.keys(N).length);
    for (const s of SAMPLES) {
      expect(s.notice.title.split(" ").length, s.key).toBeLessThanOrEqual(7);
      expect(s.notice.subject.length, s.key).toBeLessThanOrEqual(90);
      expect(s.notice.body, s.key).not.toMatch(/—/);
    }
  });

  it("prepares a WhatsApp template for each WhatsApp message", () => {
    const t = whatsappTemplates();
    expect(t.length).toBe(SAMPLES.filter((s) => s.channels.includes("WhatsApp")).length);
    const due = t.find((x) => x.name === "sp_due_alert")!;
    expect(due.body).toContain("{{1}}");
    expect(due.body).not.toContain("Lekki duplex");
    expect(due.bodyExamples).toContain("Lekki duplex");
  });
});
