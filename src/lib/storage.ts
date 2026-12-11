import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { uploadBytes } from "@/lib/services";
import { F, revealBytes, sealBytes } from "@/lib/crypto";
import { looksLike } from "@/lib/fileType";

/* STORAGE=db keeps files in Postgres (works on Vercel). STORAGE=disk writes to UPLOAD_DIR. Swap for S3/R2 in production. */
const MODE = process.env.STORAGE ?? (process.env.VERCEL ? "db" : "disk");
const ROOT = process.env.UPLOAD_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), "uploads");
const ALLOWED: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx" };
const MAX = 50 * 1024 * 1024;

/** Store a file. `sensitive` files (inspector ID and certificates) are encrypted with DATA_KEY (src/lib/crypto.ts). */
export async function saveBytes(buf: Buffer, mime: string, opts: { sensitive?: boolean } = {}): Promise<string> {
  const ext = ALLOWED[mime];
  if (!ext) throw new Error("Unsupported file type");
  if (buf.length > MAX) throw new Error("File too large");
  if (!looksLike(buf, ext)) throw new Error("Unsupported file type: the file's contents don't match its type");
  const key = `${Date.now()}-${randomBytes(8).toString("hex")}.${ext}`;
  const sealed = opts.sensitive ? sealBytes(buf, `${F.file}:${key}`) : null;
  if (MODE === "db") await db.insert(schema.uploads).values({ key, mime, data: sealed ?? buf.toString("base64") });
  else { await mkdir(ROOT, { recursive: true }); await writeFile(path.join(ROOT, key), sealed ?? buf); }
  return key;
}

export async function saveUpload(file: File, opts: { sensitive?: boolean } = {}) {
  return saveBytes(Buffer.from(await file.arrayBuffer()), file.type, opts);
}

export async function readUpload(key: string): Promise<Buffer | null> {
  if (!/^[\w-]+\.(jpg|png|webp|mp4|mov|pdf|doc|docx)$/.test(key)) return null;
  const [row] = await db.select().from(schema.uploads).where(eq(schema.uploads.key, key));
  if (row) return uploadBytes(row);
  try {
    const b = await readFile(path.join(ROOT, key));
    return b.subarray(0, 4).toString("latin1") === "enc:" ? revealBytes(b.toString("utf8"), `${F.file}:${key}`) : b;
  } catch {
    return null;
  }
}
