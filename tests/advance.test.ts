import { beforeAll, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import * as st from "@/domain/stages";
import * as adv from "@/domain/advance";
import { codeIn, lastEmail, makeAdmin, resetDb } from "./helpers";

const site = { lat: 6.4474, lng: 3.4723 };
const photos = () => Array.from({ length: 4 }, (_, i) => ({ kind: "photo" as const, fileKey: `a${i}.jpg`, ...site, takenAt: new Date() }));
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const round = (foundAdv: number) => [
  { name: "Foundation", completeMeans: "Raft foundation cast to drawing.", amountNaira: 10_000_000, advancePct: foundAdv, start: day(5), end: day(20) },
  { name: "Frame", completeMeans: "Columns and first-floor slab cast.", amountNaira: 8_000_000, advancePct: 0, start: day(21), end: day(50) },
];

describe("Agreed advance per stage", () => {
  let superA: any, projA: any, finA: any, owner: any, contractor: any, insp: any, project: any;

  beforeAll(async () => {
    await resetDb();
    superA = await makeAdmin("Ngozi Eze", "super");
    projA = await makeAdmin("Tayo Adebayo", "project");
    finA = await makeAdmin("Amaka Okoro", "finance");
    owner = await acc.approveOwner(superA, (await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" })).id);
  });

  it("the owner picks the model and sends no stages; confirming the fee invites the contractor without Super acceptance", async () => {
    project = await pr.createProject(owner, {
      name: "Duplex, Lekki", address: "Plot 7, Admiralty Way, Lekki", ...site, plan: "starter", escrow: true, paymentModel: "advance",
      stages: [{ name: "Ignored", completeMeans: "Ignored stage", amountNaira: 1 }],
      contractorName: "Bayo Alabi", contractorPhone: "+2348035550101", contractorEmail: "bayo@x.test", cardToken: "tok_ok", agree: true,
    });
    expect(project.paymentModel).toBe("advance");
    expect(await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id))).toHaveLength(0);
    expect(await lastEmail("bayo@x.test")).toBeUndefined();
    await expect(pr.confirmSetupFee(projA, project.id)).rejects.toThrow("can't do this");
    const p = await pr.confirmSetupFee(finA, project.id);
    expect(p.status).toBe("accepted");
    const msg = (await lastEmail("bayo@x.test"))!.body;
    expect(msg).toContain("propose the stages");
    contractor = await acc.contractorJoin({ projectId: project.id, code: codeIn(msg), email: "bayo@x.test", password: "Build#2026", password2: "Build#2026", nin: "32345678901", bank: "GTBank", account: "0234567891", accountName: "ALABI WORKS" });
    await expect(pr.submitSchedule(contractor, project.id, { start: day(1), end: day(2), stages: {} })).rejects.toThrow("agreed with the stages you propose");
  });

  it("caps the advance at 60% and keeps to the plan's milestones", async () => {
    await expect(adv.submitProposal(contractor, project.id, round(61))).rejects.toThrow("at most 60%");
    const six = Array.from({ length: 6 }, (_, i) => ({ ...round(10)[0], name: `Stage ${i + 1}` }));
    await expect(adv.submitProposal(contractor, project.id, six)).rejects.toThrow("Starter plan covers up to 5");
    const bad = round(10); bad[1].end = day(1);
    await expect(adv.submitProposal(contractor, project.id, bad)).rejects.toThrow("Stage 2 ends before it starts");
  });

  it("loops: proposal, owner notes on a stage, revision, acceptance creates the stages", async () => {
    expect(await adv.submitProposal(contractor, project.id, round(60))).toBe(1);
    await expect(adv.submitProposal(contractor, project.id, round(40))).rejects.toThrow("still with the owner");
    await expect(adv.requestProposalChanges(owner, project.id, {}, "")).rejects.toThrow("Say what needs to change");
    await adv.requestProposalChanges(owner, project.id, { "0": "60% is too high, 40% please" }, "");
    const [r1] = await adv.proposalsOf(db, project.id);
    expect(r1.decision).toBe("changes");
    expect(r1.notes).toEqual({ "0": "60% is too high, 40% please" });
    await expect(adv.acceptProposal(owner, project.id, "tok_ok")).rejects.toThrow("no proposal waiting");
    expect(await adv.submitProposal(contractor, project.id, round(40))).toBe(2);
    await expect(adv.acceptProposal(owner, project.id)).rejects.toThrow("Add a card");
    await adv.acceptProposal(owner, project.id, "tok_ok");
    const ss = await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id)).orderBy(asc(schema.stages.idx));
    expect(ss.map((s) => [s.amount, s.advancePct, s.plannedStart])).toEqual([[1_000_000_000, 40, day(5)], [800_000_000, 0, day(21)]]);
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect([p.scheduleStatus, p.startDate, p.endDate]).toEqual(["approved", day(5), day(50)]);
    await expect(adv.submitProposal(contractor, project.id, round(10))).rejects.toThrow("already agreed");
    const ags = await db.select().from(schema.agreements).where(eq(schema.agreements.projectId, project.id));
    expect(ags.length).toBeGreaterThan(0);
  });

  it("pays the advance once funded (two admins), and the balance after inspection", async () => {
    const ss = await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id)).orderBy(asc(schema.stages.idx));
    const { payment } = await st.startFunding(owner, ss[0].id);
    await st.confirmPayment(superA, payment.id); // one check by a Super (or Finance) admin starts the stage
    let [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, ss[0].id));
    expect(s.status).toBe("advance");
    const [a] = await db.select().from(schema.payments).where(eq(schema.payments.kind, "advance"));
    expect([a.amount, a.payeeId]).toEqual([400_000_000, contractor.id]);
    await expect(st.requestInspection(contractor, ss[0].id)).rejects.toThrow();
    await st.verifyPayment(projA, a.id);
    await expect(st.confirmPayment(projA, a.id)).rejects.toThrow("can't do this");
    await st.confirmPayment(finA, a.id);
    [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, ss[0].id));
    expect(s.status).toBe("funded");

    const { code } = await acc.inviteInspector(superA, { name: "Ada N", email: "ada@x.test", phone: "+2348070000000", inspectorType: "Builder", certName: "OND", guarantorName: "Mr N", guarantorPhone: "+2348030000001" });
    const creds = [{ label: acc.CRED_ID, file: { size: 1 } }, { label: acc.CRED_CERT, file: { size: 1 } }, { label: acc.CRED_COREN, file: { size: 1 } }];
    await acc.inspectorAccept({ email: "ada@x.test", code, username: "ada.n", password: "Ada#2026xy", password2: "Ada#2026xy", nin: "42345678901", residentialAddress: "5 Allen Avenue", bankName: "GTBank", bankAccount: "0123456789", agree: true }, creds, async () => "f.pdf", { label: "Profile photo", file: { size: 1 } });
    insp = await acc.validateInspector(superA, (await db.select().from(schema.users).where(eq(schema.users.username, "ada.n")))[0].id);
    await st.requestInspection(contractor, ss[0].id);
    const ins = await st.assignInspector(projA, ss[0].id, insp.id);
    await st.submitReport(insp, ins.id, { verdict: "pass", notes: "Raft checked against drawing.", ...site, media: photos() });
    await st.publishReport(projA, ins.id);
    await st.approveStage(owner, ss[0].id);
    const [rel] = await db.select().from(schema.payments).where(eq(schema.payments.kind, "release"));
    expect(rel.amount).toBe(600_000_000);
    await st.verifyPayment(projA, rel.id);
    await st.confirmPayment(finA, rel.id);
    [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, ss[0].id));
    expect(s.status).toBe("paid");
  });

  it("a stage with no advance is funded straight away", async () => {
    const ss = await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id)).orderBy(asc(schema.stages.idx));
    const { payment } = await st.startFunding(owner, ss[1].id);
    await st.confirmPayment(finA, payment.id);
    const [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, ss[1].id));
    expect(s.status).toBe("funded");
  });

  it("the database refuses an advance above 60%", async () => {
    const [s] = await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id));
    await expect(db.update(schema.stages).set({ advancePct: 70 }).where(eq(schema.stages.id, s.id))).rejects.toThrow();
  });
});
