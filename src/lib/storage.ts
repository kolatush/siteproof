import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/* Local disk storage for development. Swap for S3 / Cloudflare R2 in production (same two functions). */
const ROOT = process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
const ALLOWED: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "application/pdf": "pdf" };
const MAX = 50 * 1024 * 1024;

export async function saveUpload(file: File): Promise<string> {
  const ext = ALLOWED[file.type];
  if (!ext) throw new Error("Unsupported file type");
  if (file.size > MAX) throw new Error("File too large");
  await mkdir(ROOT, { recursive: true });
  const key = `${Date.now()}-${randomBytes(8).toString("hex")}.${ext}`;
  await writeFile(path.join(ROOT, key), Buffer.from(await file.arrayBuffer()));
  return key;
}

export async function readUpload(key: string) {
  if (!/^[\w-]+\.(jpg|png|webp|mp4|mov|pdf)$/.test(key)) return null;
  try {
    return await readFile(path.join(ROOT, key));
  } catch {
    return null;
  }
}
