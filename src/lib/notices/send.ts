/* Deliver a Notice over one channel, in the SiteProof design. */
import { services, type Attachment } from "@/lib/services";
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
