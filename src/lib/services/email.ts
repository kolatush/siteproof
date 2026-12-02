/* Email through Resend (https://resend.com) when RESEND_API_KEY is set; otherwise only recorded in the outbox.
   EMAIL_TEST_TO sends every email to one address instead (for test sites whose demo accounts use made-up emails). */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function emailHtml(body: string, link?: string) {
  const url = link ?? process.env.APP_URL ?? "";
  return `<!doctype html><html><body style="margin:0;background:#fbfbf2;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#13242e">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #d9ddd2;border-radius:14px">
<tr><td style="padding:18px 22px;border-bottom:1px solid #d9ddd2;font-weight:800;font-size:20px">SiteProof</td></tr>
<tr><td style="padding:22px;font-size:16px;line-height:1.55">${esc(body).replace(/\n/g, "<br>")}</td></tr>
${url ? `<tr><td style="padding:0 22px 22px"><a href="${esc(url)}" style="display:inline-block;background:#d6127e;color:#fff;text-decoration:none;font-weight:600;padding:11px 18px;border-radius:10px">Open SiteProof</a></td></tr>` : ""}
<tr><td style="padding:14px 22px;border-top:1px solid #d9ddd2;font-size:13px;color:#4d5f69">SiteProof never holds your money. Stage payments are held by a licensed escrow partner.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "RESEND_API_KEY not set" };
  const testTo = process.env.EMAIL_TEST_TO?.trim();
  const realTo = testTo || to;
  const body = testTo && testTo.toLowerCase() !== to.toLowerCase() ? `[Test copy. Meant for ${to}]\n\n${text}` : text;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || "SiteProof <onboarding@resend.dev>", to: [realTo], subject, text: body, html: emailHtml(body), ...(process.env.EMAIL_REPLY_TO ? { reply_to: process.env.EMAIL_REPLY_TO } : {}) }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return { ok: false, error: `Resend ${r.status}: ${(await r.text()).slice(0, 200)}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
