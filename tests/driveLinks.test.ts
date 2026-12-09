import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import * as ag from "@/domain/agreements";
import { resetDriveCache } from "@/lib/services/gdrive";
import { uploadBytes } from "@/lib/services";
import { makeAdmin, resetDb } from "./helpers";

/* "Free up app storage": once a photo is really in Drive and the checksum matches, the app keeps only the Drive id. */
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = { client_email: "siteproof-archive@sp.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

function fakeDrive() {
  const files = new Map<string, Buffer>(), state = { corrupt: false, down: false };
  let n = 0, pending = "";
  const json = (b: any, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json", ...h } });
  const fn = vi.fn(async (input: any, init: any = {}) => {
    const url = String(input), method = init.method ?? "GET", u = new URL(url);
    if (state.down) return new Response(JSON.stringify({ error: { message: "Backend Error" } }), { status: 503 });
    if (u.hostname === "oauth2.googleapis.com") return json({ access_token: "tok", expires_in: 3600 });
    if (u.pathname === "/drive/v3/drives") return json({ drives: [{ id: "drv1", name: "SiteProof Records" }] });
    if (u.pathname === "/drive/v3/files" && method === "GET") return json({ files: [] });
    if (u.pathname === "/drive/v3/files" && method === "POST") return json({ id: `fold${++n}` });
    if (u.pathname === "/upload/drive/v3/files" && method === "POST") { pending = JSON.parse(init.body).name; return json({}, { location: "https://www.googleapis.com/upload/drive/v3/files?upload_id=x" }); }
    if (u.pathname === "/upload/drive/v3/files" && method === "PUT") { const id = `file${++n}`; files.set(id, Buffer.from(init.body)); return json({ id, name: pending }); }
    const m = /^\/drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (m && files.has(m[1])) {
      const b = files.get(m[1])!;
      if (u.searchParams.get("alt") === "media") return new Response(new Uint8Array(b));
      return json({ md5Checksum: state.corrupt ? "0".repeat(32) : createHash("md5").update(b).digest("hex") });
    }
    return new Response("not found", { status: 404 });
  });
  return { fn, files, state };
}

describe("Documents kept as Drive links", () => {
  let superA: any, project: any;
  const drive = fakeDrive();
  const photo = Buffer.from("fake-jpeg-bytes-".repeat(50)), video = Buffer.from("fake-mp4-bytes-".repeat(80));

  beforeAll(async () => {
    await resetDb();
    resetDriveCache();
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(key);
    vi.stubGlobal("fetch", drive.fn);
    superA = await makeAdmin("Ngozi Eze", "super");
    let owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" });
    owner = await acc.approveOwner(superA, owner.id);
    project = await pr.createProject(owner, {
      name: "4-bed bungalow, Ajah", address: "Plot 14, Ogombo Road, Ajah, Lagos", lat: 6.4698, lng: 3.5852, plan: "standard", escrow: true,
      stages: [{ name: "Foundation", completeMeans: "Strip foundation cast to depth.", amountNaira: 6_000_000 }],
      contractorName: "Emeka Nwosu", contractorPhone: "+2348030000000", contractorEmail: "emeka@builders.test", cardToken: "tok_ok", agree: true,
    });
    const [stage] = await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id));
    const [ins] = await db.insert(schema.inspections).values({ projectId: project.id, stageId: stage.id, inspectorId: superA.id, status: "published", deadline: new Date(), publishedAt: new Date() }).returning();
    await db.insert(schema.uploads).values([{ key: "1-a.jpg", mime: "image/jpeg", data: photo.toString("base64") }, { key: "2-b.mp4", mime: "video/mp4", data: video.toString("base64") }]);
    await db.insert(schema.inspectionMedia).values([{ inspectionId: ins.id, kind: "photo", fileKey: "1-a.jpg", takenAt: new Date() }, { inspectionId: ins.id, kind: "video", fileKey: "2-b.mp4", takenAt: new Date() }]);
  });
  afterAll(() => { delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON; vi.unstubAllGlobals(); resetDriveCache(); });

  const row = async (k: string) => (await db.select().from(schema.uploads).where(eq(schema.uploads.key, k)))[0];

  it("keeps the app copy when Drive's checksum doesn't match", async () => {
    drive.state.corrupt = true;
    await ag.connectArchive(superA, { account: "records@siteproof.test", space: "shared", spaceName: "SiteProof Records" });
    expect((await row("1-a.jpg")).data).not.toBeNull();
    drive.state.corrupt = false;
  });

  it("removes the app copy once the file is safely in Drive, and still serves it from Drive", async () => {
    expect(await ag.offloadUploads()).toBe(2);
    const r = await row("1-a.jpg");
    expect(r.data).toBeNull();
    expect(r.size).toBe(photo.length);
    expect(drive.files.get(r.driveId!)!.equals(photo)).toBe(true);
    expect((await uploadBytes(r))!.equals(photo)).toBe(true);
    expect(await ag.syncArchive()).toBe(0); // nothing re-copied
  });

  it("serves nothing (rather than crashing) if Drive is down", async () => {
    drive.state.down = true;
    expect(await uploadBytes(await row("1-a.jpg"))).toBeNull();
    await expect(ag.disconnectArchive(superA)).rejects.toThrow("Google Drive stopped");
    expect((await ag.storageSettings()).provider).toBe("gdrive"); // still connected, nothing lost
    drive.state.down = false;
  });

  it("is a setting the Super admin can turn off; files already in Drive stay there", async () => {
    const s = await ag.storageSettings();
    expect(s.offload).toBe(true);
    expect(await ag.saveArchiveSettings(superA, { root: s.root, pattern: s.pattern, folders: s.folders, autoCopy: s.autoCopy, shareWithParties: s.shareWithParties, offload: false })).toBe("Settings saved");
    expect((await ag.storageSettings()).offload).toBe(false);
    expect((await row("2-b.mp4")).data).toBeNull();
  });

  it("copies files back into SiteProof before disconnecting Drive", async () => {
    await ag.disconnectArchive(superA);
    for (const [k, b] of [["1-a.jpg", photo], ["2-b.mp4", video]] as const) {
      const r = await row(k);
      expect(r.driveId).toBeNull();
      expect(Buffer.from(r.data!, "base64").equals(b)).toBe(true);
    }
    const [log] = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "Document archive disconnected"));
    expect(log.detail).toContain("2 files kept only in Drive copied back");
  });
});
