/* External services behind small interfaces. Each has a "mock" adapter used until a real provider is signed.
   To go live, add an adapter (e.g. escrow/partner.ts) and select it with the matching *_PROVIDER env var. */
import { randomBytes } from "node:crypto";
import { DriveError, downloadFromDrive, driveMd5, findSharedDrive, resetDriveCache, serviceKey, uploadToDrive } from "./gdrive";
import { db, schema } from "@/db";
import { LOGO_CID, LOGO_PNG_BASE64 } from "@/lib/notices/logo";
import { F, isSealed, revealBytes } from "@/lib/crypto";

const ref = (p: string) => `${p}-${randomBytes(4).toString("hex").toUpperCase()}`;

export interface EscrowProvider {
  /** Ask the partner for funding instructions for a stage. Money goes from the owner straight to the partner. */
  requestFunding(input: { projectCode: string; stageIdx: number; amountKobo: number }): Promise<{ ref: string; payTo: string }>;
  /** Ask the partner to release a funded stage to the contractor. */
  instructRelease(input: { fundingRef: string; amountKobo: number; payee: string }): Promise<{ ref: string }>;
}
export interface IdentityProvider {
  verifyNin(nin: string, name: string): Promise<{ ok: boolean; reason?: string }>;
  verifyBvn(bvn: string, name: string): Promise<{ ok: boolean; reason?: string }>;
}
export interface CardProvider {
  charge(input: { amountKobo: number; description: string; cardToken: string }): Promise<{ ok: boolean; ref: string; reason?: string }>;
}
export type Attachment = { filename: string; mime: string; content: Buffer };
export interface MessageProvider {
  /** Attachments and html are sent with emails only (the project agreement PDF; the branded design from src/lib/notices). */
  send(channel: "Email" | "WhatsApp" | "SMS" | "Push", to: string, body: string, subject?: string, attachments?: Attachment[], html?: string): Promise<void>;
}
/** External archive for project files (Google Drive: a folder per project, a subfolder per type).
 *  The real adapter uses the Drive API with a service account added to a Shared drive (or OAuth as the archive account). */
export interface ArchiveProvider {
  connect(input: { account: string; space: "shared" | "my"; spaceName: string }): Promise<{ ok: boolean; ref: string; reason?: string }>;
  upload(input: { path: string[]; name: string; mime: string; content: Buffer }): Promise<{ ref: string }>;
  /** A copied file's bytes, or null when copies are simulated. */
  download(ref: string): Promise<Buffer | null>;
  /** A copied file's MD5, or null when copies are simulated (so nothing is ever removed from the app). */
  md5(ref: string): Promise<string | null>;
}

const mockEscrow: EscrowProvider = {
  async requestFunding() {
    return { ref: ref("ESC-F"), payTo: "Escrow partner collection account (placeholder)" };
  },
  async instructRelease() {
    return { ref: ref("ESC-R") };
  },
};

/* Mock rule: any 11-digit number passes, except numbers ending in 000, which fail (to test the failure path). */
const mockIdentity: IdentityProvider = {
  async verifyNin(nin) {
    if (!/^\d{11}$/.test(nin)) return { ok: false, reason: "A NIN has 11 digits" };
    return nin.endsWith("000") ? { ok: false, reason: "NIN not found" } : { ok: true };
  },
  async verifyBvn(bvn) {
    if (!/^\d{11}$/.test(bvn)) return { ok: false, reason: "A BVN has 11 digits" };
    return bvn.endsWith("000") ? { ok: false, reason: "BVN not found" } : { ok: true };
  },
};

/* Mock rule: card token "decline" is declined. */
const mockCard: CardProvider = {
  async charge({ cardToken }) {
    return cardToken === "decline" ? { ok: false, ref: "", reason: "Card declined" } : { ok: true, ref: ref("PAY") };
  },
};

const mockMessages: MessageProvider = {
  async send(channel, to, body, subject, attachments, html) {
    await db.insert(schema.outbox).values({ channel, to, body, subject, html: channel === "Email" ? html ?? null : null, attachments: channel === "Email" && attachments?.length ? attachments.map((a) => a.filename) : null });
  },
};

/* Real email through the SiteProof Google Workspace account (Gmail SMTP), selected with EMAIL_PROVIDER=gmail.
   SMTP_USER is the Workspace mailbox that signs in (e.g. kolawole@siteproofsolutions.com) and SMTP_PASS is an app password
   for it (Google Account > Security > 2-Step Verification > App passwords). EMAIL_FROM may use one of that mailbox's
   aliases, such as noreply@. Every message is still written to the outbox with its delivery status; older rows stay
   "logged" and are never re-sent. WhatsApp, SMS and Push stay on the mock until those providers are signed.
   EMAIL_ALLOWLIST (optional, comma-separated addresses or @domains): when set, only matching recipients are emailed and the
   rest are logged as "blocked". Use it on test deployments so seeded demo addresses are never emailed. */
export function allowedRecipient(to: string, list = process.env.EMAIL_ALLOWLIST ?? ""): boolean {
  const items = list.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!items.length) return true;
  const addr = to.trim().toLowerCase();
  return items.some((i) => (i.startsWith("@") ? addr.endsWith(i) : addr === i));
}

export function mailOptions(to: string, body: string, subject: string | undefined, attachments: Attachment[] | undefined, html?: string) {
  const files: { filename: string; content: Buffer; contentType: string; cid?: string }[] = (attachments ?? []).map((a) => ({ filename: a.filename, content: a.content, contentType: a.mime }));
  /* The branded email shows the logo from an inline attachment (cid), so it appears without "load images". */
  if (html?.includes(`cid:${LOGO_CID}`)) files.push({ filename: "siteproof.png", content: Buffer.from(LOGO_PNG_BASE64, "base64"), contentType: "image/png", cid: LOGO_CID });
  return {
    from: process.env.EMAIL_FROM || "SiteProof <info@siteproofsolutions.com>",
    to,
    subject: subject || "SiteProof update",
    text: body,
    ...(html ? { html } : {}),
    ...(process.env.EMAIL_REPLY_TO ? { replyTo: process.env.EMAIL_REPLY_TO } : {}),
    ...(files.length ? { attachments: files } : {}),
  };
}

type Transport = { sendMail(o: ReturnType<typeof mailOptions>): Promise<{ messageId?: string }> };
let gmailTransport: Transport | undefined;
async function defaultTransport(): Promise<Transport> {
  if (!gmailTransport) {
    const nodemailer = (await import("nodemailer")).default;
    gmailTransport = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    });
  }
  return gmailTransport;
}

export function gmailMessages(getTransport: () => Promise<Transport> = defaultTransport): MessageProvider {
  return {
    async send(channel, to, body, subject, attachments, html) {
      if (channel !== "Email") return mockMessages.send(channel, to, body, subject, attachments);
      const row = { channel, to, body, subject, html: html ?? null, attachments: attachments?.length ? attachments.map((a) => a.filename) : null };
      if (!allowedRecipient(to)) {
        await db.insert(schema.outbox).values({ ...row, status: "blocked" });
        return;
      }
      let status = "failed", providerId: string | null = null, error: string | null = null;
      try {
        const info = await (await getTransport()).sendMail(mailOptions(to, body, subject, attachments, html));
        status = "sent"; providerId = info.messageId ?? null;
      } catch (e) {
        error = String((e as Error)?.message ?? e).slice(0, 500);
      }
      /* A failed email never breaks the action that caused it (sign-up, payment, ticket reply); it is logged for an admin to see. */
      await db.insert(schema.outbox).values({ ...row, status, providerId, error, sentAt: status === "sent" ? new Date() : null });
      if (status !== "sent") console.error(`[email] to ${to} failed: ${error}`);
    },
  };
}

/* Mock rule: any account email connects; uploads only record a reference (see archive_files). */
const mockArchive: ArchiveProvider = {
  async connect({ account }) {
    return /\S+@\S+\.\S+/.test(account) ? { ok: true, ref: ref("GD") } : { ok: false, ref: "", reason: "Enter the Google account that will own the archive" };
  },
  async upload() {
    return { ref: ref("GD-F") };
  },
  async download() { return null; },
  async md5() { return null; },
};

/* Live Google Drive when GOOGLE_SERVICE_ACCOUNT_JSON is set: the service account must be a Content manager of the Shared drive. */
const googleArchive = (k: NonNullable<ReturnType<typeof serviceKey>>): ArchiveProvider => ({
  async connect({ space, spaceName }) {
    if (space !== "shared") return { ok: false, ref: "", reason: "Use a Shared drive. The service account can't keep files in a person's My Drive." };
    try {
      resetDriveCache();
      const id = await findSharedDrive(k, spaceName);
      return id ? { ok: true, ref: id } : { ok: false, ref: "", reason: `SiteProof can't see a Shared drive called "${spaceName}". In Google Drive, add ${k.client_email} to it as a Content manager, then try again.` };
    } catch (e) {
      return { ok: false, ref: "", reason: e instanceof DriveError ? e.message : "Google Drive couldn't be reached" };
    }
  },
  async upload(input) {
    return { ref: await uploadToDrive(k, input) };
  },
  download: (id) => downloadFromDrive(k, id),
  md5: (id) => driveMd5(k, id),
});

/** The bytes of an upload row: from the database, or from Google Drive once the app copy was removed. */
export async function uploadBytes(row: { key: string; data: string | null; driveId: string | null }): Promise<Buffer | null> {
  if (row.data != null) return isSealed(row.data) ? revealBytes(row.data, `${F.file}:${row.key}`) : Buffer.from(row.data, "base64");
  if (!row.driveId) return null;
  try { return await services.archive.download(row.driveId); } catch (e) { console.error("Drive download failed", e); return null; }
}

/** Whether the archive really uploads to Google Drive, and the address to add to the Shared drive. */
export function archiveMode(): { live: boolean; serviceEmail: string | null } {
  const k = serviceKey();
  return { live: !!k, serviceEmail: k?.client_email ?? null };
}

export const services = {
  escrow: mockEscrow,
  identity: mockIdentity,
  card: mockCard,
  messages: process.env.EMAIL_PROVIDER === "gmail" && process.env.SMTP_USER && process.env.SMTP_PASS ? gmailMessages() : mockMessages,
  get archive(): ArchiveProvider { const k = serviceKey(); return k ? googleArchive(k) : mockArchive; },
};
