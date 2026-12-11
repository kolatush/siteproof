/* Encrypt private details saved before encryption was added (src/lib/crypto.ts). Safe to run again: values already
   encrypted are skipped. Runs on every Vercel build after the migrations and demo data (package.json vercel-build). */
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "./index";
import { appEnv } from "../lib/env";
import { F, encryptionOn, isSealed, seal, sealBytes } from "../lib/crypto";

export async function encryptExisting() {
  const n = { users: 0, inspectors: 0, files: 0 };
  const users = await db.select({ id: schema.users.id, a: schema.users.payoutAccount }).from(schema.users);
  for (const u of users) {
    if (!u.a || isSealed(u.a)) continue;
    await db.update(schema.users).set({ payoutAccount: seal(u.a, F.payoutAccount) }).where(eq(schema.users.id, u.id));
    n.users++;
  }
  const profs = await db.select({ id: schema.inspectorProfiles.userId, nin: schema.inspectorProfiles.nin, bank: schema.inspectorProfiles.bankAccount }).from(schema.inspectorProfiles);
  for (const p of profs) {
    if ((!p.nin || isSealed(p.nin)) && (!p.bank || isSealed(p.bank))) continue;
    await db.update(schema.inspectorProfiles).set({ nin: seal(p.nin, F.nin), bankAccount: seal(p.bank, F.inspectorBank) }).where(eq(schema.inspectorProfiles.userId, p.id));
    n.inspectors++;
  }
  const keys = (await db.select({ k: schema.inspectorCredentials.fileKey }).from(schema.inspectorCredentials)).map((r) => r.k);
  if (keys.length) {
    const files = await db.select({ key: schema.uploads.key, data: schema.uploads.data }).from(schema.uploads).where(inArray(schema.uploads.key, keys));
    for (const f of files) {
      if (f.data == null || isSealed(f.data)) continue;
      const sealed = sealBytes(Buffer.from(f.data, "base64"), `${F.file}:${f.key}`);
      if (!sealed) continue;
      await db.update(schema.uploads).set({ data: sealed }).where(eq(schema.uploads.key, f.key));
      n.files++;
    }
  }
  return n;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { pool } = await import("./index");
  if (!encryptionOn()) {
    await pool.end();
    if (appEnv() === "production") { console.error("DATA_KEY is not set. Add it in Vercel (Production) before deploying: private details must be encrypted on the live site."); process.exit(1); }
    console.log("DATA_KEY is not set: private details stay unencrypted on this test copy");
  } else {
    const n = await encryptExisting();
    await pool.end();
    console.log(`Encrypted ${n.users} payout accounts, ${n.inspectors} inspector profiles, ${n.files} credential files`);
  }
}
