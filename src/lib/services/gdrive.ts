import { createSign } from "node:crypto";

/* Real Google Drive archive: a service account that is a Content manager of a Shared drive.
 * Set GOOGLE_SERVICE_ACCOUNT_JSON to the service account's JSON key (raw JSON or base64). No SDK needed. */

type Key = { client_email: string; private_key: string; token_uri?: string };
const API = "https://www.googleapis.com/drive/v3", UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";

export function serviceKey(raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON): Key | null {
  if (!raw?.trim()) return null;
  const txt = raw.trim().startsWith("{") ? raw.trim() : Buffer.from(raw.trim(), "base64").toString("utf8");
  try {
    const k = JSON.parse(txt);
    if (!k.client_email || !k.private_key) return null;
    return { ...k, private_key: String(k.private_key).replace(/\\n/g, "\n") };
  } catch { return null; }
}

export class DriveError extends Error {}

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
let cached: { token: string; exp: number; email: string } | null = null;

async function token(k: Key): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.email === k.client_email && cached.exp - 60 > now) return cached.token;
  const aud = k.token_uri ?? "https://oauth2.googleapis.com/token";
  const unsigned = `${b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64u(JSON.stringify({ iss: k.client_email, scope: "https://www.googleapis.com/auth/drive", aud, iat: now, exp: now + 3600 }))}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(k.private_key);
  const r = await fetch(aud, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64u(sig)}` }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new DriveError(`Google refused the service account key (${j.error_description ?? j.error ?? r.status})`);
  cached = { token: j.access_token, exp: now + (j.expires_in ?? 3600), email: k.client_email };
  return cached.token;
}

async function call(k: Key, url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${await token(k)}`, ...(init.headers ?? {}) } });
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new DriveError(`Google Drive error ${r.status}: ${j?.error?.message ?? r.statusText}`);
  }
  return r;
}

const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** The id of the Shared drive with this name that the service account is a member of. */
export async function findSharedDrive(k: Key, name: string): Promise<string | null> {
  const r = await call(k, `${API}/drives?${new URLSearchParams({ q: `name = '${q(name)}'`, pageSize: "10" })}`);
  const j = await r.json();
  return j.drives?.[0]?.id ?? null;
}

const driveIds = new Map<string, string>(), folderIds = new Map<string, string>();

async function folderIn(k: Key, driveId: string, parent: string, name: string): Promise<string> {
  const key = `${parent}/${name}`;
  const hit = folderIds.get(key);
  if (hit) return hit;
  const r = await call(k, `${API}/files?${new URLSearchParams({
    q: `name = '${q(name)}' and '${parent}' in parents and mimeType = '${FOLDER}' and trashed = false`,
    corpora: "drive", driveId, includeItemsFromAllDrives: "true", supportsAllDrives: "true", fields: "files(id)", pageSize: "1",
  })}`);
  let id: string | undefined = (await r.json()).files?.[0]?.id;
  if (!id) {
    const c = await call(k, `${API}/files?supportsAllDrives=true&fields=id`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) });
    id = (await c.json()).id as string;
  }
  folderIds.set(key, id);
  return id;
}

/** Upload one file to <Shared drive>/<folders…>/<name>, creating folders as needed. Returns the Drive file id. */
export async function uploadToDrive(k: Key, input: { path: string[]; name: string; mime: string; content: Buffer }): Promise<string> {
  const [driveName, ...folders] = input.path;
  let driveId = driveIds.get(driveName);
  if (!driveId) {
    driveId = (await findSharedDrive(k, driveName)) ?? undefined;
    if (!driveId) throw new DriveError(`The Shared drive "${driveName}" wasn't found. Add ${k.client_email} to it as a Content manager.`);
    driveIds.set(driveName, driveId);
  }
  let parent = driveId;
  for (const f of folders) parent = await folderIn(k, driveId, parent, f);
  // Resumable upload: works for small PDFs and large site videos alike.
  const start = await call(k, `${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id`, {
    method: "POST", headers: { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": input.mime, "x-upload-content-length": String(input.content.length) },
    body: JSON.stringify({ name: input.name, parents: [parent] }),
  });
  const loc = start.headers.get("location");
  if (!loc) throw new DriveError("Google Drive didn't return an upload address");
  const put = await call(k, loc, { method: "PUT", headers: { "content-type": input.mime }, body: new Uint8Array(input.content) });
  return (await put.json()).id as string;
}

/** The file's bytes, read with the service account (the file stays private in the Shared drive). */
export async function downloadFromDrive(k: Key, id: string): Promise<Buffer> {
  const r = await call(k, `${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`);
  return Buffer.from(await r.arrayBuffer());
}

/** Drive's MD5 of the file, to confirm a copy matches before SiteProof deletes its own. */
export async function driveMd5(k: Key, id: string): Promise<string | null> {
  const r = await call(k, `${API}/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=md5Checksum`);
  return ((await r.json()).md5Checksum as string | undefined) ?? null;
}

/** Forget cached ids (after settings change or in tests). */
export function resetDriveCache() { driveIds.clear(); folderIds.clear(); cached = null; }
