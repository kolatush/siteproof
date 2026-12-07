import { describe, expect, it } from "vitest";
import { allowedRecipient, resendPayload } from "@/lib/services";

describe("real email (Resend)", () => {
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
    const p = resendPayload("o@x.com", "Hi", undefined, [{ filename: "a.pdf", mime: "application/pdf", content: Buffer.from("PDF") }]);
    expect(p).toMatchObject({ from: "SiteProof <noreply@siteproofsolutions.com>", to: ["o@x.com"], subject: "SiteProof update", text: "Hi", reply_to: "hello@siteproofsolutions.com" });
    expect(p.attachments).toEqual([{ filename: "a.pdf", content: Buffer.from("PDF").toString("base64"), content_type: "application/pdf" }]);
  });
});

describe("Resend adapter logs each delivery", async () => {
  const { vi, beforeEach } = await import("vitest");
  const { resendMessages } = await import("@/lib/services");
  const { resetDb, lastEmail } = await import("./helpers");
  beforeEach(async () => { await resetDb(); process.env.EMAIL_ALLOWLIST = ""; });

  it("records sent, failed and blocked emails without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "re_123" }), { status: 200 })));
    await resendMessages.send("Email", "a@x.com", "Hello", "Hi");
    expect(await lastEmail("a@x.com")).toMatchObject({ status: "sent", providerId: "re_123" });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 })));
    await resendMessages.send("Email", "b@x.com", "Hello", "Hi");
    expect(await lastEmail("b@x.com")).toMatchObject({ status: "failed", error: "403 domain not verified" });

    process.env.EMAIL_ALLOWLIST = "@siteproofsolutions.com";
    await resendMessages.send("Email", "c@x.com", "Hello", "Hi");
    expect(await lastEmail("c@x.com")).toMatchObject({ status: "blocked" });
    vi.unstubAllGlobals();
  });
});
