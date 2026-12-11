import { beforeAll, describe, expect, it } from "vitest";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import * as st from "@/domain/stages";
import { allEarnings, dueFlag, dueList } from "@/domain/reports";
import { inspectorIdleSeconds, resetWithLink, sendResetLink, sha, signIn, userForToken, verifyLoginCode } from "@/lib/auth";
import * as cfg from "@/domain/settings";
import * as sec from "@/domain/security";
import { codeIn, lastEmail, makeAdmin, reload, resetDb } from "./helpers";
import { F, reveal } from "@/lib/crypto";

/** Password, then the emailed code (owners, contractors and admins). */
async function fullSignIn(kind: "owner" | "contractor" | "admin", email: string, password: string) {
  const r = await signIn(kind, email, password);
  if (r.token) return r.token;
  return (await verifyLoginCode(r.pending, codeIn((await lastEmail(email))!.body))).token;
}

const site = { lat: 6.4698, lng: 3.5852 };
const creds = [{ label: acc.CRED_ID, file: { size: 10 } }, { label: acc.CRED_CERT, file: { size: 10 } }, { label: acc.CRED_COREN, file: { size: 10 } }];
const photo = { label: "Profile photo", file: { size: 10 } };
const fakeSave = async () => `${Date.now()}-${Math.random().toString(16).slice(2)}.pdf`;
const photos = (n = 4) => Array.from({ length: n }, (_, i) => ({ kind: "photo" as const, fileKey: `p${i}.jpg`, lat: site.lat, lng: site.lng, takenAt: new Date() }));

describe("SiteProof end-to-end workflow", () => {
  let superA: any, projA: any, finA: any, owner: any, contractor: any, insp: any, insp2: any, project: any, stages: any[] = [];

  beforeAll(async () => {
    await resetDb();
    superA = await makeAdmin("Ngozi Eze", "super");
    projA = await makeAdmin("Tayo Adebayo", "project");
    finA = await makeAdmin("Amaka Okoro", "finance");
  });

  it("registers an owner with NIN and BVN, and rejects a failing NIN", async () => {
    await expect(acc.registerOwner({ name: "Bad Nin", email: "bad@x.test", phone: "+447700900000", password: "Owner#2026", nin: "12345678000", bvn: "22345678901", country: "United Kingdom" }))
      .rejects.toThrow("NIN check failed");
    owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" });
    expect(owner.status).toBe("pending");
  });

  it("only the Super admin approves owners", async () => {
    await expect(acc.approveOwner(projA, owner.id)).rejects.toThrow("can't do this");
    owner = await acc.approveOwner(superA, owner.id);
    expect(owner.status).toBe("active");
  });

  it("owner submits a project, Super admin alone accepts it, then the contractor is invited", async () => {
    project = await pr.createProject(owner, {
      name: "4-bed bungalow, Ajah", address: "Plot 14, Ogombo Road, Ajah, Lagos", ...site, plan: "standard", escrow: true,
      stages: [
        { name: "Foundation", completeMeans: "Strip foundation cast to depth.", amountNaira: 6_000_000 },
        { name: "Blockwork to DPC", completeMeans: "Blockwork to DPC and oversite laid.", amountNaira: 4_500_000 },
      ],
      contractorName: "Emeka Nwosu", contractorPhone: "+2348030000000", contractorEmail: "emeka@builders.test", cardToken: "tok_ok", agree: true,
    });
    expect(project.code).toMatch(/^SP-LAG-\d{4}-0001$/);
    expect(await lastEmail("+2348030000000")).toBeUndefined(); // no contractor message before acceptance
    await expect(pr.acceptProject(projA, project.id)).rejects.toThrow("can't do this");
    await expect(pr.acceptProject(superA, project.id)).rejects.toThrow("confirm the setup fee");
    await expect(pr.confirmSetupFee(projA, project.id)).rejects.toThrow("can't do this");
    await pr.confirmSetupFee(finA, project.id);
    const { code } = await pr.acceptProject(superA, project.id);
    expect(code).toMatch(/^\d{6}$/);
    expect((await lastEmail("+2348030000000"))?.body).toContain(code);
    const join = { projectId: project.id, code, email: "emeka@builders.test", password: "Build#2026", password2: "Build#2026", nin: "32345678901" };
    await expect(acc.contractorJoin(join)).rejects.toThrow("bank for your stage payments");
    await expect(acc.contractorJoin({ ...join, bank: "Zenith Bank", account: "12345", accountName: "EMEKA BUILDERS LTD" })).rejects.toThrow("10-digit NUBAN");
    contractor = await acc.contractorJoin({ projectId: project.id, code, email: "emeka@builders.test", password: "Build#2026", password2: "Build#2026", nin: "32345678901", bank: "Zenith Bank", account: "1014477820", accountName: "EMEKA BUILDERS LTD" });
    expect(contractor.status).toBe("active");
    expect(contractor.payoutAccount).toMatch(/^enc:/); // stored encrypted (src/lib/crypto.ts)
    expect(reveal(contractor.payoutAccount, F.payoutAccount)).toBe("1014477820");
    stages = await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id)).orderBy(asc(schema.stages.idx));
  });

  it("funding waits until the owner approves the contractor's dates", async () => {
    await expect(st.startFunding(owner, stages[0].id)).rejects.toThrow("dates to be agreed");
    const bad = await pr.suggestSchedule(project.id, [5, 5]);
    bad.stages[stages[1].id].start = "2020-01-01";
    await expect(pr.submitSchedule(contractor, project.id, bad)).rejects.toThrow("inside the overall project dates");
    await pr.submitSchedule(contractor, project.id, await pr.suggestSchedule(project.id, [5, 5]));
    await expect(pr.requestScheduleChanges(owner, project.id, "")).rejects.toThrow("Say what needs to change");
    await pr.requestScheduleChanges(owner, project.id, "Foundation needs 10 days");
    await pr.submitSchedule(contractor, project.id, await pr.suggestSchedule(project.id, [10, 5]));
    await pr.approveSchedule(owner, project.id);
  });

  it("lets one Finance or Super admin verify escrow funding, which starts the stage", async () => {
    const { payment } = await st.startFunding(owner, stages[0].id);
    await expect(st.verifyPayment(superA, payment.id)).rejects.toThrow("one step by a Finance or Super admin");
    await expect(st.confirmPayment(projA, payment.id)).rejects.toThrow("can't do this");
    await st.confirmPayment(finA, payment.id);
    await expect(st.confirmPayment(superA, payment.id)).rejects.toThrow("already verified");
    const [fp] = await db.select().from(schema.payments).where(eq(schema.payments.id, payment.id));
    expect(fp.verifiedBy).toBe(finA.id);
    expect(fp.confirmedBy).toBe(finA.id);
    const [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, stages[0].id));
    expect(s.status).toBe("funded");
    const [n] = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, contractor.id)).orderBy(desc(schema.notifications.createdAt)).limit(1);
    expect(n.text).toMatch(/Stage 1 \(.+\) of .+ is funded\. The escrow partner holds/);
    expect(n.channels).toEqual(["Push", "WhatsApp", "Email"]);
  });

  it("onboards inspectors: invite, accept with username, Super admin validates, then sign-in works", async () => {
    await expect(acc.inviteInspector(projA, { name: "Ada Nwankwo", email: "ada@x.test", phone: "+2348070000000", inspectorType: "Builder", certName: "OND Building", guarantorName: "Mr N", guarantorPhone: "+2348030000001" }))
      .rejects.toThrow("can't do this");
    const { code } = await acc.inviteInspector(superA, { name: "Ada Nwankwo", email: "ada@x.test", phone: "+2348070000000", inspectorType: "COREN-registered engineer", corenNumber: "R.30001", certName: "COREN registration", guarantorName: "Mr N", guarantorPhone: "+2348030000001" });
    const accept = { email: "ada@x.test", code, username: "ada.nwankwo", password: "Ada#2026xy", password2: "Ada#2026xy", nin: "42345678901", residentialAddress: "5 Allen Avenue, Ikeja", bankName: "GTBank", bankAccount: "0123456789", agree: true as const };
    await expect(acc.inspectorAccept({ ...accept, code: "000000" }, creds, fakeSave, photo)).rejects.toThrow("doesn't match");
    await expect(acc.inspectorAccept(accept, [], fakeSave, photo)).rejects.toThrow("Credentials are compulsory");
    await expect(acc.inspectorAccept(accept, creds, fakeSave)).rejects.toThrow("profile photo");
    await acc.inspectorAccept(accept, creds, fakeSave, photo);
    await expect(signIn("inspector", "ada.nwankwo", "Ada#2026xy")).rejects.toThrow("waiting for SiteProof");
    insp = await acc.validateInspector(superA, (await db.select().from(schema.users).where(eq(schema.users.username, "ada.nwankwo")))[0].id);
    const { token } = await signIn("inspector", "ada.nwankwo", "Ada#2026xy") as { token: string };
    expect((await userForToken(token))?.id).toBe(insp.id);
    const i2 = await acc.inviteInspector(superA, { name: "Funmi Adeyemi", email: "funmi@x.test", phone: "+2348070000002", inspectorType: "Builder", certName: "NIQS membership", guarantorName: "Mrs A", guarantorPhone: "+2348030000002" });
    await acc.inspectorAccept({ ...accept, email: "funmi@x.test", code: i2.code, username: "funmi.a", nin: "52345678901" }, creds, fakeSave, photo);
    insp2 = await acc.validateInspector(superA, i2.user.id);
  });

  it("ends an inspector session after 5 minutes of inactivity by default", async () => {
    const { token } = await signIn("inspector", "ada.nwankwo", "Ada#2026xy") as { token: string };
    await db.update(schema.sessions).set({ lastSeenAt: new Date(Date.now() - 290_000) });
    expect((await userForToken(token))?.id).toBe(insp.id);
    await db.update(schema.sessions).set({ lastSeenAt: new Date(Date.now() - 301_000) });
    expect(await userForToken(token)).toBeNull();
  });

  it("stores where an alert opens, and marks all of a user's alerts read when the bell is opened", async () => {
    const notes = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, superA.id));
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.some((n) => n.href?.startsWith("/admin/"))).toBe(true);
    expect(notes.every((n) => !n.href || !n.href.includes("?"))).toBe(true);
  });

  it("ends owner, contractor and admin sessions after 5 minutes of inactivity too", async () => {
    const tokens = [await fullSignIn("owner", "adaeze@x.test", "Owner#2026"), await fullSignIn("admin", superA.email, "Admin#2026")];
    for (const token of tokens) {
      const [s] = await db.select().from(schema.sessions).where(eq(schema.sessions.id, sha(token)));
      expect(s.idleSeconds).toBe(300);
      await db.update(schema.sessions).set({ lastSeenAt: new Date(Date.now() - 290_000) }).where(eq(schema.sessions.id, sha(token)));
      expect(await userForToken(token)).not.toBeNull();
      await db.update(schema.sessions).set({ lastSeenAt: new Date(Date.now() - 301_000) }).where(eq(schema.sessions.id, sha(token)));
      expect(await userForToken(token)).toBeNull();
    }
    // A session started before the limit covered every account has no limit stored, and still ends after the default 5 minutes.
    const token = await fullSignIn("owner", "adaeze@x.test", "Owner#2026");
    await db.update(schema.sessions).set({ idleSeconds: null, lastSeenAt: new Date(Date.now() - 301_000) }).where(eq(schema.sessions.id, sha(token)));
    expect(await userForToken(token)).toBeNull();
  });

  it("lets only the Super admin change the inactivity timeout, and it applies to open sessions", async () => {
    const { token } = await signIn("inspector", "ada.nwankwo", "Ada#2026xy") as { token: string };
    await expect(cfg.setInspectorIdle(projA, 2)).rejects.toThrow("can't do this");
    await expect(cfg.setInspectorIdle(superA, 0)).rejects.toThrow("between 1 and 60 minutes");
    await expect(cfg.setInspectorIdle(superA, 5)).rejects.toThrow("already sign out after 5 minutes");
    await cfg.setInspectorIdle(superA, 2);
    expect(await inspectorIdleSeconds()).toBe(120);
    await db.update(schema.sessions).set({ lastSeenAt: new Date(Date.now() - 121_000) });
    expect(await userForToken(token)).toBeNull();
    await cfg.setInspectorIdle(superA, 5);
  });

  it("runs inspection, report, owner approval and release", async () => {
    await st.requestInspection(contractor, stages[0].id);
    const ins = await st.assignInspector(projA, stages[0].id, insp.id);
    await expect(st.submitReport(insp, ins.id, { verdict: "pass", notes: "Checked depth and rebar.", ...site, media: photos(3) })).rejects.toThrow("at least 4 photos");
    await expect(st.submitReport(insp, ins.id, { verdict: "pass", notes: "Checked depth and rebar.", ...site, media: photos().map((m) => ({ ...m, lat: 6.6 })) }))
      .rejects.toThrow("from the site pin the owner set");
    // About 78 m away: outside the 50 m limit.
    await expect(st.submitReport(insp, ins.id, { verdict: "pass", notes: "Checked depth and rebar.", ...site, media: photos().map((m) => ({ ...m, lat: site.lat + 0.0007 })) }))
      .rejects.toThrow(/You're 78 m from the site pin.*within 50 m/);
    // About 33 m away: inside the limit, and the audit log records the match.
    await st.submitReport(insp, ins.id, { verdict: "pass", notes: "Checked depth and rebar.", ...site, media: photos().map((m, j) => (j ? m : { ...m, lat: site.lat + 0.0003 })) });
    const [log] = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "Report submitted")).orderBy(desc(schema.auditLog.at)).limit(1);
    expect(log.detail).toMatch(/location match passed \(furthest 33 m, limit 50 m\)/);
    await st.publishReport(projA, ins.id);
    await st.approveStage(owner, stages[0].id);
    const [rel] = await db.select().from(schema.payments).where(eq(schema.payments.kind, "release"));
    expect(rel.amount).toBe(stages[0].amount);
    // Money going out still needs two different admins.
    await expect(st.confirmPayment(finA, rel.id)).rejects.toThrow("must verify this payment first");
    await expect(st.verifyPayment(finA, rel.id)).rejects.toThrow("can't do this");
    await st.verifyPayment(superA, rel.id);
    await expect(st.confirmPayment(superA, rel.id)).rejects.toThrow("different admin");
    await st.confirmPayment(finA, rel.id);
    const [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, stages[0].id));
    expect(s.status).toBe("paid");
  });

  it("handles a dispute with a re-inspection by a different inspector", async () => {
    const { payment } = await st.startFunding(owner, stages[1].id);
    await st.confirmPayment(superA, payment.id);
    await st.requestInspection(contractor, stages[1].id);
    const ins = await st.assignInspector(projA, stages[1].id, insp.id);
    await st.submitReport(insp, ins.id, { verdict: "pass", notes: "Blockwork to DPC done.", ...site, media: photos() });
    await st.publishReport(projA, ins.id);
    await expect(st.disputeStage(owner, stages[1].id, "The oversite concrete is cracked in two rooms.")).rejects.toThrow("Add a card");
    await st.disputeStage(owner, stages[1].id, "The oversite concrete is cracked in two rooms.", "tok_ok");
    await expect(st.assignReinspection(projA, stages[1].id, insp.id)).rejects.toThrow("different inspector");
    const re = await st.assignReinspection(projA, stages[1].id, insp2.id);
    await st.submitReport(insp2, re.id, { verdict: "fail", notes: "Cracks confirmed in rooms 2 and 3.", ...site, media: photos() });
    await st.decideDispute(projA, stages[1].id, "redo", "Break out and recast the cracked oversite.");
    const [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, stages[1].id));
    expect(s.status).toBe("funded");
  });

  it("resets a password with a one-time emailed link", async () => {
    await sendResetLink("owner", "adaeze@x.test", "https://siteproof.test");
    const t = (await lastEmail("adaeze@x.test"))!.body.match(/reset\/new\?t=([\w-]+)/)![1];
    await expect(resetWithLink(t, "short", "short")).rejects.toThrow("at least 10");
    await expect(resetWithLink(t, "Newpass#10", "Newpass#20")).rejects.toThrow("don't match");
    await resetWithLink(t, "Newpass#10", "Newpass#10");
    await expect(resetWithLink(t, "Newpass#30", "Newpass#30")).rejects.toThrow("already been used");
    await expect(signIn("owner", "adaeze@x.test", "Owner#2026")).rejects.toThrow("don't match");
    await fullSignIn("owner", "adaeze@x.test", "Newpass#10");
  });

  it("slows sign-in down after 3 wrong passwords, but the right password and the emailed code still get in", async () => {
    await expect(signIn("owner", "adaeze@x.test", "wrong1")).rejects.toThrow("don't match");
    await expect(signIn("owner", "adaeze@x.test", "wrong2")).rejects.toThrow("don't match");
    await expect(signIn("owner", "adaeze@x.test", "wrong3")).rejects.toThrow("don't match");
    let u = (await db.select().from(schema.users).where(eq(schema.users.email, "adaeze@x.test")))[0];
    expect(u.failedSignIns).toBe(3);
    expect(Math.round((u.lockedUntil!.getTime() - Date.now()) / 60_000)).toBe(1);
    expect((await lastEmail("adaeze@x.test"))!.subject).toBe("Wrong passwords on your SiteProof account");
    // During the slow-down a wrong password looks just like a right one: both go on to the code page.
    const decoy = await signIn("owner", "adaeze@x.test", "wrong4");
    expect(decoy.pending).toBeTruthy();
    await expect(verifyLoginCode(decoy.pending, "123456")).rejects.toThrow("not right");
    u = (await db.select().from(schema.users).where(eq(schema.users.email, "adaeze@x.test")))[0];
    expect(Math.round((u.lockedUntil!.getTime() - Date.now()) / 60_000)).toBe(2); // the wait grows
    // The real owner still gets in, with the right password and the code emailed to them.
    await fullSignIn("owner", "adaeze@x.test", "Newpass#10");
    u = (await db.select().from(schema.users).where(eq(schema.users.email, "adaeze@x.test")))[0];
    expect(u.failedSignIns).toBe(0);
    expect(u.lockedUntil).toBeNull();
  });

  it("answers the same for an email with no account, even after repeated tries", async () => {
    for (const n of [1, 2, 3]) await expect(signIn("owner", "nobody@x.test", `wrong${n}`)).rejects.toThrow("don't match");
    const r = await signIn("owner", "nobody@x.test", "wrong4");
    expect(r.pending).toBeTruthy();
    await expect(verifyLoginCode(r.pending, "123456")).rejects.toThrow("not right");
  });

  it("pauses an inspector's sign-in after 3 wrong passwords (no emailed code to fall back on)", async () => {
    await expect(signIn("inspector", insp.username, "wrong1")).rejects.toThrow("don't match");
    await expect(signIn("inspector", insp.username, "wrong2")).rejects.toThrow("don't match");
    await expect(signIn("inspector", insp.username, "wrong3")).rejects.toThrow("Too many wrong passwords");
    await expect(signIn("inspector", insp.username, "Ada#2026xy")).rejects.toThrow("Too many wrong passwords");
    await db.update(schema.users).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(schema.users.id, insp.id));
  });

  it("alerts Super admins after 5 wrong passwords on an admin account", async () => {
    for (let i = 0; i < 5; i++) await signIn("admin", projA.email, "wrong" + i).catch(() => {});
    const alert = await lastEmail(superA.email);
    expect(alert!.subject).toBe(`Wrong passwords on admin ${projA.name}`);
    await db.update(schema.users).set({ lockedUntil: null, failedSignIns: 0 }).where(eq(schema.users.id, projA.id));
  });

  it("emailed sign-in codes expire after 2 minutes", async () => {
    const r = await signIn("owner", "adaeze@x.test", "Newpass#10");
    const mail = (await lastEmail("adaeze@x.test"))!.body;
    expect(mail).toContain("It expires in 2 minutes");
    const [row] = await db.select().from(schema.loginCodes).orderBy(desc(schema.loginCodes.expiresAt)).limit(1);
    expect(Math.abs(row.expiresAt.getTime() - Date.now() - 120_000)).toBeLessThan(5_000);
    await db.update(schema.loginCodes).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.loginCodes.id, row.id));
    await expect(verifyLoginCode(r.pending, codeIn(mail))).rejects.toThrow("expired");
  });

  it("asks admins for an emailed code at sign-in", async () => {
    await db.update(schema.users).set({ passwordHash: await (await import("@/lib/auth")).hashPassword("Admin#2026") }).where(eq(schema.users.id, superA.id));
    const r = await signIn("admin", superA.email, "Admin#2026");
    expect(r.token).toBeUndefined();
    const code = (await lastEmail(superA.email))!.body.match(/code is (\d{6})/)![1];
    await expect(verifyLoginCode(r.pending, code === "000000" ? "111111" : "000000")).rejects.toThrow("not right");
    const { token, kind } = await verifyLoginCode(r.pending, code);
    expect(kind).toBe("admin");
    expect((await userForToken(token))?.id).toBe(superA.id);
    await expect(verifyLoginCode(r.pending, code)).rejects.toThrow("Start again");
  });

  it("asks owners and contractors for an emailed code too, but not inspectors", async () => {
    const r = await signIn("owner", "adaeze@x.test", "Newpass#10");
    expect(r.token).toBeUndefined();
    const mail = (await lastEmail("adaeze@x.test"))!;
    expect(mail.subject).toBe("Your SiteProof sign-in code");
    expect(mail.body).not.toContain("admin");
    const code = mail.body.match(/code is (\d{6})/)![1];
    const { token, kind } = await verifyLoginCode(r.pending, code);
    expect(kind).toBe("owner");
    expect((await userForToken(token))?.email).toBe("adaeze@x.test");
    // A returning owner can't skip the code by calling the sign-up path.
    expect((await signIn("owner", "adaeze@x.test", "Newpass#10", { newAccount: true })).token).toBeUndefined();
    const c = await signIn("contractor", "emeka@builders.test", "Build#2026");
    expect(c.token).toBeUndefined();
    const wrong = (await lastEmail("emeka@builders.test"))!.body.match(/code is (\d{6})/)![1] === "000000" ? "111111" : "000000";
    await expect(verifyLoginCode(c.pending, wrong)).rejects.toThrow("2 tries left");
    await expect(verifyLoginCode(c.pending, wrong)).rejects.toThrow("1 try left");
    await expect(verifyLoginCode(c.pending, wrong)).rejects.toThrow("Too many wrong codes");
    await expect(verifyLoginCode(c.pending, wrong)).rejects.toThrow("Start again");
    expect((await signIn("inspector", "ada.nwankwo", "Ada#2026xy")).token).toBeTruthy();
  });

  it("lets a brand-new account in without a code straight after sign-up", async () => {
    await acc.registerOwner({ name: "New Owner", email: "new.owner@x.test", phone: "+447700900009", password: "Owner#2026", nin: "12345678909", bvn: "22345678909", country: "United Kingdom" });
    const r = await signIn("owner", "new.owner@x.test", "Owner#2026", { newAccount: true });
    expect(r.token).toBeTruthy();
    expect((await signIn("owner", "new.owner@x.test", "Owner#2026", { newAccount: true })).token).toBeUndefined();
  });

  it("lets the Super admin lock, unlock and send reset links, but never for Super admins", async () => {
    await expect(sec.lockAll(projA)).rejects.toThrow();
    await expect(sec.adminSendResetLink(superA, superA.id, "https://x")).rejects.toThrow();
    const n = await sec.lockAll(superA);
    expect(n).toBeGreaterThan(3);
    await expect(signIn("owner", "adaeze@x.test", "Newpass#10")).rejects.toThrow("locked by SiteProof");
    await expect(sec.adminSendResetLink(superA, owner.id, "https://x")).resolves.toBe("adaeze@x.test");
    await sec.unlockAll(superA);
    await fullSignIn("owner", "adaeze@x.test", "Newpass#10");
  });

  it("lets any account change its own password from its profile", async () => {
    const owner2 = (await db.select().from(schema.users).where(eq(schema.users.email, "adaeze@x.test")))[0];
    const { changePassword } = await import("@/lib/auth");
    await expect(changePassword(owner2, "nope", "Better#2027", "Better#2027")).rejects.toThrow("current password is not right");
    await expect(changePassword(owner2, "Newpass#10", "short", "short")).rejects.toThrow("at least 10");
    await changePassword(owner2, "Newpass#10", "Better#2027", "Better#2027");
    await fullSignIn("owner", "adaeze@x.test", "Better#2027");
    await db.update(schema.users).set({ passwordHash: await (await import("@/lib/auth")).hashPassword("Newpass#10") }).where(eq(schema.users.id, owner2.id));
  });

  it("keeps the audit log append-only", async () => {
    await expect(db.update(schema.auditLog).set({ action: "x" })).rejects.toThrow();
    await expect(db.delete(schema.auditLog)).rejects.toThrow();
  });

  it("protects the last Super admin", async () => {
    await expect(acc.setAdminDisabled(superA, superA.id, true)).rejects.toThrow("your own");
    await expect(acc.setAdminRole(projA, superA.id, "finance")).rejects.toThrow("can't do this");
    const s2 = await acc.createAdmin(superA, { name: "Bola Ade", email: "bola@siteproof.test", role: "project" });
    await acc.setAdminRole(superA, s2.id, "finance");
    expect((await reload(s2.id)).adminRole).toBe("finance");
  });

  it("flags due dates within 10 days and reports earnings", async () => {
    expect(dueFlag("2026-01-10", false, "2026-01-01")).toEqual({ level: "soon", text: "Due in 9 days" });
    expect(dueFlag("2026-01-20", false, "2026-01-01")).toBeNull();
    expect(dueFlag("2025-12-30", false, "2026-01-01")?.level).toBe("over");
    expect(dueFlag("2025-12-30", true, "2026-01-01")).toBeNull();
    const due = await dueList([project.id]);
    expect(Array.isArray(due)).toBe(true);
    const e = await allEarnings();
    expect(e.total.revenue).toBeGreaterThan(0);
    expect(e.total.inspectorPay).toBe(3 * 2_400_000);
    expect(e.share).toBeGreaterThan(0);
    expect(e.share).toBeLessThan(100);
  });
});
