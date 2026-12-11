import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import { F, isSealed, reveal, seal, sealBytes } from "@/lib/crypto";
import { looksLike } from "@/lib/fileType";
import { uploadBytes } from "@/lib/services";
import { encryptExisting } from "@/db/encryptExisting";
import { makeAdmin, resetDb } from "./helpers";

const k1 = Buffer.alloc(32, 1).toString("base64"), k2 = Buffer.alloc(32, 2).toString("base64");

describe("Encryption of private details", () => {
  it("locks and unlocks a value, and the stored form shows nothing of it", () => {
    const env = { DATA_KEY: k1 };
    const s = seal("12345678901", F.nin, env)!;
    expect(s.startsWith("enc:1:")).toBe(true);
    expect(s).not.toContain("12345678901");
    expect(seal("12345678901", F.nin, env)).not.toBe(s); // a fresh random IV every time
    expect(reveal(s, F.nin, env)).toBe("12345678901");
  });

  it("won't open a value in another column, with the wrong key, or after tampering", () => {
    const s = seal("0123456789", F.inspectorBank, { DATA_KEY: k1 })!;
    expect(() => reveal(s, F.nin, { DATA_KEY: k1 })).toThrow();
    expect(() => reveal(s, F.inspectorBank, { DATA_KEY: k2 })).toThrow();
    const bad = s.slice(0, -2) + (s.endsWith("A") ? "BB" : "AA");
    expect(() => reveal(bad, F.inspectorBank, { DATA_KEY: k1 })).toThrow();
  });

  it("reads values saved before encryption, and keeps empty values empty", () => {
    expect(reveal("0123456789", F.inspectorBank, { DATA_KEY: k1 })).toBe("0123456789");
    expect(reveal(null, F.nin)).toBeNull();
    expect(seal(null, F.nin, { DATA_KEY: k1 })).toBeNull();
    expect(seal("", F.nin, { DATA_KEY: k1 })).toBe("");
  });

  it("reads old values after the key is changed, using DATA_KEY_PREVIOUS", () => {
    const old = seal("1014477820", F.payoutAccount, { DATA_KEY: k1 })!;
    const env = { DATA_KEY: k2, DATA_KEY_VERSION: "2", DATA_KEY_PREVIOUS: `1:${k1}` };
    expect(reveal(old, F.payoutAccount, env)).toBe("1014477820");
    expect(seal("1014477820", F.payoutAccount, env)!.startsWith("enc:2:")).toBe(true);
    expect(() => reveal(old, F.payoutAccount, { DATA_KEY: k2, DATA_KEY_VERSION: "2" })).toThrow("No key");
  });

  it("refuses to save private details on the live site without a key, and stores them as is on a test copy", () => {
    expect(() => seal("12345678901", F.nin, { APP_ENV: "production" })).toThrow("DATA_KEY is not set");
    expect(seal("12345678901", F.nin, { APP_ENV: "dev" })).toBe("12345678901");
    expect(() => seal("x", F.nin, { DATA_KEY: "too-short" })).toThrow("32 bytes");
  });

  it("checks that a file's contents match its type", () => {
    expect(looksLike(Buffer.from("%PDF-1.7\n"), "pdf")).toBe(true);
    expect(looksLike(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]), "jpg")).toBe(true);
    expect(looksLike(Buffer.from("\x89PNG\r\n\x1a\n....", "latin1"), "png")).toBe(true);
    expect(looksLike(Buffer.from("<html><script>alert(1)</script>"), "jpg")).toBe(false);
    expect(looksLike(Buffer.from("<html>"), "pdf")).toBe(false);
    expect(looksLike(Buffer.from("\0\0\0\x18ftypmp42", "latin1"), "mp4")).toBe(true);
  });
});

describe("Private details in the database", () => {
  let superA: typeof schema.users.$inferSelect;
  beforeAll(async () => {
    await resetDb();
    superA = await makeAdmin("Sade Super", "super");
  });

  it("stores an inspector's NIN and bank account encrypted, and credential files encrypted", async () => {
    const { code, user } = await acc.inviteInspector(superA, { name: "Ada Nwankwo", email: "ada@x.test", phone: "+2348070000000", inspectorType: "Builder", certName: "OND Building", guarantorName: "Mr N", guarantorPhone: "+2348030000001" });
    const pdf = Buffer.from("%PDF-1.4\nsecret ID scan\n%%EOF\n");
    const save = async (c: { label: string }) => {
      const key = `${Date.now()}-${Math.random().toString(16).slice(2)}.pdf`;
      const sealed = c.label === "Profile photo" ? null : sealBytes(pdf, `${F.file}:${key}`);
      await db.insert(schema.uploads).values({ key, mime: "application/pdf", data: sealed ?? pdf.toString("base64") });
      return key;
    };
    await acc.inspectorAccept({ email: "ada@x.test", code, username: "ada.n", password: "Ada#2026xy", password2: "Ada#2026xy", nin: "42345678901", residentialAddress: "5 Allen Avenue", bankName: "GTBank", bankAccount: "0123456789", agree: true },
      [{ label: acc.CRED_ID, file: { size: 1 } }, { label: acc.CRED_CERT, file: { size: 1 } }], save, { label: "Profile photo", file: { size: 1 } });
    const [p] = await db.select().from(schema.inspectorProfiles).where(eq(schema.inspectorProfiles.userId, user.id));
    expect(isSealed(p.nin) && isSealed(p.bankAccount)).toBe(true);
    expect(JSON.stringify(p)).not.toMatch(/42345678901|0123456789/);
    expect(reveal(p.nin, F.nin)).toBe("42345678901");
    expect(reveal(p.bankAccount, F.inspectorBank)).toBe("0123456789");
    const [cred] = await db.select().from(schema.inspectorCredentials).where(eq(schema.inspectorCredentials.userId, user.id));
    const [row] = await db.select().from(schema.uploads).where(eq(schema.uploads.key, cred.fileKey));
    expect(isSealed(row.data)).toBe(true);
    expect((await uploadBytes(row))!.toString()).toContain("secret ID scan");
  });

  it("encrypts details saved before encryption, once", async () => {
    const [c] = await db.insert(schema.users).values({ kind: "contractor", name: "Old Contractor", email: "old@x.test", status: "active", payoutBank: "GTBank", payoutAccount: "0234567891" }).returning();
    const [i] = await db.insert(schema.users).values({ kind: "inspector", name: "Old Inspector", email: "oldi@x.test", status: "active" }).returning();
    await db.insert(schema.inspectorProfiles).values({ userId: i.id, inspectorType: "Builder", certName: "OND", guarantorName: "G", guarantorPhone: "1", nin: "62345678901", bankAccount: "1111111111" });
    await db.insert(schema.uploads).values({ key: "1-old.pdf", mime: "application/pdf", data: Buffer.from("%PDF-1.4 old scan").toString("base64") });
    await db.insert(schema.inspectorCredentials).values({ userId: i.id, label: acc.CRED_ID, fileKey: "1-old.pdf" });
    const n = await encryptExisting();
    expect(n).toEqual({ users: 1, inspectors: 1, files: 1 });
    expect(await encryptExisting()).toEqual({ users: 0, inspectors: 0, files: 0 });
    const [c2] = await db.select().from(schema.users).where(eq(schema.users.id, c.id));
    expect(reveal(c2.payoutAccount, F.payoutAccount)).toBe("0234567891");
    const [p] = await db.select().from(schema.inspectorProfiles).where(eq(schema.inspectorProfiles.userId, i.id));
    expect(reveal(p.nin, F.nin)).toBe("62345678901");
    const [row] = await db.select().from(schema.uploads).where(eq(schema.uploads.key, "1-old.pdf"));
    expect((await uploadBytes(row))!.toString()).toBe("%PDF-1.4 old scan");
  });
});
