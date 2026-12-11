/* Development data: three admins, an owner with an active project, two inspectors. Passwords are printed at the end. */
import { asc, desc, eq, sql } from "drizzle-orm";
import { db, pool, schema } from "./index";
import { hashPassword } from "@/lib/auth";
import * as acc from "@/domain/accounts";
import * as pr from "@/domain/projects";
import * as st from "@/domain/stages";
import * as adv from "@/domain/advance";

import { deflateSync } from "node:zlib";
// The demo passwords are well known on purpose: skip the breach-list check for them.
process.env.PWNED_CHECK = "off";
if (process.env.NODE_ENV === "production" && process.env.SEED_DEMO !== "1") throw new Error("Refusing to seed: set SEED_DEMO=1 on a demo deployment only");
// Seeding wipes every table. Never on a site marked as the live one.
if ((process.env.APP_ENV ?? "").trim().toLowerCase() === "production") throw new Error("Refusing to seed: APP_ENV=production is the live site. Remove SEED_DEMO from Production.");

/** A plain placeholder site photo (PNG), so seeded reports have pictures without any files on disk. */
function png(w: number, h: number, rgb: [number, number, number], band: [number, number, number]) {
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const c = y > h * 0.45 && x > w * 0.12 && x < w * 0.88 ? band : rgb; raw.set(c, y * (w * 3 + 1) + 1 + x * 3); } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
// A tiny placeholder PDF stands in for uploaded credentials in demo data.
const demoFile = async () => {
  const key = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}.pdf`;
  await db.insert(schema.uploads).values({ key, mime: "application/pdf", data: Buffer.from("%PDF-1.4\n% SiteProof demo credential\n%%EOF\n").toString("base64") });
  return key;
};
// Demo profile photo for seeded inspectors (the app icon stands in for a camera photo).
const demoPhoto = async () => {
  const { readFile } = await import("node:fs/promises");
  const key = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}.png`;
  await db.insert(schema.uploads).values({ key, mime: "image/png", data: (await readFile("public/siteproof-app-icon-192.png")).toString("base64") });
  return key;
};
await db.execute(sql`truncate table outbox, phone_checks, rate_limits, audit_log, notifications, disputes, fees, payments, inspection_media, inspections, stages, projects,
  inspector_credentials, inspector_profiles, password_resets, login_codes, inspector_applications, sessions, users, rates, uploads, spot_checks, app_settings, tickets, ticket_messages restart identity cascade`);

const admin = async (name: string, email: string, role: "super" | "project" | "finance") =>
  (await db.insert(schema.users).values({ kind: "admin", adminRole: role, name, email, status: "active", passwordHash: await hashPassword("Admin#2026") }).returning())[0];
const sup = await admin("Ngozi Eze", "ngozi@siteproof.ng", "super");
const proj = await admin("Tayo Adebayo", "tayo@siteproof.ng", "project");
const fin = await admin("Amaka Okoro", "amaka@siteproof.ng", "finance");

let owner = await acc.registerOwner({ name: "Adaeze Okafor", email: "adaeze@example.com", phone: "+447700900123", password: "Owner#2026", nin: "12345678901", bvn: "22345678901", country: "United Kingdom" });
owner = await acc.approveOwner(sup, owner.id);
const site = { lat: 6.4698, lng: 3.5852 };
const p = await pr.createProject(owner, {
  name: "4-bed bungalow, Ajah", address: "Plot 14, Ogombo Road, Ajah, Lagos", ...site, plan: "standard", escrow: true,
  stages: [
    { name: "Site clearing and setting out", completeMeans: "Site cleared and building lines pegged out to the approved drawing.", amountNaira: 2_500_000 },
    { name: "Foundation", completeMeans: "Strip foundation dug, blinded, reinforced and cast to drawing depth.", amountNaira: 8_500_000 },
    { name: "Blockwork to DPC and oversite", completeMeans: "Blockwork to damp-proof course, hardcore compacted, membrane and oversite concrete laid.", amountNaira: 6_000_000 },
    { name: "Walls to lintel level", completeMeans: "Walls raised to lintel with openings as drawn and lintel cast.", amountNaira: 7_000_000 },
  ],
  contractorName: "Emeka Nwosu", contractorPhone: "+2348031234567", contractorEmail: "emeka@emekabuilders.ng", cardToken: "tok_visa", agree: true,
});
await pr.confirmSetupFee(sup, p.id);
const { code } = await pr.acceptProject(sup, p.id);
const c = await acc.contractorJoin({ projectId: p.id, code, email: "emeka@emekabuilders.ng", password: "Build#2026", password2: "Build#2026", nin: "32345678901", bank: "Zenith Bank", account: "1014477820", accountName: "EMEKA BUILDERS LTD" });
await db.update(schema.users).set({ company: "Emeka Builders Ltd" }).where(eq(schema.users.id, c.id));
// Dates: started 3 weeks ago so stage 2 falls inside the 10-day due window.
const ss = await db.select().from(schema.stages).where(eq(schema.stages.projectId, p.id)).orderBy(asc(schema.stages.idx));
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const sched = { start: day(-21), end: day(60), stages: { [ss[0].id]: { start: day(-21), end: day(-12) }, [ss[1].id]: { start: day(-11), end: day(6) }, [ss[2].id]: { start: day(7), end: day(30) }, [ss[3].id]: { start: day(31), end: day(60) } } };
await pr.submitSchedule(c, p.id, sched);
await pr.approveSchedule(owner, p.id);

const inv = async (name: string, email: string, username: string, nin: string) => {
  const r = await acc.inviteInspector(sup, { name, email, phone: "+2348070000000", inspectorType: "COREN-registered engineer", corenNumber: "R.3" + nin.slice(-4), certName: "COREN registration", guarantorName: "Guarantor", guarantorPhone: "+2348030000000" });
  await acc.inspectorAccept({ email, code: r.code, username, password: "Inspect#2026", password2: "Inspect#2026", nin, residentialAddress: "12 Allen Avenue, Ikeja", bankName: "GTBank", bankAccount: "0123456789", agree: true },
    [{ label: acc.CRED_ID, file: { size: 1 } }, { label: acc.CRED_CERT, file: { size: 1 } }, { label: acc.CRED_COREN, file: { size: 1 } }],
    async (c) => (c.label === "Profile photo" ? demoPhoto() : demoFile()), { label: "Profile photo", file: { size: 1 } });
  return acc.validateInspector(sup, r.user.id);
};
const i1 = await inv("Funmi Adeyemi", "funmi@example.com", "funmi.adeyemi", "42345678901");
await inv("Bayo Ogun", "bayo@example.com", "bayo.ogun", "52345678901");

// Stage 1: funded, inspected, approved and paid.
const f1 = await st.startFunding(owner, ss[0].id);
await st.confirmPayment(fin, f1.payment.id);
await st.requestInspection(c, ss[0].id);
const x1 = await st.assignInspector(proj, ss[0].id, i1.id);
const photos = [];
for (let k = 0; k < 4; k++) {
  const key = `seed-${k}.png`;
  await db.insert(schema.uploads).values({ key, mime: "image/png", data: png(320, 240, [150 + k * 15, 175, 190], [150, 140, 128]).toString("base64") });
  photos.push({ kind: "photo" as const, fileKey: key, ...site, takenAt: new Date() });
}
await st.submitReport(i1, x1.id, { verdict: "pass", notes: "Setting out matches the drawing. Pegs and profiles checked.", ...site, media: photos });
await st.publishReport(proj, x1.id);
await st.approveStage(owner, ss[0].id);
const [rel] = await db.select().from(schema.payments).where(eq(schema.payments.kind, "release"));
await st.verifyPayment(proj, rel.id); await st.confirmPayment(fin, rel.id);
// Stage 2: funding started, waiting for the two-step check.
await st.startFunding(owner, ss[1].id);

// A second owner: one project accepted (contractor invited, not joined), one waiting for SiteProof to accept.
let owner2 = await acc.registerOwner({ name: "Tunde Bakare", email: "tunde@example.com", phone: "+14155550100", password: "Owner#2026", nin: "62345678901", bvn: "72345678901", country: "United States" });
owner2 = await acc.approveOwner(sup, owner2.id);
const reno = (name: string) => ({ name, address: "15 Herbert Macaulay Way, Yaba, Lagos", lat: 6.5095, lng: 3.3711, plan: "standard" as const, escrow: true, cardToken: "tok_visa", agree: true as const,
  stages: [{ name: "Strip-out", completeMeans: "Old finishes and fittings removed, rubbish cleared.", amountNaira: 1_200_000 }, { name: "First fix", completeMeans: "Electrical and plumbing first fix done and tested.", amountNaira: 3_400_000 }] });
const p2 = await pr.createProject(owner2, { ...reno("Renovation, Yaba"), contractorName: "Sola Build", contractorPhone: "+2348039876543", contractorEmail: "sola@solabuild.ng" });
await pr.confirmSetupFee(sup, p2.id);
await pr.acceptProject(sup, p2.id);
await pr.createProject(owner2, { ...reno("Boys' quarters, Yaba"), contractorName: "Emeka Nwosu", contractorPhone: "+2348031234567", contractorEmail: "emeka@emekabuilders.ng" });

// Agreed advance per stage: the contractor proposed stages, the owner asked for changes, and round 2 is waiting for the owner.
const pa = await pr.createProject(owner, {
  name: "5-bed duplex, Lekki", address: "Plot 7, Admiralty Way, Lekki Phase 1, Lagos", lat: 6.4474, lng: 3.4723, plan: "standard", escrow: true, paymentModel: "advance",
  contractorName: "Bayo Alabi", contractorPhone: "+2348035550101", contractorEmail: "bayo@alabiworks.ng", cardToken: "tok_visa", agree: true,
});
await pr.confirmSetupFee(fin, pa.id); // the advance plan needs no Super admin acceptance: this invites the contractor
const [inviteMsg] = await db.select().from(schema.outbox).where(eq(schema.outbox.to, "bayo@alabiworks.ng")).orderBy(desc(schema.outbox.createdAt)).limit(1);
const inviteA = inviteMsg.body.match(/code(?: is)?:? \*?(\d{6})/)![1];
const ca = await acc.contractorJoin({ projectId: pa.id, code: inviteA, email: "bayo@alabiworks.ng", password: "Build#2026", password2: "Build#2026", nin: "82345678901", bank: "GTBank", account: "0234567891", accountName: "ALABI WORKS LTD" });
const dealStages = (found: number, adv: number) => [
  { name: "Foundation", completeMeans: "Raft foundation cast to the engineer's drawing.", amountNaira: found, advancePct: adv, start: day(10), end: day(30) },
  { name: "Ground floor frame", completeMeans: "Columns, blockwork and first-floor slab cast.", amountNaira: 14_000_000, advancePct: 30, start: day(31), end: day(70) },
  { name: "Roofing", completeMeans: "Roof structure, covering and gutters fixed.", amountNaira: 9_000_000, advancePct: 25, start: day(71), end: day(95) },
];
await adv.submitProposal(ca, pa.id, dealStages(12_000_000, 50));
await adv.requestProposalChanges(owner, pa.id, { "0": "50% is high for the foundation. Can we do 30%?" }, "");
await adv.submitProposal(ca, pa.id, dealStages(11_500_000, 40));

// Support tickets: one raised in the app by the owner, one phone call from someone without an account.
const support = await import("@/domain/support");
await support.raiseTicket(owner, { subject: "When is stage 2 funding confirmed?", category: "payments", priority: "normal", projectId: p.id, body: "I paid stage 2 to the escrow partner this morning. How long before SiteProof confirms it?" });
const call = await support.logTicket(proj, { channel: "phone", requesterKind: "external", name: "Chief Bello", contact: "+234 802 555 0199", category: "project", priority: "low", subject: "Engineer-grade plan for a duplex in Abuja", body: "Called to ask whether we cover Abuja and what Engineer-grade includes. Wants a call back after 4 pm.", assignToMe: true });
await support.adminReply(proj, call.id, "Called back. We cover Lagos and Ogun today; Abuja is planned. Sent the plan sheet by WhatsApp.", { wait: true });
await pool.end();
console.log(`Seeded.
Admins (password Admin#2026): ngozi@siteproof.ng (Super), tayo@siteproof.ng (Project), amaka@siteproof.ng (Finance)
Owner: adaeze@example.com / Owner#2026
Contractors: emeka@emekabuilders.ng / Build#2026, bayo@alabiworks.ng / Build#2026 (agreed advance per stage)
Inspectors: funmi.adeyemi / Inspect#2026, bayo.ogun / Inspect#2026`);
