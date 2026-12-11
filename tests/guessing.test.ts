import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import { passwordProblem } from "@/lib/auth";
import { hit, limit } from "@/lib/limits";
import { maskNin } from "@/lib/format";
import { lastEmail, makeAdmin, resetDb } from "./helpers";

const site = { lat: 6.4698, lng: 3.5852 };
const creds = [{ label: acc.CRED_ID, file: { size: 10 } }, { label: acc.CRED_CERT, file: { size: 10 } }];
const photo = { label: "Profile photo", file: { size: 10 } };
const save = async () => `${Date.now()}-${Math.random().toString(16).slice(2)}.pdf`;

describe("Guessing limits, lockouts and bots (Batch 2)", () => {
  let superA: any, finA: any, owner: any, project: any, code: string, token: string;

  beforeAll(async () => {
    await resetDb();
    superA = await makeAdmin("Ngozi Eze", "super");
    finA = await makeAdmin("Amaka Okoro", "finance");
    owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" });
    owner = await acc.approveOwner(superA, owner.id);
    project = await pr.createProject(owner, {
      name: "Bungalow, Ajah", address: "Plot 14, Ogombo Road, Ajah, Lagos", ...site, plan: "standard", escrow: true,
      stages: [{ name: "Foundation", completeMeans: "Strip foundation cast to depth.", amountNaira: 6_000_000 }],
      contractorName: "Emeka Nwosu", contractorPhone: "+2348030000000", contractorEmail: "emeka@builders.test", cardToken: "tok_ok", agree: true,
    });
    await pr.confirmSetupFee(finA, project.id);
    ({ code, token } = await pr.acceptProject(superA, project.id));
  });

  it("puts a long token in the emailed Join link", async () => {
    const mail = (await lastEmail("emeka@builders.test"))!;
    expect(mail.body).toContain(`/join/${project.id}?t=${token}`);
    expect(token.length).toBeGreaterThanOrEqual(40);
  });

  it("cancels a contractor invite code after 3 wrong tries and alerts the Super admin; the link still works", async () => {
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 3; i++) await expect(pr.checkInviteCode(project.id, wrong)).rejects.toThrow("wrong or has expired");
    await expect(pr.checkInviteCode(project.id, code)).rejects.toThrow("wrong or has expired"); // the right code no longer works
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(p.contractorInviteHash).toBeNull();
    expect(pr.inviteTokenOk(p, token)).toBe(true);
    expect((await lastEmail(superA.email))!.subject).toBe("Invite code cancelled: Emeka Nwosu");
  });

  it("lets the Super admin send a new code, which works", async () => {
    const r = await pr.resendContractorInvite(superA, project.id);
    await expect(pr.resendContractorInvite(finA, project.id)).rejects.toThrow();
    await pr.checkInviteCode(project.id, r.code);
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(p.contractorInviteTries).toBe(0);
    expect(pr.inviteTokenOk(p, token)).toBe(false); // the old link is replaced
    expect(pr.inviteTokenOk(p, r.token)).toBe(true);
    const c = await acc.contractorJoin({ projectId: project.id, code: "", token: r.token, email: "emeka@builders.test", password: "Build#2026", password2: "Build#2026", nin: "32345678901", bank: "Zenith Bank", account: "1014477820", accountName: "EMEKA BUILDERS LTD" });
    expect(c.status).toBe("active");
  });

  it("cancels an inspector invite code after 3 wrong tries, and a new code works", async () => {
    const i = await acc.inviteInspector(superA, { name: "Ada Nwankwo", email: "ada@x.test", phone: "+2348031111111", inspectorType: "Civil engineering graduate", certName: "BSc Civil Engineering", guarantorName: "Obi Nwankwo", guarantorPhone: "+2348032222222" });
    const accept = { email: "ada@x.test", code: i.code === "000000" ? "111111" : "000000", username: "ada.n", password: "Ada#2026xy", password2: "Ada#2026xy", nin: "42345678901", residentialAddress: "5 Allen Avenue", bankName: "GTBank", bankAccount: "0123456789", agree: true as const };
    for (let n = 0; n < 3; n++) await expect(acc.inspectorAccept(accept, creds, save, photo)).rejects.toThrow("doesn't match");
    await expect(acc.inspectorAccept({ ...accept, code: i.code }, creds, save, photo)).rejects.toThrow("doesn't match");
    expect((await lastEmail(superA.email))!.subject).toBe("Invite code cancelled: Ada Nwankwo");
    const r = await acc.resendInspectorInvite(superA, i.user.id);
    await acc.inspectorAccept({ ...accept, code: r.code }, creds, save, photo);
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, i.user.id));
    expect(u.status).toBe("pending");
  });

  it("says 'check your email' when signing up with an email that has an account, and tells the account's owner", async () => {
    await expect(acc.registerOwner({ name: "Someone Else", email: "ADAEZE@x.test", phone: "+447700900009", password: "Other#20266", nin: "12345678909", bvn: "22345678909", country: "United Kingdom" }))
      .rejects.toThrow(acc.SIGNUP_CHECK_EMAIL);
    expect((await lastEmail("adaeze@x.test"))!.subject).toBe("Someone tried to sign up with your email");
  });

  it("asks for longer passwords, and longer still for admins", () => {
    expect(passwordProblem("Short#123")).toMatch("at least 10");
    expect(passwordProblem("Longer#1234")).toBeNull();
    expect(passwordProblem("Longer#1234", true)).toMatch("at least 12");
    expect(passwordProblem("Longer#123456", true)).toBeNull();
  });

  it("counts hits per window and refuses past the limit", async () => {
    expect(await hit("test", "1.2.3.4", 60)).toBe(1);
    expect(await hit("test", "1.2.3.4", 60)).toBe(2);
    expect(await hit("test", "5.6.7.8", 60)).toBe(1);
    await limit("t2", "k", 2, 60);
    await limit("t2", "k", 2, 60);
    await expect(limit("t2", "k", 2, 60)).rejects.toThrow("Too many tries");
    await db.update(schema.rateLimits).set({ resetAt: new Date(Date.now() - 1000) });
    expect(await hit("test", "1.2.3.4", 60)).toBe(1); // a new window
  });

  it("never shows a NIN in full", () => {
    expect(maskNin("12345678901")).toBe("•••••••8901");
    expect(maskNin(null)).toBe("–");
  });
});
