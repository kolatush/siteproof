import { beforeEach, describe, expect, it } from "vitest";
import { allowedRecipient, gmailMessages, mailOptions } from "@/lib/services";
import { lastEmail, resetDb } from "./helpers";

describe("real email (Google Workspace)", () => {
  it("emails everyone when no allowlist is set", () => {
    expect(allowedRecipient("anyone@example.com", "")).toBe(true);
  });
  it("only emails allowlisted addresses and domains on test deployments", () => {
    const list = "kola@siteproofsolutions.com, @gmail.com";
    expect(allowedRecipient("Kola@SiteProofSolutions.com", list)).toBe(true);
    expect(allowedRecipient("someone@gmail.com", list)).toBe(true);
    expect(allowedRecipient("bayo@alabiworks.ng", list)).toBe(false);
  });
  it("builds the message with the sender, reply-to and PDF attachments", () => {
    process.env.EMAIL_FROM = "SiteProof <noreply@siteproofsolutions.com>";
    process.env.EMAIL_REPLY_TO = "hello@siteproofsolutions.com";
    const pdf = Buffer.from("PDF");
    const o = mailOptions("o@x.com", "Hi", undefined, [{ filename: "a.pdf", mime: "application/pdf", content: pdf }]);
    expect(o).toMatchObject({ from: "SiteProof <noreply@siteproofsolutions.com>", to: "o@x.com", subject: "SiteProof update", text: "Hi", replyTo: "hello@siteproofsolutions.com" });
    expect(o.attachments).toEqual([{ filename: "a.pdf", content: pdf, contentType: "application/pdf" }]);
  });
});

describe("Gmail adapter logs each delivery", () => {
  beforeEach(async () => { await resetDb(); process.env.EMAIL_ALLOWLIST = ""; });

  it("records sent, failed and blocked emails without throwing", async () => {
    await gmailMessages(async () => ({ sendMail: async () => ({ messageId: "<m1@gmail>" }) })).send("Email", "a@x.com", "Hello", "Hi");
    expect(await lastEmail("a@x.com")).toMatchObject({ status: "sent", providerId: "<m1@gmail>" });

    await gmailMessages(async () => ({ sendMail: async () => { throw new Error("535 Username and Password not accepted"); } })).send("Email", "b@x.com", "Hello", "Hi");
    expect(await lastEmail("b@x.com")).toMatchObject({ status: "failed", error: "535 Username and Password not accepted" });

    process.env.EMAIL_ALLOWLIST = "@siteproofsolutions.com";
    await gmailMessages(async () => { throw new Error("should not connect"); }).send("Email", "c@x.com", "Hello", "Hi");
    expect(await lastEmail("c@x.com")).toMatchObject({ status: "blocked" });
  });
});
