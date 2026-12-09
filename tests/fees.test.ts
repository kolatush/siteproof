import { beforeAll, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import * as st from "@/domain/stages";
import * as sp from "@/domain/spots";
import * as set from "@/domain/settings";
import { codeIn, makeAdmin, resetDb } from "./helpers";

const site = { lat: 6.4698, lng: 3.5852 };
const photos = () => Array.from({ length: 4 }, (_, i) => ({ kind: "photo" as const, fileKey: `p${i}.jpg`, lat: site.lat, lng: site.lng, takenAt: new Date() }));
const stage = (name: string, amountNaira: number) => ({ name, completeMeans: `${name} complete and checked.`, amountNaira });
const notes = async (id: string) => (await db.select().from(schema.notifications).where(eq(schema.notifications.userId, id))).map((n) => n.text);

describe("Prepaid inspections, owner spot-checks, disputes and Super admin settings", () => {
  let superA: any, projA: any, finA: any, owner: any, contractor: any, i1: any, i2: any, i3: any, project: any, stages: any[] = [];

  const inspector = async (name: string) => (await db.insert(schema.users).values({ kind: "inspector", name, email: `${name}@x.test`, status: "active" }).returning())[0];
  const newProject = (name: string, plan: "starter" | "standard", n = 3) => pr.createProject(owner, {
    name, address: "Plot 1, Lekki, Lagos", ...site, plan, escrow: true,
    stages: Array.from({ length: n }, (_, i) => stage(`Stage ${i + 1}`, 1_000_000)),
    contractorName: "Emeka Nwosu", contractorPhone: "+2348030000000", contractorEmail: "emeka@builders.test", cardToken: "tok_ok", agree: true,
  });

  beforeAll(async () => {
    await resetDb();
    superA = await makeAdmin("Ngozi Eze", "super");
    projA = await makeAdmin("Tayo Adebayo", "project");
    finA = await makeAdmin("Amaka Okoro", "finance");
    owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" });
    owner = await acc.approveOwner(superA, owner.id);
    [i1, i2, i3] = [await inspector("ada"), await inspector("funmi"), await inspector("tunde")];
  });

  it("prepays every stage's inspection with the setup fee: Starter, 3 stages = ₦570,000", async () => {
    project = await newProject("Starter build", "starter");
    const fees = await db.select().from(schema.fees).where(eq(schema.fees.projectId, project.id));
    expect(fees.reduce((t, f) => t + f.amount, 0)).toBe(57_000_000);
    expect(fees.find((f) => f.kind === "inspection")?.label).toBe("Inspection fees prepaid, 3 stages × ₦90,000");
    expect([project.setupKobo, project.perInspectionKobo, project.geoRadiusM]).toEqual([30_000_000, 9_000_000, 50]);
    await pr.confirmSetupFee(finA, project.id);
    const { code } = await pr.acceptProject(superA, project.id);
    contractor = await acc.contractorJoin({ projectId: project.id, code, email: "emeka@builders.test", password: "Build#2026", password2: "Build#2026", nin: "32345678901", bank: "Zenith Bank", account: "1014477820", accountName: "EMEKA BUILDERS LTD" });
    await pr.submitSchedule(contractor, project.id, await pr.suggestSchedule(project.id, [5, 5, 5]));
    await pr.approveSchedule(owner, project.id);
    stages = await db.select().from(schema.stages).where(eq(schema.stages.projectId, project.id)).orderBy(asc(schema.stages.idx));
    const { payment } = await st.startFunding(owner, stages[0].id);
    await st.confirmPayment(finA, payment.id);
    // Publishing a normal report charges nothing more.
    const n = (await db.select().from(schema.fees).where(eq(schema.fees.projectId, project.id))).length;
    await st.requestInspection(contractor, stages[0].id);
    const ins = await st.assignInspector(projA, stages[0].id, i1.id);
    await st.submitReport(i1, ins.id, { verdict: "pass", notes: "Foundation checked.", ...site, media: photos() });
    await st.publishReport(projA, ins.id);
    expect(await db.select().from(schema.fees).where(eq(schema.fees.projectId, project.id))).toHaveLength(n);
  });

  it("charges an owner spot-check, and tells only Finance, Super and Project admins, not the contractor", async () => {
    await expect(sp.requestSpotCheck(owner, stages[0].id, "short", "tok_ok")).rejects.toThrow("Describe what the inspector should check");
    await expect(sp.requestSpotCheck(owner, stages[1].id, "Check the rebar spacing on the slab.", "tok_ok")).rejects.toThrow("once the stage is funded");
    await expect(sp.requestSpotCheck(owner, stages[0].id, "Check the rebar spacing on the slab.")).rejects.toThrow("Add a card");
    await expect(sp.requestSpotCheck(owner, stages[0].id, "Check the rebar spacing on the slab.", "decline")).rejects.toThrow("Card declined");
    expect(await db.select().from(schema.spotChecks)).toHaveLength(0);
    const before = (await notes(contractor.id)).length;
    const spot = await sp.requestSpotCheck(owner, stages[0].id, "Check the rebar spacing on the slab.", "tok_ok");
    expect(spot.amount).toBe(9_000_000);
    const [fee] = await db.select().from(schema.fees).where(eq(schema.fees.kind, "spot"));
    expect(fee.amount).toBe(9_000_000);
    expect((await notes(finA.id)).some((t) => t.includes("paid ₦90,000 for a spot-check"))).toBe(true);
    expect((await notes(superA.id)).some((t) => t.includes("spot-check"))).toBe(true);
    expect((await notes(projA.id)).some((t) => t.includes("Assign an inspector"))).toBe(true);
    expect((await notes(contractor.id)).length).toBe(before);

    await expect(sp.assignSpotCheck(projA, spot.id, i1.id)).rejects.toThrow("different inspector");
    const ins = await sp.assignSpotCheck(projA, spot.id, i2.id);
    expect(ins.kind).toBe("owner_spot");
    expect((await notes(i2.id)).some((t) => t.includes("rebar spacing"))).toBe(true);
    await st.submitReport(i2, ins.id, { verdict: "fail", notes: "Rebar spacing is 250 mm, not 150 mm.", ...site, media: photos() });
    await expect(st.publishReport(projA, ins.id)).rejects.toThrow("spot-check card");
    await sp.publishSpotCheck(projA, spot.id);
    const [s0] = await db.select().from(schema.stages).where(eq(schema.stages.id, stages[0].id));
    expect(s0.status).toBe("report"); // the stage itself isn't touched
    expect((await notes(contractor.id)).length).toBe(before);

    await sp.ownerSendIssues(owner, spot.id, "Rebar spacing must be 150 mm on the slab.");
    expect((await notes(contractor.id)).at(-1)).toMatch(/found issues to fix: Rebar spacing.*Work isn't paused/);
    await st.approveStage(owner, stages[0].id); // work and payments carry on without a pause
  });

  it("pauses work only when the owner asks and an admin applies it, and tells everyone", async () => {
    const [spot] = await db.select().from(schema.spotChecks);
    await expect(sp.pauseProject(projA, spot.id)).rejects.toThrow("hasn't asked for a pause");
    await sp.requestPause(owner, spot.id);
    for (const u of [contractor, superA, projA, finA]) expect((await notes(u.id)).at(-1)).toMatch(/owner asked SiteProof to pause work/);
    await expect(sp.pauseProject(finA, spot.id)).rejects.toThrow("can't do this");
    await sp.pauseProject(projA, spot.id);
    expect((await notes(contractor.id)).at(-1)).toMatch(/SiteProof has paused work/);
    const rel = (await db.select().from(schema.payments).where(eq(schema.payments.kind, "release")))[0];
    await st.verifyPayment(superA, rel.id);
    await st.confirmPayment(finA, rel.id);
    await expect(st.startFunding(owner, stages[1].id)).rejects.toThrow("paused");
    await expect(sp.contractorConfirmFixed(contractor, spot.id, "")).rejects.toThrow("Say what you fixed");
    await sp.contractorConfirmFixed(contractor, spot.id, "Re-spaced the rebar to 150 mm.");
    expect((await notes(projA.id)).at(-1)).toMatch(/Work is paused: resume it/);
    await sp.resumeProject(superA, project.id);
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(p.pausedAt).toBeNull();
    const [after] = await db.select().from(schema.spotChecks);
    expect(after.status).toBe("closed");
    await st.startFunding(owner, stages[1].id);
  });

  it("charges 50% of the plan's inspection fee for a dispute, and the admin can't release payment directly", async () => {
    const [fp] = await db.select().from(schema.payments).where(eq(schema.payments.stageId, stages[1].id));
    await st.confirmPayment(finA, fp.id);
    await st.requestInspection(contractor, stages[1].id);
    const ins = await st.assignInspector(projA, stages[1].id, i1.id);
    await st.submitReport(i1, ins.id, { verdict: "pass", notes: "Blockwork checked.", ...site, media: photos() });
    await st.publishReport(projA, ins.id);
    await st.disputeStage(owner, stages[1].id, "Two walls are out of plumb by a lot.", "tok_ok");
    const [fee] = await db.select().from(schema.fees).where(eq(schema.fees.kind, "reinspect"));
    expect(fee.amount).toBe(4_500_000);
    const re = await st.assignReinspection(projA, stages[1].id, i3.id);
    await st.submitReport(i3, re.id, { verdict: "pass", notes: "Walls re-plumbed and fine.", ...site, media: photos() });
    await expect(st.decideDispute(projA, stages[1].id, "release" as any, "Looks fine to release.")).rejects.toThrow("Choose Hold, Partial redo or Confirm fix");
    await st.decideDispute(projA, stages[1].id, "confirm", "The re-inspection found the walls are plumb.");
    let [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, stages[1].id));
    expect(s.status).toBe("report"); // back to the owner, no release
    expect((await db.select().from(schema.payments).where(eq(schema.payments.stageId, stages[1].id))).filter((x) => x.kind === "release")).toHaveLength(0);
    expect((await notes(owner.id)).at(-1)).toMatch(/approve the stage for payment or dispute it again/);
    // The owner can dispute again, and a hold can be lifted.
    await st.disputeStage(owner, stages[1].id, "Still see a crack on the east wall.", "tok_ok");
    const re2 = await st.assignReinspection(projA, stages[1].id, (await inspector("kemi")).id);
    await st.submitReport((await db.select().from(schema.users).where(eq(schema.users.name, "kemi")))[0], re2.id, { verdict: "fail", notes: "Crack on the east wall.", ...site, media: photos() });
    await st.decideDispute(projA, stages[1].id, "hold", "Hold until the engineer reviews the crack.");
    [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, stages[1].id));
    expect(s.status).toBe("hold");
    await st.liftHold(projA, stages[1].id);
    [s] = await db.select().from(schema.stages).where(eq(schema.stages.id, stages[1].id));
    expect(s.status).toBe("funded");
  });

  it("lets only the Super admin change prices, after acknowledging only new projects are affected", async () => {
    const change = { starter: { setupNaira: 350_000, perInspectionNaira: 100_000 } };
    await expect(set.setPricing(projA, change, true)).rejects.toThrow("can't do this");
    await expect(set.setPricing(superA, change, false)).rejects.toThrow("only new projects are affected");
    await set.setPricing(superA, change, true);
    expect((await set.currentPrices()).starter).toEqual({ setupKobo: 35_000_000, perInspectionKobo: 10_000_000 });
    const [old] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect([old.setupKobo, old.perInspectionKobo]).toEqual([30_000_000, 9_000_000]);
    // The old project still pays its own prices for spot-checks.
    const spot = await sp.requestSpotCheck(owner, stages[1].id, "Check the lintel over the main door.", "tok_ok");
    expect(spot.amount).toBe(9_000_000);
    const p2 = await newProject("Second build", "starter", 2);
    const total = (await db.select().from(schema.fees).where(eq(schema.fees.projectId, p2.id))).reduce((t, f) => t + f.amount, 0);
    expect(total).toBe(35_000_000 + 2 * 10_000_000);
  });

  it("sets the geo-tag radius for all new projects, or for one chosen project", async () => {
    expect(await set.geoDefault()).toBe(50);
    await expect(set.setGeoRadius(superA, { metres: 80, scope: "" })).rejects.toThrow("all new projects or just one");
    await expect(set.setGeoRadius(superA, { metres: 5, scope: "all" })).rejects.toThrow("between 10 and 1,000");
    await expect(set.setGeoRadius(superA, { metres: 80, scope: "one" })).rejects.toThrow("Choose the project");
    await set.setGeoRadius(superA, { metres: 80, scope: "all" });
    const [old] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(old.geoRadiusM).toBe(50);
    expect((await newProject("Third build", "standard", 1)).geoRadiusM).toBe(80);
    await set.setGeoRadius(superA, { metres: 120, scope: "one", projectId: project.id });
    const [one] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(one.geoRadiusM).toBe(120);
    expect(await set.geoDefault()).toBe(80);
  });
});
