import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import { signIn } from "@/lib/auth";
import { BY_CODE, COUNTRIES, countryByCode, intlNumber } from "@/lib/countries";
import { whatsappTo } from "@/lib/notices/send";
import * as ph from "@/domain/phone";
import { makeAdmin, resetDb } from "./helpers";

const base = { name: "Kemi Adebayo", email: "kemi@x.test", password: "Owner#2026", nin: "12345678901", bvn: "22345678901" };

describe("Owner sign-up: country, dial code and WhatsApp number", () => {
  beforeAll(async () => {
    await resetDb();
    await makeAdmin("Ngozi Eze", "super");
  });

  it("lists every country once, with a dial code", () => {
    expect(COUNTRIES.length).toBeGreaterThan(220);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
    expect(new Set(COUNTRIES.map((c) => c.name)).size).toBe(COUNTRIES.length);
    expect(BY_CODE[0].code <= BY_CODE[1].code).toBe(true);
    expect(countryByCode("GB")?.dial).toBe("+44");
    expect(countryByCode("NG")?.dial).toBe("+234");
    expect(countryByCode("US")?.dial).toBe("+1");
  });

  it("joins the dial code and the local number", () => {
    expect(intlNumber("+44", "07700 900123")).toBe("+447700900123");
    expect(intlNumber("+234", "0803 123 4567")).toBe("+2348031234567");
    expect(intlNumber("+1", "(415) 555-0100")).toBe("+14155550100");
    expect(intlNumber("+39", "06 1234 5678")).toBe("+390612345678");
    expect(intlNumber("+44", "abc")).toBe("");
    expect(intlNumber("+44", "12")).toBe("");
    expect(whatsappTo("0803 123 4567")).toBe("+2348031234567");
    expect(whatsappTo("kemi@x.test")).toBeNull();
  });

  it("refuses a sign-up without a country or an international WhatsApp number", async () => {
    await expect(acc.registerOwner({ ...base, phone: "+447700900123", country: "" })).rejects.toThrow("Choose the country you live in");
    await expect(acc.registerOwner({ ...base, phone: "+447700900123", country: "Atlantis" })).rejects.toThrow("Choose the country you live in");
    await expect(acc.registerOwner({ ...base, phone: "07700900123", country: "United Kingdom" })).rejects.toThrow("country code");
  });

  it("sends the welcome to WhatsApp as well as email, and so every later notification", async () => {
    const o = await acc.registerOwner({ ...base, phone: "+44 7700 900123", country: "United Kingdom" });
    expect(o.phone).toBe("+447700900123");
    expect(o.country).toBe("United Kingdom");
    const wa = await db.select().from(schema.outbox).where(and(eq(schema.outbox.channel, "WhatsApp"), eq(schema.outbox.to, "+447700900123")));
    const mail = await db.select().from(schema.outbox).where(and(eq(schema.outbox.channel, "Email"), eq(schema.outbox.to, "kemi@x.test")));
    expect(wa.length).toBe(1);
    expect(mail.length).toBe(1);
    const [n] = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, o.id));
    expect(n.channels).toEqual(["WhatsApp", "Email"]);

    // Account emails such as the sign-in code go to WhatsApp too.
    await acc.approveOwner(await makeAdmin("Bola Ade", "super"), o.id);
    await signIn("owner", "kemi@x.test", "Owner#2026");
    const after = await db.select().from(schema.outbox).where(and(eq(schema.outbox.channel, "WhatsApp"), eq(schema.outbox.to, "+447700900123")));
    expect(after.length).toBe(3); // welcome, approved, sign-in code
    expect(after.some((m) => /\d{6}/.test(m.body))).toBe(true);
  });

  it("confirms a WhatsApp number with a code sent to it", async () => {
    const token = await ph.sendPhoneCode("+234 803 123 4567");
    const [m] = await db.select().from(schema.outbox).where(and(eq(schema.outbox.channel, "WhatsApp"), eq(schema.outbox.to, "+2348031234567")));
    const code = m.body.match(/\b\d{6}\b/)![0];
    await expect(ph.sendPhoneCode("+2348031234567")).rejects.toThrow("just sent a code");
    expect(await ph.phoneConfirmed(token, "+2348031234567")).toBe(false);
    await expect(ph.verifyPhoneCode(token, code === "000000" ? "111111" : "000000")).rejects.toThrow("isn't right");
    expect(await ph.verifyPhoneCode(token, code)).toBe("+2348031234567");
    expect(await ph.phoneConfirmed(token, "+2348031234567")).toBe(true);
    expect(await ph.phoneConfirmed(token, "+2348031234568")).toBe(false); // another number
    await ph.usePhoneCheck(token);
    expect(await ph.phoneConfirmed(token, "+2348031234567")).toBe(false);
    await expect(ph.sendPhoneCode("08031234567")).rejects.toThrow("country code");
  });

  it("stops after five wrong codes", async () => {
    const token = await ph.sendPhoneCode("+447700900999");
    for (let i = 0; i < 5; i++) await ph.verifyPhoneCode(token, "999999").catch(() => undefined);
    await expect(ph.verifyPhoneCode(token, "999999")).rejects.toThrow("Too many wrong codes");
  });
});
