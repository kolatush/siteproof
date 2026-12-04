import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { archiveMode, services } from "@/lib/services";
import { resetDriveCache, serviceKey } from "@/lib/services/gdrive";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = { client_email: "siteproof-archive@sp.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

type Call = { method: string; url: string; body?: any; headers: Record<string, string> };
function fakeDrive(opts: { drives?: { id: string; name: string }[] } = {}) {
  const calls: Call[] = [], folders: { id: string; name: string; parent: string }[] = [];
  let n = 0;
  const json = (b: any, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json", ...h } });
  const fn = vi.fn(async (input: any, init: any = {}) => {
    const url = String(input), method = init.method ?? "GET";
    const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    calls.push({ method, url, body: init.body, headers });
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      const jwt = new URLSearchParams(String(init.body)).get("assertion")!.split(".");
      const ok = createVerify("RSA-SHA256").update(`${jwt[0]}.${jwt[1]}`).verify(publicKey, Buffer.from(jwt[2], "base64url"));
      return ok ? json({ access_token: "tok", expires_in: 3600 }) : new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    }
    expect(headers.authorization).toBe("Bearer tok");
    const u = new URL(url);
    if (u.pathname === "/drive/v3/drives") {
      const name = /name = '(.*)'/.exec(u.searchParams.get("q")!)![1];
      return json({ drives: (opts.drives ?? []).filter((d) => d.name === name) });
    }
    if (u.pathname === "/drive/v3/files" && method === "GET") {
      const m = /name = '(.*)' and '(.*)' in parents/.exec(u.searchParams.get("q")!)!;
      return json({ files: folders.filter((f) => f.name === m[1] && f.parent === m[2]).map((f) => ({ id: f.id })) });
    }
    if (u.pathname === "/drive/v3/files" && method === "POST") {
      const b = JSON.parse(init.body); const id = `fold${++n}`; folders.push({ id, name: b.name, parent: b.parents[0] }); return json({ id });
    }
    if (u.pathname === "/upload/drive/v3/files" && method === "POST") return json({}, { location: "https://www.googleapis.com/upload/drive/v3/files?upload_id=abc" });
    if (u.pathname === "/upload/drive/v3/files" && method === "PUT") return json({ id: "file123" });
    return new Response("not found", { status: 404 });
  });
  return { fn, calls, folders };
}

describe("Google Drive archive (live adapter)", () => {
  beforeEach(() => { resetDriveCache(); process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(key); });
  afterEach(() => { delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON; vi.unstubAllGlobals(); });

  it("reads the key as raw JSON or base64, and stays simulated without it", () => {
    expect(archiveMode()).toEqual({ live: true, serviceEmail: key.client_email });
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = Buffer.from(JSON.stringify(key)).toString("base64");
    expect(serviceKey()?.client_email).toBe(key.client_email);
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    expect(archiveMode().live).toBe(false);
  });

  it("connects only to a Shared drive the service account was added to", async () => {
    const d = fakeDrive({ drives: [{ id: "drv1", name: "SiteProof Records" }] });
    vi.stubGlobal("fetch", d.fn);
    expect(await services.archive.connect({ account: "records@x.test", space: "shared", spaceName: "SiteProof Records" })).toEqual({ ok: true, ref: "drv1" });
    const miss = await services.archive.connect({ account: "records@x.test", space: "shared", spaceName: "Other" });
    expect(miss.ok).toBe(false);
    expect(miss.reason).toContain(key.client_email);
    expect((await services.archive.connect({ account: "records@x.test", space: "my", spaceName: "" })).reason).toContain("Shared drive");
  });

  it("creates the folder path once and uploads the file into it", async () => {
    const d = fakeDrive({ drives: [{ id: "drv1", name: "SiteProof Records" }] });
    vi.stubGlobal("fetch", d.fn);
    const path = ["SiteProof Records", "SiteProof Projects", "SP-LAG-2026-0001 Ajah", "Agreements"];
    expect(await services.archive.upload({ path, name: "a.pdf", mime: "application/pdf", content: Buffer.from("%PDF-1.4") })).toEqual({ ref: "file123" });
    expect(d.folders.map((f) => `${f.parent}>${f.name}`)).toEqual(["drv1>SiteProof Projects", "fold1>SP-LAG-2026-0001 Ajah", "fold2>Agreements"]);
    const start = d.calls.find((c) => c.method === "POST" && c.url.includes("uploadType=resumable"))!;
    expect(JSON.parse(start.body)).toEqual({ name: "a.pdf", parents: ["fold3"] });
    expect(start.headers["x-upload-content-type"]).toBe("application/pdf");
    await services.archive.upload({ path, name: "b.pdf", mime: "application/pdf", content: Buffer.from("x") });
    expect(d.folders).toHaveLength(3); // folders reused
    expect(d.calls.filter((c) => c.url.startsWith("https://oauth2")).length).toBe(1); // token reused
  });

  it("explains a missing Shared drive when uploading", async () => {
    vi.stubGlobal("fetch", fakeDrive().fn);
    await expect(services.archive.upload({ path: ["Gone", "X"], name: "a.txt", mime: "text/plain", content: Buffer.from("x") })).rejects.toThrow(`Add ${key.client_email}`);
  });
});
