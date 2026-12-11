import { sql } from "drizzle-orm";
import {
  bigint, bigserial, boolean, check, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

/* All money is stored in minor units (kobo for NGN, pence for GBP). SiteProof never holds escrow money:
   "fund" and "release" payments are instructions to, and confirmations from, the licensed escrow partner. */

export const userKind = pgEnum("user_kind", ["owner", "contractor", "inspector", "admin"]);
export const adminRole = pgEnum("admin_role", ["super", "project", "finance"]);
export const userStatus = pgEnum("user_status", ["invited", "pending", "active", "disabled"]);
export const projectStatus = pgEnum("project_status", ["submitted", "accepted", "active", "complete", "rejected"]);
export const scheduleStatus = pgEnum("schedule_status", ["draft", "submitted", "changes", "approved"]);
export const stageStatus = pgEnum("stage_status", [
  "unfunded", "funding", "advance", "funded", "requested", "inspecting", "review", "report", "approved", "paid", "disputed", "reinspect", "decision", "hold",
]);
export const inspectionKind = pgEnum("inspection_kind", ["standard", "spot", "reinspect", "owner_spot"]);
export const inspectionStatus = pgEnum("inspection_status", ["assigned", "submitted", "published", "aborted"]);
export const paymentKind = pgEnum("payment_kind", ["fund", "advance", "release", "payout"]);
export const paymentStatus = pgEnum("payment_status", ["pending", "verified", "confirmed", "rejected"]);
export const currency = pgEnum("currency", ["NGN", "GBP"]);
export const feeKind = pgEnum("fee_kind", ["setup", "inspection", "spot", "reinspect", "escrow"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });
const money = (name: string) => bigint(name, { mode: "number" });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: userKind("kind").notNull(),
  adminRole: adminRole("admin_role"),
  status: userStatus("status").notNull().default("pending"),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  // Owners: the country they live in, and when they accepted the privacy notice at sign-up.
  country: text("country"),
  // When the WhatsApp number was confirmed with a code at sign-up.
  phoneVerifiedAt: ts("phone_verified_at"),
  privacyConsentAt: ts("privacy_consent_at"),
  company: text("company"),
  username: text("username"),
  passwordHash: text("password_hash"),
  ninVerified: boolean("nin_verified").notNull().default(false),
  bvnVerified: boolean("bvn_verified").notNull().default(false),
  approvedBy: uuid("approved_by"),
  approvedAt: ts("approved_at"),
  lastSignInAt: ts("last_sign_in_at"),
  // Sign-in security: locks after 3 wrong passwords for 10 minutes; a Super admin can also lock until unlocked.
  failedSignIns: integer("failed_sign_ins").notNull().default(0),
  lockedUntil: ts("locked_until"),
  lockedByAdmin: boolean("locked_by_admin").notNull().default(false),
  // Contractors: account the escrow partner pays approved stages into (compulsory when joining).
  payoutBank: text("payout_bank"),
  payoutAccount: text("payout_account"),
  payoutAccountName: text("payout_account_name"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("users_email_kind").on(sql`lower(${t.email})`, t.kind),
  uniqueIndex("users_username").on(sql`lower(${t.username})`),
  check("admin_role_only_for_admins", sql`(${t.kind} = 'admin') = (${t.adminRole} is not null)`),
]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha-256 of the token; the token itself only lives in the cookie
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  idleSeconds: integer("idle_seconds"), // inspectors: the Super admin's setting, 300 by default
}, (t) => [index("sessions_user").on(t.userId)]);

export const passwordResets = pgTable("password_resets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  tries: integer("tries").notNull().default(0),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* Sign-in second step (owners, contractors, admins): a 6-digit code emailed after the password is right. The pending token lives in a short cookie. */
export const loginCodes = pgTable("login_codes", {
  id: text("id").primaryKey(), // sha-256 of the pending token
  // Empty for a decoy: while an account is slowed down after wrong passwords (or doesn't exist), every password leads to
  // the code page so a guesser can't tell a right password from a wrong one. Only a right password gets a real code.
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  tries: integer("tries").notNull().default(0),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* Guessing limits: counts per device or network (a hash of the IP address) and per account, phone or email, per time window. */
export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(), // sha-256 of bucket + key
  count: integer("count").notNull().default(0),
  resetAt: ts("reset_at").notNull(),
});

/* Owner sign-up: a 6-digit code sent to the WhatsApp number proves the number is on WhatsApp and belongs to the owner.
   The check token lives in the sign-up form; the account can only be created with a verified check for the same number. */
export const phoneChecks = pgTable("phone_checks", {
  id: text("id").primaryKey(), // sha-256 of the check token
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  tries: integer("tries").notNull().default(0),
  verifiedAt: ts("verified_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* "Apply to inspect" from the public website. A Super admin uses one to fill the inspector invite form. */
export const inspectorApplications = pgTable("inspector_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  background: text("background").notNull(),
  zone: text("zone").notNull(),
  coren: text("coren"), // certification number (optional)
  certName: text("cert_name"),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* Private inspector details. Only the Super admin can read these (address, bank, guarantor, NIN, credentials). */
export const inspectorProfiles = pgTable("inspector_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  inspectorType: text("inspector_type").notNull(),
  corenNumber: text("coren_number"), // certification number (optional)
  certName: text("cert_name"), // certification name (required for new invites)
  residentialAddress: text("residential_address"),
  bankName: text("bank_name"),
  bankAccount: text("bank_account"),
  guarantorName: text("guarantor_name"),
  guarantorPhone: text("guarantor_phone"),
  nin: text("nin"),
  inviteCodeHash: text("invite_code_hash"),
  inviteExpiresAt: ts("invite_expires_at"),
  inviteTries: integer("invite_tries").notNull().default(0), // wrong invite codes; the 3rd cancels the code
  submittedAt: ts("submitted_at"),
  photoKey: text("photo_key"), // profile photo taken with the app camera during onboarding
});

export const inspectorCredentials = pgTable("inspector_credentials", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  fileKey: text("file_key").notNull(),
  uploadedAt: ts("uploaded_at").notNull().defaultNow(),
});

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  contractorId: uuid("contractor_id").references(() => users.id),
  contractorInviteName: text("contractor_invite_name"),
  contractorInvitePhone: text("contractor_invite_phone"),
  contractorInviteEmail: text("contractor_invite_email"),
  contractorInviteHash: text("contractor_invite_hash"),
  contractorInviteExpiresAt: ts("contractor_invite_expires_at"),
  // The emailed Join link carries a long random token, so the contractor normally never types the code.
  contractorInviteTokenHash: text("contractor_invite_token_hash"),
  contractorInviteTries: integer("contractor_invite_tries").notNull().default(0), // wrong invite codes; the 3rd cancels the code
  plan: text("plan").notNull(),
  // Extra milestones paid for on top of the plan's allowance (Starter 5, Standard 10). A plan covers this one project only.
  extraMilestones: integer("extra_milestones").notNull().default(0),
  escrow: boolean("escrow").notNull().default(true),
  // How the contractor is paid. "escrow": the owner sets the stages and each is paid after it passes inspection.
  // "advance": the contractor proposes the stages, prices, dates and an advance % per stage, and the owner agrees them.
  paymentModel: text("payment_model").notNull().default("escrow"),
  status: projectStatus("status").notNull().default("submitted"),
  acceptedBy: uuid("accepted_by").references(() => users.id),
  acceptedAt: ts("accepted_at"),
  // The plan setup fee must be confirmed by a Finance (or Super) admin before the project can be accepted.
  setupFeeConfirmedBy: uuid("setup_fee_confirmed_by").references(() => users.id),
  setupFeeConfirmedAt: ts("setup_fee_confirmed_at"),
  ownerSignedAt: ts("owner_signed_at"),
  contractorSignedAt: ts("contractor_signed_at"),
  scheduleStatus: scheduleStatus("schedule_status").notNull().default("draft"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  scheduleNote: text("schedule_note"),
  scheduleSubmittedAt: ts("schedule_submitted_at"),
  scheduleApprovedAt: ts("schedule_approved_at"),
  // Prices and geo-tag radius frozen when the project was created. A Super admin price change applies to new projects only.
  setupKobo: money("setup_kobo"),
  perInspectionKobo: money("per_inspection_kobo"),
  geoRadiusM: integer("geo_radius_m").notNull().default(50),
  // Work paused by a Project or Super admin at the owner's request, until spot-check issues are fixed.
  pausedAt: ts("paused_at"),
  pausedBy: uuid("paused_by").references(() => users.id),
  pauseSpotId: uuid("pause_spot_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("projects_owner").on(t.ownerId), index("projects_contractor").on(t.contractorId)]);

export const stages = pgTable("stages", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  name: text("name").notNull(),
  completeMeans: text("complete_means").notNull(),
  amount: money("amount").notNull(), // kobo
  // Advance plan: share of the stage paid to the contractor once it is funded (0 to ADVANCE_MAX). The rest is paid after inspection.
  advancePct: integer("advance_pct").notNull().default(0),
  status: stageStatus("status").notNull().default("unfunded"),
  plannedStart: date("planned_start"),
  plannedEnd: date("planned_end"),
  dueNotified: text("due_notified"), // "soon" | "over": last due-date alert sent
  decisionNote: text("decision_note"),
}, (t) => [uniqueIndex("stages_project_idx").on(t.projectId, t.idx), check("advance_pct_range", sql`${t.advancePct} between 0 and 60`)]);

export const inspections = pgTable("inspections", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id),
  stageId: uuid("stage_id").notNull().references(() => stages.id),
  inspectorId: uuid("inspector_id").notNull().references(() => users.id),
  kind: inspectionKind("kind").notNull().default("standard"),
  status: inspectionStatus("status").notNull().default("assigned"),
  assignedAt: ts("assigned_at").notNull().defaultNow(),
  deadline: ts("deadline").notNull(),
  submittedAt: ts("submitted_at"),
  verdict: text("verdict"), // "pass" | "fail"
  notes: text("notes"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  publishedBy: uuid("published_by").references(() => users.id),
  spotId: uuid("spot_id"), // owner-requested spot-check this visit belongs to
  publishedAt: ts("published_at"),
});

export const inspectionMedia = pgTable("inspection_media", {
  id: uuid("id").primaryKey().defaultRandom(),
  inspectionId: uuid("inspection_id").notNull().references(() => inspections.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // photo | video
  fileKey: text("file_key").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  takenAt: ts("taken_at").notNull(),
});

/* Advance plan: each round of stages the contractor proposes, and the owner's answer.
   Stages are kobo amounts. Notes are the owner's per-stage requests, keyed by the stage's position in that round. */
export type ProposedStage = { name: string; completeMeans: string; amount: number; advancePct: number; start: string; end: string };
export const stageProposals = pgTable("stage_proposals", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  round: integer("round").notNull(),
  stages: jsonb("stages").$type<ProposedStage[]>().notNull(),
  submittedBy: uuid("submitted_by").notNull().references(() => users.id),
  submittedAt: ts("submitted_at").notNull().defaultNow(),
  decision: text("decision"), // null while with the owner | "changes" | "accepted"
  notes: jsonb("notes").$type<Record<string, string>>(),
  generalNote: text("general_note"),
  reviewedAt: ts("reviewed_at"),
}, (t) => [uniqueIndex("stage_proposals_round").on(t.projectId, t.round)]);

/* Four-eyes control on money going out (advances, releases, inspector payouts): a Project admin verifies, a different admin
   (Finance or Super) confirms. Money coming in (escrow funding) is verified in one step by a Finance or Super admin. */
export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: paymentKind("kind").notNull(),
  projectId: uuid("project_id").notNull().references(() => projects.id),
  stageId: uuid("stage_id").references(() => stages.id),
  inspectionId: uuid("inspection_id").references(() => inspections.id),
  payeeId: uuid("payee_id").references(() => users.id),
  amount: money("amount").notNull(),
  currency: currency("currency").notNull().default("NGN"),
  status: paymentStatus("status").notNull().default("pending"),
  externalRef: text("external_ref"),
  verifiedBy: uuid("verified_by").references(() => users.id),
  verifiedAt: ts("verified_at"),
  confirmedBy: uuid("confirmed_by").references(() => users.id),
  confirmedAt: ts("confirmed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  check("four_eyes", sql`${t.kind} = 'fund' or ${t.confirmedBy} is null or ${t.confirmedBy} <> ${t.verifiedBy}`),
  check("confirm_after_verify", sql`${t.confirmedBy} is null or ${t.verifiedBy} is not null`),
]);

/* SiteProof's own charges. For escrow handling, marginAmount is SiteProof's share; the rest passes to the partner.
   Rates are frozen on each row when it is charged. */
export const fees = pgTable("fees", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id),
  kind: feeKind("kind").notNull(),
  label: text("label").notNull(),
  amount: money("amount").notNull(),
  currency: currency("currency").notNull(),
  marginAmount: money("margin_amount"),
  cardCost: money("card_cost"),
  ref: text("ref"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* Spot-checks the owner asks and pays for. The contractor isn't told unless the owner sends them issues to fix.
   status: paid -> assigned -> review -> report -> clear | fixing -> closed */
export const spotChecks = pgTable("spot_checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  stageId: uuid("stage_id").notNull().references(() => stages.id),
  requestedBy: uuid("requested_by").notNull().references(() => users.id),
  description: text("description").notNull(),
  amount: money("amount").notNull(),
  ref: text("ref"),
  status: text("status").notNull().default("paid"),
  issues: text("issues"),
  issuesAt: ts("issues_at"),
  closureNote: text("closure_note"),
  closedAt: ts("closed_at"),
  pauseRequestedAt: ts("pause_requested_at"),
  resumedAt: ts("resumed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("spot_checks_project").on(t.projectId)]);

/* Settings the Super admin changes from the admin portal (plan pricing, geo-tag radius for new projects). */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  stageId: uuid("stage_id").notNull().references(() => stages.id),
  raisedBy: uuid("raised_by").notNull().references(() => users.id),
  reason: text("reason").notNull(),
  decision: text("decision"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: ts("decided_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title"), // short headline (src/lib/notices); older alerts have none
  text: text("text").notNull(),
  channels: text("channels").array().notNull(),
  href: text("href"), // where the alert opens in the app (the notice's button), if it has one
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("notifications_user").on(t.userId, t.createdAt)]);

/* Append-only: UPDATE and DELETE are blocked by a trigger (see migration 0001). */
export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: ts("at").notNull().defaultNow(),
  actorId: uuid("actor_id"),
  actorLabel: text("actor_label").notNull(),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  projectId: uuid("project_id"),
});

/* Reporting rates (exchange rate, unit costs). Read-only in the app for now. */
export const rates = pgTable("rates", {
  key: text("key").primaryKey(),
  value: doublePrecision("value").notNull(),
  updatedBy: uuid("updated_by"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/* Copy of every email and message sent through the mock providers, so they can be read in development. */
export const outbox = pgTable("outbox", {
  id: uuid("id").primaryKey().defaultRandom(),
  channel: text("channel").notNull(), // Email | WhatsApp | SMS | Push
  to: text("to").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  html: text("html"), // the branded HTML version of an email (src/lib/notices/render.ts)
  attachments: text("attachments").array(), // file names attached (the real provider sends the files)
  /* Delivery: logged (mock provider, nothing leaves the server) | sent | failed | blocked (not on EMAIL_ALLOWLIST) */
  status: text("status").notNull().default("logged"),
  providerId: text("provider_id"), // the SMTP message id
  error: text("error"),
  sentAt: ts("sent_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* Uploaded files kept in the database (used on hosts without a writable disk, e.g. Vercel). Swap for S3/R2 at scale. */
export const uploads = pgTable("uploads", {
  key: text("key").primaryKey(),
  mime: text("mime").notNull(),
  data: text("data"), // base64; null once the file lives only in Google Drive
  driveId: text("drive_id"), // Google Drive file id, set when the app copy was removed
  size: integer("size"), // bytes, recorded when the app copy was removed
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* Project agreements. Version 1 is issued when all three parties have accepted (contractor joins an accepted project);
   a new version is issued whenever the agreed terms change (stages, prices, dates, advances). Each version keeps the
   exact terms it was issued with, so its PDF can be rebuilt byte for byte at any time. Emailed to owner and contractor. */
export const agreements = pgTable("agreements", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  reason: text("reason").notNull(),
  terms: jsonb("terms").notNull(),
  termsKey: text("terms_key").notNull(), // what the parties agreed (compared to spot changes)
  hash: text("hash").notNull(), // sha-256 of the terms, printed on the PDF
  emailedTo: text("emailed_to").array().notNull().default(sql`'{}'::text[]`),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("agreements_project_version").on(t.projectId, t.version)]);

/* External archive for project files (Google Drive). One row, set by the Super admin. */
export const storageSettings = pgTable("storage_settings", {
  id: text("id").primaryKey().default("main"),
  provider: text("provider").notNull().default("none"), // none | gdrive
  account: text("account"),
  space: text("space").notNull().default("shared"), // shared | my
  spaceName: text("space_name").notNull().default("SiteProof Records"),
  root: text("root").notNull().default("SiteProof Projects"),
  pattern: text("pattern").notNull().default("code-name"), // code-name | code
  folders: text("folders").array().notNull().default(sql`'{agreements,reports,photos,payments}'::text[]`),
  autoCopy: boolean("auto_copy").notNull().default(true),
  shareWithParties: boolean("share_with_parties").notNull().default(false),
  offload: boolean("offload").notNull().default(true), // free up app storage: keep uploads only in Drive once copied
  connectedBy: uuid("connected_by").references(() => users.id),
  connectedAt: ts("connected_at"),
  lastSyncAt: ts("last_sync_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/* Files copied to the external archive (one row per file, so nothing is copied twice). */
export const archiveFiles = pgTable("archive_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  itemKey: text("item_key").notNull(),
  folder: text("folder").notNull(),
  name: text("name").notNull(),
  externalRef: text("external_ref"),
  copiedAt: ts("copied_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("archive_files_item").on(t.itemKey)]);

/* Support tickets: cases raised in the app by an owner, contractor or inspector, or logged by an admin from another channel. */
export const ticketChannel = pgEnum("ticket_channel", ["platform", "email", "phone", "whatsapp", "walkin", "social", "web"]);
export const ticketPriority = pgEnum("ticket_priority", ["urgent", "high", "normal", "low"]);
export const ticketStatus = pgEnum("ticket_status", ["open", "progress", "waiting", "resolved", "closed"]);
export const tickets = pgTable("tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: bigserial("seq", { mode: "number" }).notNull(),
  channel: ticketChannel("channel").notNull(),
  category: text("category").notNull(),
  priority: ticketPriority("priority").notNull().default("normal"),
  status: ticketStatus("status").notNull().default("open"),
  // "owner" | "contractor" | "inspector" for SiteProof accounts, "external" for someone without one.
  requesterKind: text("requester_kind").notNull(),
  requesterId: uuid("requester_id").references(() => users.id),
  requesterName: text("requester_name").notNull(),
  requesterContact: text("requester_contact"),
  // Website visitors give an email (kept in requester_contact, lowercased) and may add a phone number.
  requesterPhone: text("requester_phone"),
  projectId: uuid("project_id").references(() => projects.id),
  subject: text("subject").notNull(),
  assigneeId: uuid("assignee_id").references(() => users.id),
  loggedBy: uuid("logged_by").references(() => users.id),
  firstResponseAt: ts("first_response_at"),
  resolvedAt: ts("resolved_at"),
  closedAt: ts("closed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("tickets_seq").on(t.seq), index("tickets_requester").on(t.requesterId), index("tickets_status").on(t.status), index("tickets_contact").on(t.requesterContact)]);
export const ticketMessages = pgTable("ticket_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: bigserial("seq", { mode: "number" }).notNull(), // keeps messages written in one transaction in order
  ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id),
  authorLabel: text("author_label").notNull(),
  // "public" (seen by the requester), "internal" (admins only) or "system" (status changes).
  kind: text("kind").notNull(),
  fromRequester: boolean("from_requester").notNull().default(false),
  via: text("via"),
  body: text("body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("ticket_messages_ticket").on(t.ticketId)]);
