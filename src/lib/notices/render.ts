/* One design for every SiteProof notification. A Notice is written once (see catalog.ts) and rendered here for each
   channel: a branded HTML email with a plain-text twin, a WhatsApp message, a push banner and the in-app alert.
   No server-only imports: the prototype bundles this file to preview every notification. */
import { LOGO_DATA_URI, LOGO_H, LOGO_W } from "./logo";

export type Tone = "info" | "good" | "warn" | "alert";

export interface Notice {
  /** Email subject. Short, and starts with what happened. */
  subject: string;
  /** Headline: email title, push title and in-app bold line. A few words. */
  title: string;
  /** One or two short sentences that make sense on their own (in-app, push, WhatsApp). Blank line = new paragraph. */
  body: string;
  /** First name for the greeting. */
  greet?: string;
  /** A one-time code, shown large. */
  code?: string;
  /** Words from a person (support reply, owner's note), shown in a quote box. */
  quote?: string;
  /** Reference details: Project ID, stage, amount, ref. Email and WhatsApp only. */
  facts?: [string, string][];
  /** One button. href is a full URL or a path in the app ("/owner"). */
  cta?: { label: string; href: string };
  /** Small print under the button, such as "If this wasn't you...". */
  foot?: string;
  /** Colour of the band under the logo: info (brand pink), good, warn, alert. */
  tone?: Tone;
}

export const BRAND = {
  ink: "#13242e", text: "#33454f", mute: "#5d6e77", line: "#e6e4da", page: "#f4f3ec", panel: "#ffffff",
  pin: "#d6127e", pinDark: "#8f0a52", pinBg: "#fce4f1", sea: "#0f4a5e", seaBg: "#e1f1f6",
  tones: { info: "#d6127e", good: "#1f8a5b", warn: "#c26a12", alert: "#c0262d" } as Record<Tone, string>,
  font: "Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  support: "info@siteproofsolutions.com",
  tagline: "Independent stage inspections and escrow-backed stage payments",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paras = (s: string) => s.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
export const absUrl = (href: string, appUrl: string) => (/^https?:\/\//.test(href) ? href : appUrl.replace(/\/$/, "") + href);

export interface EmailOptions {
  /** Base URL for links in the app, e.g. https://www.siteproofsolutions.com */
  appUrl: string;
  /** Image source for the logo: "cid:..." in real emails, the data URI in previews. */
  logoSrc?: string;
  year?: number;
}

/** Table-based, inline-styled HTML that holds up in Gmail, Outlook and Apple Mail, on phones and desktops. */
export function emailHtml(n: Notice, o: EmailOptions): string {
  const B = BRAND, band = B.tones[n.tone ?? "info"], f = B.font;
  const p = (t: string, extra = "") => `<p style="margin:0 0 14px;font:400 15px/1.6 ${f};color:${B.text};${extra}">${esc(t).replace(/\n/g, "<br>")}</p>`;
  const rows: string[] = [];
  if (n.greet) rows.push(p(`Hi ${n.greet},`));
  rows.push(`<h1 style="margin:0 0 12px;font:700 22px/1.3 ${f};color:${B.ink};letter-spacing:-.01em">${esc(n.title)}</h1>`);
  for (const t of paras(n.body)) rows.push(p(t));
  if (n.code) rows.push(`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background:${B.pinBg};border-radius:12px;padding:14px 22px;font:700 30px/1 'SFMono-Regular',Menlo,Consolas,monospace;letter-spacing:.32em;color:${B.pinDark}">${esc(n.code)}</td></tr></table>`);
  if (n.quote) rows.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr><td style="border-left:4px solid ${B.pin};background:#f7f7f2;border-radius:0 10px 10px 0;padding:12px 16px;font:400 15px/1.6 ${f};color:${B.ink}">${paras(n.quote).map((t) => esc(t).replace(/\n/g, "<br>")).join("<br><br>")}</td></tr></table>`);
  if (n.facts?.length) rows.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-top:1px solid ${B.line}">${n.facts.map(([k, v]) =>
    `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid ${B.line};font:400 14px/1.4 ${f};color:${B.mute};white-space:nowrap;vertical-align:top">${esc(k)}</td><td align="right" style="padding:9px 0;border-bottom:1px solid ${B.line};font:600 14px/1.4 ${f};color:${B.ink}">${esc(v)}</td></tr>`).join("")}</table>`);
  if (n.cta) rows.push(`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="border-radius:10px;background:${B.pin}"><a href="${esc(absUrl(n.cta.href, o.appUrl))}" style="display:inline-block;padding:13px 24px;font:600 15px/1 ${f};color:#ffffff;text-decoration:none;border-radius:10px">${esc(n.cta.label)}</a></td></tr></table>`);
  if (n.foot) rows.push(`<p style="margin:4px 0 0;font:400 13px/1.55 ${f};color:${B.mute}">${esc(n.foot)}</p>`);
  const pre = paras(n.body)[0] ?? "";
  const logo = o.logoSrc ?? LOGO_DATA_URI;
  return `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(n.subject)}</title><style>@media (max-width:480px){.sp-pad{padding-left:20px!important;padding-right:20px!important}}</style></head>
<body style="margin:0;padding:0;background:${B.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${B.page}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${B.panel};border:1px solid ${B.line};border-radius:16px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td class="sp-pad" style="padding:22px 32px 18px"><img src="${esc(logo)}" width="${LOGO_W}" height="${LOGO_H}" alt="SiteProof" style="display:block;border:0;outline:none;font:700 20px ${f};color:${B.ink}"></td></tr>
<tr><td style="height:4px;line-height:4px;font-size:0;background:${band}">&nbsp;</td></tr>
<tr><td class="sp-pad" style="padding:28px 32px 18px">${rows.join("\n")}</td></tr>
</table></td></tr>
<tr><td style="padding:18px 8px 0;text-align:center;font:400 12px/1.6 ${f};color:${B.mute}">
<b style="color:${B.ink}">SiteProof</b> · ${esc(B.tagline)}<br>
Questions? Reply to this email or write to <a href="mailto:${B.support}" style="color:${B.sea}">${B.support}</a>.<br>
SiteProof never asks for your password or sign-in code.${o.year ? `<br>© ${o.year} SiteProof` : ""}
</td></tr></table></td></tr></table></body></html>`;
}

/** The plain-text twin of the email (for clients that don't show HTML, and for the outbox). */
export function emailText(n: Notice, o: Pick<EmailOptions, "appUrl">): string {
  const out: string[] = [];
  if (n.greet) out.push(`Hi ${n.greet},`);
  out.push(n.title);
  out.push(...paras(n.body));
  if (n.code) out.push(`Your code is ${n.code}`);
  if (n.quote) out.push(paras(n.quote).map((t) => `"${t}"`).join("\n\n"));
  if (n.facts?.length) out.push(n.facts.map(([k, v]) => `${k}: ${v}`).join("\n"));
  if (n.cta) out.push(`${n.cta.label}: ${absUrl(n.cta.href, o.appUrl)}`);
  if (n.foot) out.push(n.foot);
  out.push(`SiteProof · ${BRAND.support}`);
  return out.join("\n\n");
}

/** WhatsApp: bold title, the short body, the key facts and one link. WhatsApp formatting: *bold*. */
export function whatsappText(n: Notice, o: Pick<EmailOptions, "appUrl">): string {
  const out = [`*${n.title}*`, ...paras(n.body)];
  if (n.code) out.push(`Code: *${n.code}*`);
  if (n.quote) out.push(`"${n.quote.trim()}"`);
  if (n.facts?.length) out.push(n.facts.map(([k, v]) => `${k}: ${v}`).join("\n"));
  if (n.cta) out.push(`${n.cta.label}: ${absUrl(n.cta.href, o.appUrl)}`);
  out.push("_SiteProof_");
  return out.join("\n\n");
}

/** Push banner: title plus the first sentence or two, cut to fit a lock screen. */
export function pushText(n: Notice): { title: string; body: string } {
  const b = paras(n.body).join(" ");
  return { title: n.title, body: b.length > 160 ? b.slice(0, 157).trimEnd() + "…" : b };
}

/** In-app alert (the bell and the Alerts page): bold title and the body. */
export function inAppText(n: Notice): { title: string; text: string } {
  return { title: n.title, text: paras(n.body).join(" ") + (n.quote ? ` "${n.quote.trim()}"` : "") };
}
