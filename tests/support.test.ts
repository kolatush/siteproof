import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as sup from "@/domain/support";
import { makeAdmin, resetDb } from "./helpers";

const notes = async (id: string) => (await db.select().from(schema.notifications).where(eq(schema.notifications.userId, id))).map((n) => n.text);

describe("Support tickets", () => {
  let superA: any, projA: any, finA: any, owner: any, other: any, t1: any;
  beforeAll(async () => {
    await resetDb();
    superA = await makeAdmin("Ngozi Eze", "super");
    projA = await makeAdmin("Tayo Adebayo", "project");
    finA = await makeAdmin("Amaka Okoro", "finance");
    owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901" });
    other = await acc.registerOwner({ name: "Tunde Bakare", email: "tunde@x.test", phone: "+447700900002", password: "Owner#2026", nin: "12345678902", bvn: "22345678902" });
  });

  it("lets an owner raise a ticket in the app, and tells every admin", async () => {
    await expect(sup.raiseTicket(owner, { subject: "Hi", category: "payments", body: "Where is my money?" })).rejects.toThrow("short subject");
    await expect(sup.raiseTicket(owner, { subject: "Funding not confirmed", category: "nope", body: "Where is my money?" })).rejects.toThrow("what it is about");
    await expect(sup.raiseTicket(superA, { subject: "Funding not confirmed", category: "payments", body: "Where is my money?" })).rejects.toThrow("Sign in to contact support");
    t1 = await sup.raiseTicket(owner, { subject: "Funding not confirmed", category: "payments", priority: "high", body: "I paid stage 2 this morning. When is it confirmed?" });
    expect(sup.ticketNo(t1)).toBe("TKT-0001");
    expect([t1.channel, t1.status, t1.requesterKind]).toEqual(["platform", "open", "owner"]);
    for (const a of [superA, projA, finA]) expect((await notes(a.id)).at(-1)).toMatch(/New support ticket TKT-0001 .*Reply within 4 h/);
    expect((await notes(owner.id)).at(-1)).toMatch(/We got your support ticket TKT-0001/);
    expect(await sup.ticketFor(other, t1.id)).toBeNull();
  });

  it("keeps internal notes from the requester, and tracks the first reply", async () => {
    await expect(sup.updateTicket(owner, t1.id, { assigneeId: projA.id })).rejects.toThrow();
    await sup.updateTicket(finA, t1.id, { assigneeId: projA.id });
    expect((await notes(projA.id)).at(-1)).toMatch(/assigned support ticket TKT-0001 to you/);
    await sup.adminReply(projA, t1.id, "Escrow partner statement shows it arrived at 11:02.", { internal: true });
    let [t] = await db.select().from(schema.tickets).where(eq(schema.tickets.id, t1.id));
    expect([t.status, t.firstResponseAt]).toEqual(["progress", null]);
    await sup.adminReply(projA, t1.id, "Your payment arrived. Finance will confirm it within the hour.", { wait: true });
    [t] = await db.select().from(schema.tickets).where(eq(schema.tickets.id, t1.id));
    expect(t.status).toBe("waiting");
    expect(t.firstResponseAt).not.toBeNull();
    expect(sup.late(t).respond).toBe(false);
    const mine = await sup.ticketFor(owner, t1.id), adm = await sup.ticketFor(superA, t1.id);
    expect(mine!.messages.some((m) => m.kind === "internal")).toBe(false);
    expect(adm!.messages.map((m) => m.kind)).toEqual(["public", "system", "internal", "public"]);
    expect((await notes(owner.id)).at(-1)).toMatch(/SiteProof support replied on TKT-0001/);
  });

  it("resolves, lets the requester reopen by replying, and closes stale resolved tickets", async () => {
    await expect(sup.resolveTicket(projA, t1.id, "ok")).rejects.toThrow("resolution");
    await sup.resolveTicket(projA, t1.id, "Funding confirmed and stage 2 has started.");
    expect(await sup.requesterReply(owner, t1.id, "The contractor says he has not been told.")).toBe(true);
    let [t] = await db.select().from(schema.tickets).where(eq(schema.tickets.id, t1.id));
    expect(t.status).toBe("progress");
    expect((await notes(projA.id)).at(-1)).toMatch(/replied on TKT-0001 .* and reopened it/);
    await sup.resolveTicket(projA, t1.id, "We resent the funding alert to the contractor.");
    await db.update(schema.tickets).set({ resolvedAt: new Date(Date.now() - 8 * 86_400_000) }).where(eq(schema.tickets.id, t1.id));
    expect(await sup.closeStale()).toBe(1);
    [t] = await db.select().from(schema.tickets).where(eq(schema.tickets.id, t1.id));
    expect(t.status).toBe("closed");
    await expect(sup.requesterReply(owner, t1.id, "One more thing")).rejects.toThrow("closed");
    await sup.reopenTicket(superA, t1.id);
  });

  it("logs cases from other channels, for SiteProof users or people without an account", async () => {
    await expect(sup.logTicket(projA, { channel: "platform", requesterKind: "external", name: "Chief Bello", contact: "+2348025550199", category: "project", priority: "low", subject: "Abuja plans", body: "Asked whether we cover Abuja." })).rejects.toThrow("channel");
    await expect(sup.logTicket(projA, { channel: "phone", requesterKind: "external", name: "Chief Bello", contact: "", category: "project", priority: "low", subject: "Abuja plans", body: "Asked whether we cover Abuja." })).rejects.toThrow("phone number or email");
    const ext = await sup.logTicket(projA, { channel: "phone", requesterKind: "external", name: "Chief Bello", contact: "+2348025550199", category: "project", priority: "low", subject: "Abuja plans", body: "Asked whether we cover Abuja.", assignToMe: true });
    expect([ext.status, ext.assigneeId, ext.loggedBy, ext.requesterId]).toEqual(["progress", projA.id, projA.id, null]);
    await sup.adminReply(projA, ext.id, "Called back: Lagos and Ogun today, Abuja planned.");
    const m = (await sup.ticketFor(projA, ext.id))!.messages.at(-1)!;
    expect(m.via).toBe("phone call to +2348025550199");
    const wa = await sup.logTicket(finA, { channel: "whatsapp", requesterKind: "owner", requesterId: owner.id, category: "payments", priority: "normal", subject: "Receipt for setup fee", body: "Asked on WhatsApp for a receipt." });
    expect(wa.requesterName).toBe("Adaeze Okafor");
    expect((await notes(owner.id)).at(-1)).toMatch(/logged your whatsapp about "Receipt for setup fee" as ticket TKT-0003/);
    expect((await sup.myTickets(owner)).map((t) => sup.ticketNo(t))).toEqual(["TKT-0003", "TKT-0001"]);
  });

  it("flags a missed first-reply target", async () => {
    const t = await sup.raiseTicket(owner, { subject: "App will not open", category: "technical", priority: "urgent", body: "The app shows a white screen." });
    await db.update(schema.tickets).set({ createdAt: new Date(Date.now() - 2 * 3_600_000) }).where(eq(schema.tickets.id, t.id));
    const [x] = await db.select().from(schema.tickets).where(eq(schema.tickets.id, t.id));
    expect(sup.late(x)).toEqual({ respond: true, resolve: false });
  });
});
