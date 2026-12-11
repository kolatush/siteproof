import { randomInt } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { checkNewPassword, checkPassword, hashPassword, sha } from "@/lib/auth";
import { fail } from "@/lib/errors";
import { services } from "@/lib/services";
import { N } from "@/lib/notices/catalog";
import { deliverNotice, emailNotice } from "@/lib/notices/send";
import { ADMIN_ROLES, type AdminRole } from "@/lib/rbac";
import { audit, notify, notifyAdmins, type User } from "./common";
import { requireCap } from "./guards";
import { countryByName, isIntlNumber } from "@/lib/countries";
import { issueAgreement } from "./agreements";
import { F, seal } from "@/lib/crypto";
import { INVITE_CODE_TRIES } from "@/lib/config";
import { inviteTokenOk, tryContractorCode } from "./projects";

const email = z.string().trim().toLowerCase().email("Enter a valid email address");
const name = z.string().trim().min(2, "Enter a full name");

async function emailTaken(kind: User["kind"], e: string) {
  const r = await db.select({ id: schema.users.id }).from(schema.users)
    .where(and(eq(schema.users.kind, kind), sql`lower(${schema.users.email}) = ${e}`));
  return r.length > 0;
}
async function pw(p: string, p2?: string) {
  if (p2 !== undefined && p !== p2) fail("The passwords don't match");
  await checkNewPassword(p);
}

/** What sign-up says when the email already has an account: the same as a new sign-up would, so the form can't be used
 *  to find out who has an account. The account's owner gets an email about it instead. */
export const SIGNUP_CHECK_EMAIL = "Check your email to continue.";

/* ---------- Owners ---------- */
/** Sign-up step 2: check NIN and BVN against the national registers before the account is created. */
export async function checkOwnerIdentity(input: { name: string; nin: string; bvn: string }) {
  const n = name.parse(input.name);
  const [nin, bvn] = await Promise.all([services.identity.verifyNin(input.nin.trim(), n), services.identity.verifyBvn(input.bvn.trim(), n)]);
  return { nin: nin.ok ? "Verified" : "Failed: " + nin.reason, bvn: bvn.ok ? "Verified" : "Failed: " + bvn.reason };
}

export async function registerOwner(input: { name: string; email: string; phone: string; password: string; nin: string; bvn: string; country: string; consent?: boolean; phoneVerified?: boolean }) {
  if (input.consent === false) fail("Please accept the privacy notice to continue.");
  const n = name.parse(input.name), e = email.parse(input.email);
  const country = countryByName((input.country ?? "").trim())!; // checked on the next line
  if (!country) fail("Choose the country you live in.");
  const phone = input.phone.replace(/[\s\-().]/g, "");
  if (!isIntlNumber(phone)) fail("Enter your WhatsApp number with its country code, for example +44 7700 900123.");
  await pw(input.password);
  const nin = await services.identity.verifyNin(input.nin.trim(), n);
  if (!nin.ok) fail("NIN check failed: " + nin.reason);
  const bvn = await services.identity.verifyBvn(input.bvn.trim(), n);
  if (!bvn.ok) fail("BVN check failed: " + bvn.reason);
  // Checked only after the WhatsApp code and the NIN/BVN checks, so it can't be used cheaply to test emails.
  const [taken] = await db.select().from(schema.users).where(and(eq(schema.users.kind, "owner"), sql`lower(${schema.users.email}) = ${e}`));
  if (taken) {
    await emailNotice(taken, N.signupEmailUsed({ resetHref: "/reset/owner" }));
    await audit(db, null, "Sign-up tried with an email that has an account", e);
    fail(SIGNUP_CHECK_EMAIL);
  }
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({
      kind: "owner", name: n, email: e, phone, passwordHash: await hashPassword(input.password),
      status: "pending", ninVerified: true, bvnVerified: true,
      country: country.name, phoneVerifiedAt: input.phoneVerified ? new Date() : null, privacyConsentAt: input.consent ? new Date() : null,
    }).returning();
    await audit(tx, u, "Owner registered", "NIN and BVN verified" + " · lives in " + country.name + (input.phoneVerified ? " · WhatsApp number confirmed by code" : "") + (input.consent ? " · privacy consent recorded" : ""));
    await notify(tx, u.id, N.ownerWelcome());
    await notifyAdmins(tx, "super", N.adminOwnerWaiting({ name: n }));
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
    await notify(tx, u.id, N.ownerApproved());
    return u;
  });
}

/* ---------- Contractors (join by invite) ---------- */
export async function contractorJoin(input: { projectId: string; code: string; token?: string; email: string; password: string; password2: string; nin: string; bank?: string; account?: string; accountName?: string }) {
  const e = email.parse(input.email);
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, input.projectId));
  if (!p || p.status !== "accepted" || !p.contractorId) fail("This invite isn't valid any more");
  const [c] = await db.select().from(schema.users).where(eq(schema.users.id, p!.contractorId!));
  const invited = inviteTokenOk(p!, input.token ?? "") || (await tryContractorCode(p!, input.code));
  if (!c || !invited) fail("That invite code is wrong or has expired");
  if (c!.status !== "active") await pw(input.password, input.password2);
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
    const payout = bank && account ? { payoutBank: bank, payoutAccount: seal(account, F.payoutAccount), payoutAccountName: accountName } : {};
    const [u] = await tx.update(schema.users).set(c!.status === "active" ? { status: "active", ...payout } : {
      email: e, passwordHash: await hashPassword(input.password), status: "active", ninVerified: true, ...payout,
    }).where(eq(schema.users.id, c!.id)).returning();
    if (bank) await audit(tx, u, "Payout account added", `${bank} ····${account.slice(-4)} · ${accountName}`, p!.id);
    await tx.update(schema.projects).set({ status: "active", contractorSignedAt: new Date(), contractorInviteHash: null, contractorInviteTokenHash: null }).where(eq(schema.projects.id, p!.id));
    await audit(tx, u, "Contractor joined and signed the milestone agreement", p!.code, p!.id);
    await notify(tx, p!.ownerId, N.contractorJoined({ p: p!, contractor: u.name }));
    await notify(tx, u.id, N.contractorWelcome({ p: p!, advance: p!.paymentModel === "advance" }));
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
  await deliverNotice({ email: d.email, name: d.name, phone: d.phone }, N.inspectorInvite({ code, days: 7 }));
  return { user: u, code };
}

/** Super admin sends an invited inspector a new code (after the old one was cancelled by wrong tries, or expired). */
export async function resendInspectorInvite(actor: User | null, inspectorId: string) {
  const a = requireCap(actor, "onboard");
  const [u] = await db.select().from(schema.users).where(and(eq(schema.users.id, inspectorId), eq(schema.users.kind, "inspector")));
  if (!u || u.status !== "invited") fail("This inspector isn't waiting to accept an invite");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.update(schema.inspectorProfiles).set({ inviteCodeHash: sha(code), inviteTries: 0, inviteExpiresAt: new Date(Date.now() + 7 * 86_400_000) })
    .where(eq(schema.inspectorProfiles.userId, u!.id));
  await audit(db, a, "New inspector invite code sent", u!.name);
  await deliverNotice(u!, N.inspectorInvite({ code, days: 7 }));
  return { name: u!.name, code };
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
  await pw(d.password, d.password2);
  const has = (l: string) => creds.some((c) => c.label === l && c.file && c.file.size > 0);
  if (!has(CRED_ID)) fail("Upload your government ID (NIN slip, passport or driver's licence). Credentials are compulsory.");
  if (!has(CRED_CERT)) fail("Upload your degree or professional certificate. Credentials are compulsory.");
  if (!photo?.file || photo.file.size === 0) fail("Take your profile photo with the app camera. It's compulsory.");
  const [u] = await db.select().from(schema.users).where(and(eq(schema.users.kind, "inspector"), sql`lower(${schema.users.email}) = ${d.email}`));
  const bad = "That invite code doesn't match. Check the email from SiteProof.";
  if (!u || u.status !== "invited") fail(bad);
  const [prof] = await db.select().from(schema.inspectorProfiles).where(eq(schema.inspectorProfiles.userId, u!.id));
  if (!prof || !prof.inviteCodeHash || !prof.inviteExpiresAt || prof.inviteExpiresAt.getTime() < Date.now()) fail(bad);
  if (prof!.inviteCodeHash !== sha(d.code)) {
    // Count the wrong code. The third cancels it and alerts the Super admin, who can send a new one.
    const [np] = await db.update(schema.inspectorProfiles).set({ inviteTries: sql`${schema.inspectorProfiles.inviteTries} + 1` })
      .where(eq(schema.inspectorProfiles.userId, u!.id)).returning();
    if (np.inviteTries >= INVITE_CODE_TRIES) {
      await db.update(schema.inspectorProfiles).set({ inviteCodeHash: null }).where(eq(schema.inspectorProfiles.userId, u!.id));
      await audit(db, null, "Inspector invite code cancelled", `${u!.name} · ${np.inviteTries} wrong codes`);
      await notifyAdmins(db, "super", N.adminInviteCancelled({ who: u!.name, what: `inspector ${u!.name}`, tries: np.inviteTries, href: `/admin/inspectors/${u!.id}` }));
    }
    fail(bad);
  }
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
      nin: seal(d.nin, F.nin), residentialAddress: d.residentialAddress, bankName: d.bankName, bankAccount: seal(d.bankAccount, F.inspectorBank),
      inviteCodeHash: null, submittedAt: new Date(), photoKey: photoKey!,
    }).where(eq(schema.inspectorProfiles.userId, u!.id));
    await audit(tx, u!, "Inspector accepted invite and submitted profile");
    await notifyAdmins(tx, "super", N.adminInspectorProfile({ name: u!.name }));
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
    await notify(tx, u.id, N.inspectorApproved({ username: u.username ?? "" }), ["Push", "Email"]);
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
