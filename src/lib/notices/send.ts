/* Deliver a Notice over one channel, in the SiteProof design. */
import { services, type Attachment } from "@/lib/services";
import { isIntlNumber } from "@/lib/countries";
import { LOGO_CID } from "./logo";
import { emailHtml, emailText, pushText, whatsappText, type Notice } from "./render";

export type Channel = "Email" | "WhatsApp" | "SMS" | "Push";

export const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

export async function sendNotice(channel: Channel, to: string, n: Notice, attachments?: Attachment[]) {
  const o = { appUrl: appUrl() };
  if (channel === "Email")
    return services.messages.send("Email", to, emailText(n, o), n.subject, attachments, emailHtml(n, { ...o, logoSrc: `cid:${LOGO_CID}`, year: new Date().getFullYear() }));
  if (channel === "Push") {
    const p = pushText(n);
    return services.messages.send("Push", to, `${p.title}: ${p.body}`);
  }
  return services.messages.send(channel, to, whatsappText(n, o));
}

/** Email a Notice with the person's first name in the greeting. */
export const emailNotice = (to: { email: string; name?: string | null }, n: Notice, attachments?: Attachment[]) =>
  sendNotice("Email", to.email, { greet: to.name ? to.name.replace(/^Engr\.?\s*/i, "").split(" ")[0] : undefined, ...n }, attachments);

/** The WhatsApp number to use for a person, or null when they have none that can be read as an international number. */
export const whatsappTo = (phone?: string | null) => {
  let n = (phone ?? "").replace(/[\s\-().]/g, "");
  if (n.startsWith("00")) n = "+" + n.slice(2);
  if (/^0[789]\d{9}$/.test(n)) n = "+234" + n.slice(1); // a Nigerian mobile typed the local way, e.g. 0803 123 4567
  return isIntlNumber(n) ? n : null;
};

/** Send a Notice by email and, when the person has a WhatsApp number, by WhatsApp too. WhatsApp is the alternative to
 *  email, so every notification goes to both. Attachments go by email only; the WhatsApp message points to the app. */
export async function deliverNotice(to: { email: string; name?: string | null; phone?: string | null }, n: Notice, attachments?: Attachment[]) {
  await emailNotice(to, n, attachments);
  const wa = whatsappTo(to.phone);
  if (wa) await sendNotice("WhatsApp", wa, n); // no greeting: it must match the approved WhatsApp template
}
