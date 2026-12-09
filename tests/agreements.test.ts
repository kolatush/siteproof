import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import * as ag from "@/domain/agreements";
import { makeAdmin, resetDb } from "./helpers";

const site = { lat: 6.4698, lng: 3.5852 };

describe("Project agreements and Drive archive", () => {
  let superA: any, projA: any, finA: any, owner: any, other: any, contractor: any, project: any;

  beforeAll(async () => {
    await resetDb();
    superA = await makeAdmin("Ngozi Eze", "super");
    projA = await makeAdmin("Tayo Adebayo", "project");
    finA = await makeAdmin("Amaka Okoro", "finance");
    owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" });
    owner = await acc.approveOwner(superA, owner.id);
    other = await acc.registerOwner({ name: "Bola Ade", email: "bola@x.test", phone: "+447700900002", password: "Owner#2026", nin: "12345678902", bvn: "22345678902", country: "United Kingdom" });
    other = await acc.approveOwner(superA, other.id);
    project = await pr.createProject(owner, {
      name: "4-bed bungalow, Ajah", address: "Plot 14, Ogombo Road, Ajah, Lagos", ...site, plan: "standard", escrow: true,
      stages: [
        { name: "Foundation", completeMeans: "Strip foundation cast to depth.", amountNaira: 6_000_000 },
        { name: "Blockwork to DPC", completeMeans: "Blockwork to DPC and oversite laid.", amountNaira: 4_500_000 },
      ],
      contractorName: "Emeka Nwosu", contractorPhone: "+2348030000000", contractorEmail: "emeka@builders.test", cardToken: "tok_ok", agree: true,
    });
  });

  it("offers a draft before the project is agreed, to the parties and admins only", async () => {
    const d = await ag.agreementFile(owner, project.id);
    expect(d.name).toMatch(/-DRAFT\.pdf$/);
    expect(d.body.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await ag.agreementFile(projA, project.id)).name).toMatch(/DRAFT/);
    await expect(ag.agreementFile(other, project.id)).rejects.toThrow("Project not found");
    await expect(ag.agreementFile(null, project.id)).rejects.toThrow();
    expect(await ag.agreementsOf(project.id)).toHaveLength(0);
  });

  it("issues v1 when the contractor signs and emails the PDF to the owner and contractor only", async () => {
    await pr.confirmSetupFee(finA, project.id);
    const { code } = await pr.acceptProject(superA, project.id);
    contractor = await acc.contractorJoin({ projectId: project.id, code, email: "emeka@builders.test", password: "Build#2026", password2: "Build#2026", nin: "32345678901", bank: "Zenith Bank", account: "1014477820", accountName: "EMEKA BUILDERS LTD" });
    const list = await ag.agreementsOf(project.id);
    expect(list).toHaveLength(1);
    expect(list[0].version).toBe(1);
    expect([...list[0].emailedTo].sort()).toEqual(["Adaeze Okafor (Owner, adaeze@x.test)", "Emeka Nwosu (Contractor, emeka@builders.test)"]);
    const mails = await db.select().from(schema.outbox).where(and(eq(schema.outbox.channel, "Email"), like(schema.outbox.subject, "%agreement%")));
    expect(mails.map((m) => m.to).sort()).toEqual(["adaeze@x.test", "emeka@builders.test"]);
    for (const m of mails) expect(m.attachments?.[0]).toMatch(/-v1\.pdf$/);
    expect(mails.some((m) => m.to.endsWith("@siteproof.test"))).toBe(false);
  });

  it("issues v2 when the dates are agreed, and every party can download any version", async () => {
    await pr.submitSchedule(contractor, project.id, await pr.suggestSchedule(project.id, [10, 5]));
    await pr.approveSchedule(owner, project.id);
    const list = await ag.agreementsOf(project.id);
    expect(list.map((a) => a.version)).toEqual([2, 1]);
    expect(list[0].reason).toBe("Project dates agreed");
    expect(list[0].hash).not.toBe(list[1].hash);
    for (const u of [owner, contractor, superA, projA, finA]) expect((await ag.agreementFile(u, project.id)).name).toMatch(/-v2\.pdf$/);
    expect((await ag.agreementFile(contractor, project.id, 1)).name).toMatch(/-v1\.pdf$/);
    await expect(ag.agreementFile(owner, project.id, 9)).rejects.toThrow("doesn't exist");
    expect(await ag.issueAgreement(project.id)).toBeNull(); // nothing changed, no new version
  });

  it("lets the owner or contractor email themselves a copy, but not admins", async () => {
    await ag.emailAgreementCopy(owner, project.id);
    await expect(ag.emailAgreementCopy(superA, project.id)).rejects.toThrow();
  });

  it("only the Super admin connects Drive, and connecting copies every project's records", async () => {
    await expect(ag.connectArchive(projA, { account: "records@siteproof.test", space: "shared", spaceName: "SiteProof Records" })).rejects.toThrow("can't do this");
    await expect(ag.connectArchive(finA, { account: "records@siteproof.test", space: "shared", spaceName: "SiteProof Records" })).rejects.toThrow("can't do this");
    await ag.connectArchive(superA, { account: "records@siteproof.test", space: "shared", spaceName: "SiteProof Records" });
    expect((await ag.storageSettings()).provider).toBe("gdrive");
    const files = await db.select().from(schema.archiveFiles).where(eq(schema.archiveFiles.projectId, project.id));
    expect(files.filter((f) => f.folder === "agreements").map((f) => f.name).sort()).toEqual([ag.agreementName(project.code, 1), ag.agreementName(project.code, 2)]);
    expect(await ag.syncArchive()).toBe(0); // already copied
    await expect(ag.saveArchiveSettings(projA, { root: "X", pattern: "code", folders: ["agreements"], autoCopy: true, shareWithParties: false })).rejects.toThrow("can't do this");
    await ag.disconnectArchive(superA);
    expect((await ag.storageSettings()).provider).toBe("none");
  });
});
