/* External services behind small interfaces. Each has a "mock" adapter used until a real provider is signed.
   To go live, add an adapter (e.g. escrow/partner.ts) and select it with the matching *_PROVIDER env var. */
import { randomBytes } from "node:crypto";
import { DriveError, findSharedDrive, resetDriveCache, serviceKey, uploadToDrive } from "./gdrive";
import { db, schema } from "@/db";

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
  /** Attachments are sent with emails only (e.g. the project agreement PDF). */
  send(channel: "Email" | "WhatsApp" | "SMS" | "Push", to: string, body: string, subject?: string, attachments?: Attachment[]): Promise<void>;
}
/** External archive for project files (Google Drive: a folder per project, a subfolder per type).
 *  The real adapter uses the Drive API with a service account added to a Shared drive (or OAuth as the archive account). */
export interface ArchiveProvider {
  connect(input: { account: string; space: "shared" | "my"; spaceName: string }): Promise<{ ok: boolean; ref: string; reason?: string }>;
  upload(input: { path: string[]; name: string; mime: string; content: Buffer }): Promise<{ ref: string }>;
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
  async send(channel, to, body, subject, attachments) {
    await db.insert(schema.outbox).values({ channel, to, body, subject, attachments: channel === "Email" && attachments?.length ? attachments.map((a) => a.filename) : null });
  },
};

/* Mock rule: any account email connects; uploads only record a reference (see archive_files). */
const mockArchive: ArchiveProvider = {
  async connect({ account }) {
    return /\S+@\S+\.\S+/.test(account) ? { ok: true, ref: ref("GD") } : { ok: false, ref: "", reason: "Enter the Google account that will own the archive" };
  },
  async upload() {
    return { ref: ref("GD-F") };
  },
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
});

/** Whether the archive really uploads to Google Drive, and the address to add to the Shared drive. */
export function archiveMode(): { live: boolean; serviceEmail: string | null } {
  const k = serviceKey();
  return { live: !!k, serviceEmail: k?.client_email ?? null };
}

export const services = {
  escrow: mockEscrow,
  identity: mockIdentity,
  card: mockCard,
  messages: mockMessages,
  get archive(): ArchiveProvider { const k = serviceKey(); return k ? googleArchive(k) : mockArchive; },
};
