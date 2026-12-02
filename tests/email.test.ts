import { afterEach, describe, expect, it, vi } from "vitest";
import { emailHtml, sendEmail } from "@/lib/services/email";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("email", () => {
  it("does nothing without an API key", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await sendEmail("a@b.ng", "Hi", "Body")).ok).toBe(false);
  });
  it("sends through Resend with the sender, reply-to and branded HTML", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test"); vi.stubEnv("EMAIL_FROM", "SiteProof <n@x.ng>"); vi.stubEnv("EMAIL_REPLY_TO", "help@x.ng"); vi.stubEnv("EMAIL_TEST_TO", "");
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect((await sendEmail("owner@x.ng", "Your code", "Code 123456 <b>")).ok).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(url).toBe("https://api.resend.com/emails");
    expect(body).toMatchObject({ from: "SiteProof <n@x.ng>", to: ["owner@x.ng"], subject: "Your code", reply_to: "help@x.ng" });
    expect(body.html).toContain("Code 123456 &lt;b&gt;");
  });
  it("reports a provider refusal", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("domain not verified", { status: 403 })));
    expect(await sendEmail("a@b.ng", "Hi", "Body")).toMatchObject({ ok: false, error: expect.stringContaining("403") });
  });
  it("escapes the body in HTML", () => { expect(emailHtml("<script>")).not.toContain("<script>"); });
});
