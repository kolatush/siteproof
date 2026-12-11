/* Field encryption for private details: inspector NIN and bank account, contractor payout account, and inspector
   credential files (government ID, certificates). AES-256-GCM with a key that lives only in the environment, so a copy
   of the database or a backup shows scrambled text.

   Settings (Vercel > Settings > Environment Variables):
     DATA_KEY           32 random bytes, base64 (or 64 hex characters). Generate: openssl rand -base64 32
     DATA_KEY_VERSION   optional label for that key, default "1". Change it when you change the key.
     DATA_KEY_PREVIOUS  optional, older keys still needed to read old values: "1:<base64>,2:<base64>"
   Keep a safe copy of every key: values locked with a lost key can't be read again.

   Stored form: enc:<version>:<iv>.<tag>.<ciphertext>, each part base64url. Values without the enc: prefix were saved
   before encryption and are returned as they are (npm run db:encrypt locks them). Each value is bound to its field
   (`context`), so a ciphertext copied into another column won't open. */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { appEnv } from "./env";

const PREFIX = "enc:";
type Env = Record<string, string | undefined>;

function parseKey(raw: string, name: string): Buffer {
  const t = raw.trim();
  const b = /^[0-9a-f]{64}$/i.test(t) ? Buffer.from(t, "hex") : Buffer.from(t, "base64");
  if (b.length !== 32) throw new Error(`${name} must be 32 bytes, base64 or hex (generate one with: openssl rand -base64 32)`);
  return b;
}

export function dataKeys(env: Env = process.env): { current: { version: string; key: Buffer } | null; all: Map<string, Buffer> } {
  const all = new Map<string, Buffer>();
  for (const part of (env.DATA_KEY_PREVIOUS ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const i = part.indexOf(":");
    if (i < 1) throw new Error('DATA_KEY_PREVIOUS must look like "1:<key>,2:<key>"');
    all.set(part.slice(0, i), parseKey(part.slice(i + 1), "DATA_KEY_PREVIOUS"));
  }
  if (!env.DATA_KEY?.trim()) return { current: null, all };
  const version = (env.DATA_KEY_VERSION ?? "1").trim() || "1";
  if (!/^[\w-]{1,16}$/.test(version)) throw new Error("DATA_KEY_VERSION: use letters, numbers or dashes");
  const key = parseKey(env.DATA_KEY, "DATA_KEY");
  all.set(version, key);
  return { current: { version, key }, all };
}

export const isSealed = (v: string | null | undefined): v is string => typeof v === "string" && v.startsWith(PREFIX);
export const encryptionOn = (env: Env = process.env) => !!dataKeys(env).current;

let warned = false;
function currentKey(env: Env) {
  const { current } = dataKeys(env);
  if (current) return current;
  // The live site never stores these details in the clear.
  if (appEnv(env) === "production") throw new Error("DATA_KEY is not set. Add it in Vercel before saving private details.");
  if (!warned) { console.warn("[crypto] DATA_KEY is not set: private details are stored unencrypted on this test copy"); warned = true; }
  return null;
}

function sealBuf(plain: Buffer, context: string, env: Env): string | null {
  const k = currentKey(env);
  if (!k) return null;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k.key, iv);
  c.setAAD(Buffer.from(context));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return `${PREFIX}${k.version}:${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}

function openBuf(sealed: string, context: string, env: Env): Buffer {
  const m = /^enc:([\w-]{1,16}):([\w-]+)\.([\w-]+)\.([\w-]*)$/.exec(sealed);
  if (!m) throw new Error("Encrypted value is damaged");
  const key = dataKeys(env).all.get(m[1]);
  if (!key) throw new Error(`No key for encrypted value version ${m[1]}: add it to DATA_KEY or DATA_KEY_PREVIOUS`);
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(m[2], "base64url"));
  d.setAAD(Buffer.from(context));
  d.setAuthTag(Buffer.from(m[3], "base64url"));
  return Buffer.concat([d.update(Buffer.from(m[4], "base64url")), d.final()]);
}

/** Lock a text value for storage. Null and empty stay as they are. Without DATA_KEY outside production, stored as is. */
export function seal(v: string | null | undefined, context: string, env: Env = process.env): string | null {
  if (v == null || v === "") return v ?? null;
  if (isSealed(v)) return v;
  return sealBuf(Buffer.from(v, "utf8"), context, env) ?? v;
}

/** Read a stored text value: unlocks it, or returns an older unencrypted value as it is. */
export function reveal(v: string | null | undefined, context: string, env: Env = process.env): string | null {
  if (v == null) return null;
  return isSealed(v) ? openBuf(v, context, env).toString("utf8") : v;
}

/** Lock file bytes. Returns the stored text (the uploads table keeps files as text), or null when encryption is off. */
export function sealBytes(b: Buffer, context: string, env: Env = process.env): string | null {
  return sealBuf(b, context, env);
}
export function revealBytes(sealed: string, context: string, env: Env = process.env): Buffer {
  return openBuf(sealed, context, env);
}

/** Field labels: each column's ciphertext only opens in that column. */
export const F = {
  nin: "inspector_profiles.nin",
  inspectorBank: "inspector_profiles.bank_account",
  payoutAccount: "users.payout_account",
  file: "uploads.data",
} as const;
