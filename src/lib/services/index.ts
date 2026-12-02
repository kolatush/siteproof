/* External services behind small interfaces. Each has a "mock" adapter used until a real provider is signed.
   To go live, add an adapter (e.g. escrow/partner.ts) and select it with the matching *_PROVIDER env var. */
import { randomBytes } from "node:crypto";
import { db, schema } from "@/db";
import { sendEmail } from "./email";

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
export interface MessageProvider {
  send(channel: "Email" | "WhatsApp" | "SMS" | "Push", to: string, body: string, subject?: string): Promise<void>;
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

/* Every message is kept in the outbox (the record of what was sent). Email goes out through Resend when RESEND_API_KEY is set.
   WhatsApp and SMS stay in the outbox until a provider is connected. */
const messages: MessageProvider = {
  async send(channel, to, body, subject) {
    await db.insert(schema.outbox).values({ channel, to, body, subject });
    if (channel === "Email" && process.env.RESEND_API_KEY) {
      const r = await sendEmail(to, subject ?? "SiteProof update", body);
      if (!r.ok) console.error("email failed", r.error);
    }
  },
};

export const services = {
  escrow: mockEscrow,
  identity: mockIdentity,
  card: mockCard,
  messages,
};
