import { randomInt } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { checkPassword, hashPassword, passwordProblem, sha } from "@/lib/auth";
import { fail } from "@/lib/errors";
import { services } from "@/lib/services";
import { ADMIN_ROLES, type AdminRole } from "@/lib/rbac";
import { audit, notify, notifyAdmins, type User } from "./common";
import { requireCap } from "./guards";
import { issueAgreement } from "./agreements";

const email = z.string().trim().toLowerCase().email("Enter a valid email address");
const name = z.string().trim().min(2, "Enter a full name");

async function emailTaken(kind: User["kind"], e: string) {
  const r = await db.select({ id: schema.users.id }).from(schema.users)
    .where(and(eq(schema.users.kind, kind), sql`lower(${schema.users.email}) = ${e}`));
  return r.length > 0;
}
function pw(p: string, p2?: string) {
  const prob = passwordProblem(p);
  if (prob) fail(prob);
  if (p2 !== undefined && p !== p2) fail("The passwords don't match");
}

/* ---------- Owners ---------- */
/** Sign-up step 2: check NIN and BVN against the national registers before the account is created. */
export async function checkOwnerIdentity(input: { name: string; nin: string; bvn: string }) {
  const n = name.parse(input.name);
  const [nin, bvn] = await Promise.all([services.identity.verifyNin(input.nin.trim(), n), services.identity.verifyBvn(input.bvn.trim(), n)]);
  return { nin: nin.ok ? "Verified" : "Failed: " + nin.reason, bvn: bvn.ok ? "Verified" : "Failed: " + bvn.reason };
}

export async function registerOwner(input: { name: string; email: string; phone: string; password: string; nin: string; bvn: string; country?: string; consent?: boolean }) {
  if (input.consent === false) fail("Please accept the privacy notice to continue.");
  const n = name.parse(input.name), e = email.parse(input.email);
  pw(input.password);
  if (await emailTaken("owner", e)) fail("An account with this email already exists. Sign in or reset your password.");
  const nin = await services.identity.verifyNin(input.nin.trim(), n);
  if (!nin.ok) fail("NIN check failed: " + nin.reason);
  const bvn = await services.identity.verifyBvn(input.bvn.trim(), n);
  if (!bvn.ok) fail("BVN check failed: " + bvn.reason);
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({
      kind: "owner", name: n, email: e, phone: input.phone.trim(), passwordHash: await hashPassword(input.password),
      status: "pending", ninVerified: true, bvnVerified: true,
      country: input.country?.trim() || null, privacyConsentAt: input.consent ? new Date() : null,
    }).returning();
    await audit(tx, u, "Owner registered", "NIN and BVN verified" + (input.country ? " · lives in " + input.country.trim() : "") + (input.consent ? " · privacy consent recorded" : ""));
    await notify(tx, u.id, `Welcome to SiteProof, ${n.split(" ")[0]}. Your NIN and BVN are verified. SiteProof will approve your account shortly.`);
    await notifyAdmins(tx, "super", `New owner ${n} is waiting for approval.`);
    return u;
  });
}

/** Super admin approves an owner after identity checks. */
export async function approveOwner(actor: User | null, ownerId: string) {
  const a = requireCap(actor, "kyc");
  return db.transaction(async (tx) => {
    const [u] = await tx.update(schema.users).set({ status: "active", approvedBy: a.id, approvedAt: new Date() })
      .where(and(eq(schema.users.id, ownerId), eq(schema.users.kind, "owner"), eq(schema.users.status, "pending"))).returning();
    if (!u) fail("This owner isn't waiting for approval");
    await audit(tx, a, "Owner approved", u.name);
    await notify(tx, u.id, "Your SiteProof account is approved. You can fund your first stage once your contractor has joined and the dates are agreed.");
    return u;
  });
}

/* ---------- Contractors (join by invite) ---------- */
export async function contractorJoin(input: { projectId: string; code: string; email: string; password: string; password2: string; nin: string; bank?: string; account?: string; accountName?: string }) {
  const e = email.parse(input.email);
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, input.projectId));
  if (!p || p.status !== "accepted" || !p.contractorId) fail("This invite isn't valid any more");
  const [c] = await db.select().from(schema.users).where(eq(schema.users.id, p!.contractorId!));
  if (!c || !p!.contractorInviteHash || p!.contractorInviteHash !== sha(input.code.trim())
    || !p!.contractorInviteExpiresAt || p!.contractorInviteExpiresAt.getTime() < Date.now()) fail("That invite code is wrong or has expired");
  if (c!.status !== "active") pw(input.password, input.password2);
  const bank = (input.bank ?? "").trim(), account = (input.account ?? "").replace(/\s/g, ""), accountName = (input.accountName ?? "").trim();
  const hasBank = !!(c!.payoutBank && c!.payoutAccount);
  if (!hasBank || bank || account) {
    if (!bank) fail("Choose the bank for your stage payments. It's compulsory.");
    if (!/^\d{10}$/.test(account)) fail("Enter your 10-digit NUBAN account number. It's compulsory.");
    if (accountName.length < 2) fail("Enter the account name exactly as your bank shows it.");
  }
  const nin = await services.identity.verifyNin(input.nin.trim(), c!.name);
  if (!nin.ok) fail("NIN check failed: " + nin.reason);
  if (c!.email.toLowerCase() !== e && (await emailTaken("contractor", e))) fail("That email is already used by another contractor account");
  if (c!.status === "active" && !(c!.passwordHash && (await checkPassword(input.password, c!.passwordHash))))
    fail("You already have a SiteProof contractor account. Enter its password to join this project.");
  const joined = await db.transaction(async (tx) => {
    const payout = bank && account ? { payoutBank: bank, payoutAccount: account, payoutAccountName: accountName } : {};
    const [u] = await tx.update(schema.users).set(c!.status === "active" ? { status: "active", ...payout } : {
      email: e, passwordHash: await hashPassword(input.password), status: "active", ninVerified: true, ...payout,
    }).where(eq(schema.users.id, c!.id)).returning();
    if (bank) await audit(tx, u, "Payout account added", `${bank} ····${account.slice(-4)} · ${accountName}`, p!.id);
    await tx.update(schema.projects).set({ status: "active", contractorSignedAt: new Date(), contractorInviteHash: null }).where(eq(schema.projects.id, p!.id));
    await audit(tx, u, "Contractor joined and signed the milestone agreement", p!.code, p!.id);
    await notify(tx, p!.ownerId, `${u.name} joined and signed the milestone agreement for ${p!.name}.`);
    await notify(tx, u.id, p!.paymentModel === "advance"
      ? `Welcome to SiteProof. Next, propose the stages for ${p!.name}: a price, dates and the advance you need for each, for the owner to agree.`
      : `Welcome to SiteProof. Next, set the start and end dates for ${p!.name} and each stage, for the owner to approve.`);
    return u;
  });
  // All three parties have now accepted: issue the agreement PDF and email it to the owner and contractor.
  await issueAgreement(p!.id);
  return joined;
}

/* ---------- Inspectors ---------- */
const inviteSchema = z.object({
  name, email, phone: z.string().trim().min(6, "Enter a phone number"),
  inspectorType: z.string().trim().min(2, "Choose the inspector type"), corenNumber: z.string().trim().optional(),
  certName: z.string().trim().min(2, "Enter the certification name"),
  guarantorName: z.string().trim().min(2, "Enter the guarantor's name"), guarantorPhone: z.string().trim().min(6, "Enter the guarantor's phone"),
});

/** Super admin creates an inspector profile and emails a 6-digit invite code. */
export async function inviteInspector(actor: User | null, input: z.input<typeof inviteSchema>) {
  const a = requireCap(actor, "onboard");
  const d = inviteSchema.parse(input);
  if (await emailTaken("inspector", d.email)) fail("An inspector with this email already exists");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const u = await db.transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({ kind: "inspector", name: d.name, email: d.email, phone: d.phone, status: "invited" }).returning();
    await tx.insert(schema.inspectorProfiles).values({
      userId: u.id, inspectorType: d.inspectorType, corenNumber: d.corenNumber || null, certName: d.certName, guarantorName: d.guarantorName, guarantorPhone: d.guarantorPhone,
      inviteCodeHash: sha(code), inviteExpiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    await audit(tx, a, "Inspector invited", d.name);
    return u;
  });
  await services.messages.send("Email", d.email,
    `You're invited to inspect for SiteProof. Open the SiteProof inspector app, choose "Accept your invite" and enter code ${code}. It expires in 7 days.`,
    "Your SiteProof inspector invite");
  return { user: u, code };
}

const acceptSchema = z.object({
  email, code: z.string().trim(), username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{4,30}$/, "Username: 4 to 30 letters, numbers, dots or dashes"),
  password: z.string(), password2: z.string(), nin: z.string().trim(), residentialAddress: z.string().trim().min(5, "Enter your home address"),
  bankName: z.string().trim().min(2, "Enter your bank"), bankAccount: z.string().trim().regex(/^\d{10}$/, "A NUBAN account number has 10 digits"),
  agree: z.literal(true, { message: "Accept the inspector agreement to continue" }),
});

/** A credential file from the accept form. `save` stores it and returns the storage key (injected so tests and the seed can use their own storage). */
export type CredUpload = { label: string; file: { size: number } | null };
export const CRED_ID = "Government ID", CRED_CERT = "Degree or professional certificate", CRED_COREN = "COREN certificate";

/** The inspector accepts the invite: sets username and password, uploads credentials (compulsory) and submits profile details for validation. */
export async function inspectorAccept(input: z.input<typeof acceptSchema>, creds: CredUpload[], save: (c: CredUpload) => Promise<string>, photo?: CredUpload) {
  const d = acceptSchema.parse(input);
  pw(d.password, d.password2);
  const has = (l: string) => creds.some((c) => c.label === l && c.file && c.file.size > 0);
  if (!has(CRED_ID)) fail("Upload your government ID (NIN slip, passport or driver's licence). Credentials are compulsory.");
  if (!has(CRED_CERT)) fail("Upload your degree or professional certificate. Credentials are compulsory.");
  if (!photo?.file || photo.file.size === 0) fail("Take your profile photo with the app camera. It's compulsory.");
  const [u] = await db.select().from(schema.users).where(and(eq(schema.users.kind, "inspector"), sql`lower(${schema.users.email}) = ${d.email}`));
  const bad = "That invite code doesn't match. Check the email from SiteProof.";
  if (!u || u.status !== "invited") fail(bad);
  const [prof] = await db.select().from(schema.inspectorProfiles).where(eq(schema.inspectorProfiles.userId, u!.id));
  if (!prof || prof.inviteCodeHash !== sha(d.code) || !prof.inviteExpiresAt || prof.inviteExpiresAt.getTime() < Date.now()) fail(bad);
  const taken = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.username}) = ${d.username}`);
  if (taken.length) fail("That username is taken. Try another.");
  if (/coren/i.test(prof!.inspectorType) && !has(CRED_COREN)) fail("Upload your COREN certificate. It's compulsory for COREN-registered engineers.");
  const nin = await services.identity.verifyNin(d.nin, u!.name);
  if (!nin.ok) fail("NIN check failed: " + nin.reason);
  const stored: { label: string; fileKey: string }[] = [];
  for (const c of creds.filter((c) => c.file && c.file.size > 0)) {
    try { stored.push({ label: c.label, fileKey: await save(c) }); } catch (e) { fail(`${c.label}: ${e instanceof Error && /type|large/i.test(e.message) ? "upload a PDF, JPG or PNG under 50 MB" : "the upload failed, try again"}`); }
  }
  let photoKey: string;
  try { photoKey = await save(photo!); } catch { fail("Your profile photo couldn't be saved. Take it again."); }
  await db.transaction(async (tx) => {
    await tx.insert(schema.inspectorCredentials).values(stored.map((c) => ({ userId: u!.id, ...c })));
    await tx.update(schema.users).set({ username: d.username, passwordHash: await hashPassword(d.password), status: "pending", ninVerified: true })
      .where(eq(schema.users.id, u!.id));
    await tx.update(schema.inspectorProfiles).set({
      nin: d.nin, residentialAddress: d.residentialAddress, bankName: d.bankName, bankAccount: d.bankAccount,
      inviteCodeHash: null, submittedAt: new Date(), photoKey: photoKey!,
    }).where(eq(schema.inspectorProfiles.userId, u!.id));
    await audit(tx, u!, "Inspector accepted invite and submitted profile");
    await notifyAdmins(tx, "super", `${u!.name} submitted an inspector profile for validation.`);
  });
}

/** Only the Super admin validates inspectors. Sign-in works only after this. */
export async function validateInspector(actor: User | null, inspectorId: string) {
  const a = requireCap(actor, "onboard");
  const creds = await db.select({ id: schema.inspectorCredentials.id }).from(schema.inspectorCredentials).where(eq(schema.inspectorCredentials.userId, inspectorId));
  if (creds.length < 2) fail("This inspector hasn't uploaded their credentials. Credentials are compulsory before validation.");
  return db.transaction(async (tx) => {
    const [u] = await tx.update(schema.users).set({ status: "active", approvedBy: a.id, approvedAt: new Date() })
      .where(and(eq(schema.users.id, inspectorId), eq(schema.users.kind, "inspector"), eq(schema.users.status, "pending"))).returning();
    if (!u) fail("This inspector isn't waiting for validation");
    await audit(tx, a, "Inspector validated", u.name);
    await notify(tx, u.id, `Your SiteProof inspector account is approved. Sign in to the app with your username ${u.username}.`, ["Push", "Email"]);
    return u;
  });
}

/* ---------- Admins (Control) ---------- */
export async function createAdmin(actor: User | null, input: { name: string; email: string; role: AdminRole }) {
  const a = requireCap(actor, "admins");
  const n = name.parse(input.name), e = email.parse(input.email);
  if (!ADMIN_ROLES[input.role]) fail("Choose a role");
  if (await emailTaken("admin", e)) fail("An admin with this email already exists");
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({ kind: "admin", adminRole: input.role, name: n, email: e, status: "active" }).returning();
    await audit(tx, a, "Admin created", `${n} · ${ADMIN_ROLES[input.role].title}`);
    return u;
  });
}

async function superCount(excludeId: string) {
  const r = await db.select({ id: schema.users.id }).from(schema.users).where(and(
    eq(schema.users.kind, "admin"), eq(schema.users.adminRole, "super"), eq(schema.users.status, "active"), ne(schema.users.id, excludeId)));
  return r.length;
}

export async function setAdminRole(actor: User | null, adminId: string, role: AdminRole) {
  const a = requireCap(actor, "admins");
  if (adminId === a.id) fail("You can't change your own role");
  const [t] = await db.select().from(schema.users).where(and(eq(schema.users.id, adminId), eq(schema.users.kind, "admin")));
  if (!t) fail("Admin not found");
  if (t!.adminRole === "super" && role !== "super" && (await superCount(t!.id)) === 0) fail("There must always be one active Super admin");
  await db.update(schema.users).set({ adminRole: role }).where(eq(schema.users.id, adminId));
  await audit(db, a, "Admin role changed", `${t!.name}: ${ADMIN_ROLES[t!.adminRole!].title} → ${ADMIN_ROLES[role].title}`);
}

export async function setAdminDisabled(actor: User | null, adminId: string, disabled: boolean) {
  const a = requireCap(actor, "admins");
  if (adminId === a.id) fail("You can't disable your own account");
  const [t] = await db.select().from(schema.users).where(and(eq(schema.users.id, adminId), eq(schema.users.kind, "admin")));
  if (!t) fail("Admin not found");
  if (disabled && t!.adminRole === "super" && (await superCount(t!.id)) === 0) fail("There must always be one active Super admin");
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ status: disabled ? "disabled" : "active" }).where(eq(schema.users.id, adminId));
    if (disabled) await tx.delete(schema.sessions).where(eq(schema.sessions.userId, adminId));
    await audit(tx, a, disabled ? "Admin disabled" : "Admin re-enabled", t!.name);
  });
}
