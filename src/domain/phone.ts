/* Owner sign-up: confirm the WhatsApp number with a 6-digit code sent to it by WhatsApp.
   A number that isn't on WhatsApp never gets the code, so the owner can't go on until they give one that is. */
import { randomBytes, randomInt } from "node:crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { sha } from "@/lib/auth";
import { WA_CHECK_VALID_MINUTES, WA_CODE_MINUTES, WA_CODE_RESEND_SECONDS, WA_CODE_TRIES } from "@/lib/config";
import { isIntlNumber } from "@/lib/countries";
import { fail } from "@/lib/errors";
import { limitBy } from "@/lib/limits";
import { N } from "@/lib/notices/catalog";
import { sendNotice } from "@/lib/notices/send";

const clean = (phone: string) => phone.replace(/[\s\-().]/g, "");

/** Send a code to the WhatsApp number. Returns the check token the sign-up form keeps. */
export async function sendPhoneCode(phone: string) {
  const p = clean(phone);
  if (!isIntlNumber(p)) fail("Enter your WhatsApp number with its country code first.");
  const [last] = await db.select().from(schema.phoneChecks).where(eq(schema.phoneChecks.phone, p)).orderBy(desc(schema.phoneChecks.createdAt)).limit(1);
  if (last && Date.now() - last.createdAt.getTime() < WA_CODE_RESEND_SECONDS * 1000) fail(`We just sent a code to this number. You can ask for another in ${WA_CODE_RESEND_SECONDS} seconds.`);
  await limitBy("phoneCodePerNumber", p, "We've sent several codes to this number today. Try again tomorrow, or contact SiteProof.");
  const token = randomBytes(24).toString("base64url"), code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(schema.phoneChecks).values({ id: sha(token), phone: p, codeHash: sha(code), expiresAt: new Date(Date.now() + WA_CODE_MINUTES * 60_000) });
  await sendNotice("WhatsApp", p, N.whatsappCode({ code, minutes: WA_CODE_MINUTES }));
  return token;
}

/** Check the code the owner typed. */
export async function verifyPhoneCode(token: string, code: string) {
  const [r] = token ? await db.select().from(schema.phoneChecks).where(eq(schema.phoneChecks.id, sha(token))) : [];
  if (!r || r.expiresAt < new Date()) fail("This code has expired. Send a new one.");
  if (r!.verifiedAt) return r!.phone;
  if (r!.tries >= WA_CODE_TRIES) fail("Too many wrong codes. Send a new one.");
  if (sha(code.trim()) !== r!.codeHash) {
    await db.update(schema.phoneChecks).set({ tries: r!.tries + 1 }).where(eq(schema.phoneChecks.id, r!.id));
    fail(r!.tries + 1 >= WA_CODE_TRIES ? "Too many wrong codes. Send a new one." : "That code isn't right. Check the WhatsApp message and try again.");
  }
  await db.update(schema.phoneChecks).set({ verifiedAt: new Date() }).where(eq(schema.phoneChecks.id, r!.id));
  return r!.phone;
}

/** True when the token is a confirmed check for this number, recent enough to create the account with. */
export async function phoneConfirmed(token: string, phone: string) {
  if (!token) return false;
  const [r] = await db.select().from(schema.phoneChecks).where(and(eq(schema.phoneChecks.id, sha(token)), eq(schema.phoneChecks.phone, clean(phone)),
    gt(schema.phoneChecks.verifiedAt, new Date(Date.now() - WA_CHECK_VALID_MINUTES * 60_000))));
  return !!r;
}

/** Remove the check once the account exists, so it can't be used again. */
export const usePhoneCheck = (token: string) => db.delete(schema.phoneChecks).where(eq(schema.phoneChecks.id, sha(token)));
