import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import { buildReport } from "@/domain/finance";
import { capText, extraMilestoneKobo, milestoneCap, PLANS } from "@/lib/config";
import { makeAdmin, resetDb } from "./helpers";

const stages = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Stage ${i + 1}`, completeMeans: "Work done as drawn.", amountNaira: 1_000_000 }));
const base = { address: "Plot 1, Test Road, Lekki, Lagos", lat: 6.45, lng: 3.5, escrow: true, contractorName: "Bayo Alabi", contractorPhone: "+2348030000001", contractorEmail: "bayo@x.test", cardToken: "tok_ok", agree: true as const };

describe("Plan milestone limits", () => {
  let owner: any;
  beforeAll(async () => {
    await resetDb();
    const sup = await makeAdmin("Ngozi Eze", "super");
    owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "ada@x.test", phone: "+447700900001", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" });
    owner = await acc.approveOwner(sup, owner.id);
  });

  it("prices extra milestones at the setup fee ÷ 5 (Starter) and ÷ 10 (Standard); Engineer-grade is unlimited", () => {
    expect(extraMilestoneKobo(PLANS.starter)).toBe(6_000_000);
    expect(extraMilestoneKobo(PLANS.standard)).toBe(6_000_000);
    expect(milestoneCap(PLANS.starter)).toBe(5);
    expect(milestoneCap(PLANS.standard, 2)).toBe(12);
    expect(milestoneCap(PLANS.engineer)).toBe(Infinity);
    expect(capText(PLANS.engineer)).toBe("unlimited project milestones");
  });

  it("charges extra milestones when Starter has more than 5 stages, and records them on the project", async () => {
    const p = await pr.createProject(owner, { ...base, name: "Small build", plan: "starter", stages: stages(7) });
    expect(p.extraMilestones).toBe(2);
    const fees = await db.select().from(schema.fees).where(eq(schema.fees.projectId, p.id));
    expect(fees.map((f) => f.amount).sort()).toEqual([12_000_000, 30_000_000, 63_000_000]); // extras, setup, 7 × ₦90,000 inspections prepaid
    expect(fees.find((f) => f.amount === 12_000_000)?.label).toMatch(/^Extra project milestones, 2 ×/);
  });

  it("lets the owner buy extra milestones up front", async () => {
    const p = await pr.createProject(owner, { ...base, name: "Duplex", plan: "standard", stages: stages(4), extraMilestones: 3 });
    expect(p.extraMilestones).toBe(3);
  });

  it("never charges extras on Engineer-grade, however many stages", async () => {
    const p = await pr.createProject(owner, { ...base, name: "Big build", plan: "engineer", stages: stages(14), extraMilestones: 4 });
    expect(p.extraMilestones).toBe(0);
    const fees = await db.select().from(schema.fees).where(eq(schema.fees.projectId, p.id));
    expect(fees.map((f) => f.kind).sort()).toEqual(["inspection", "setup"]);
  });

  it("gives every project its own plan and setup payment", async () => {
    const ps = await db.select().from(schema.projects).where(eq(schema.projects.ownerId, owner.id));
    const setups = await db.select().from(schema.fees).where(eq(schema.fees.kind, "setup"));
    for (const p of ps) expect(setups.some((f) => f.projectId === p.id && f.label.endsWith("plan setup fee"))).toBe(true);
  });

  it("shows the subscribed plan in the revenue register", async () => {
    const r = await buildReport("revenue", "all");
    const i = r.cols.findIndex(([h]) => h === "Plan");
    expect(i).toBeGreaterThan(0);
    expect(r.rows.map((x) => x.c[i])).toEqual(expect.arrayContaining(["Starter", "Standard", "Engineer-grade"]));
  });
});
