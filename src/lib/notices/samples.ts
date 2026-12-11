/* Example data for every notification in catalog.ts, for the preview gallery (/demo/notifications and the prototype).
   Typed against the catalog, so adding a notification without a sample is a type error. */
import { N, type NoticeKey } from "./catalog";
import type { Notice } from "./render";

type Ch = "Email" | "WhatsApp" | "Push" | "In-app";
export type Sample = { key: NoticeKey; group: string; who: string; when: string; channels: Ch[]; notice: Notice };

const p = { id: "demo", code: "SP-LAG-0042", name: "Lekki duplex" };
const s = { no: 2, name: "Ground floor slab" };
const T = { no: "TKT-0007", subject: "Receipt for setup fee" };
const STD: Ch[] = ["In-app", "WhatsApp", "Email"], ADM: Ch[] = ["In-app", "Email"], ALL: Ch[] = ["In-app", "Push", "WhatsApp", "Email"];

const rows: { [K in NoticeKey]: [group: string, who: string, when: string, channels: Ch[], notice: Notice, greet?: string] } = {
  signinCode: ["Sign-in and security", "Owner, contractor, admin", "After the password, every sign-in", ["Email"], N.signinCode({ code: "482913", minutes: 2 }), "Adaeze"],
  whatsappCode: ["Sign-in and security", "New owner", "Owner confirms their WhatsApp number at sign-up", ["WhatsApp"], N.whatsappCode({ code: "305718", minutes: 10 })],
  accountLocked: ["Sign-in and security", "Anyone", "After 3 wrong passwords", ["Email"], N.accountLocked({ attempts: 3, until: "14:35", resetHref: "/reset/owner", codeStep: true }), "Adaeze"],
  adminSignInFailures: ["Sign-in and security", "Super admin", "5 wrong passwords on an admin account", ADM, N.adminSignInFailures({ name: "Tayo Adebayo", email: "tayo@siteproofsolutions.com", attempts: 5 }), "Ngozi"],
  signupEmailUsed: ["Sign-in and security", "Owner", "Someone signs up with an email that has an account", ["Email"], N.signupEmailUsed({ resetHref: "/reset/owner" }), "Adaeze"],
  adminInviteCancelled: ["Sign-in and security", "Super admin", "3 wrong invite codes", ADM, N.adminInviteCancelled({ who: "Emeka Obi", what: "project SP-1042", tries: 3, href: "/admin/projects/example" }), "Ngozi"],
  resetLink: ["Sign-in and security", "Anyone", "Forgot password", ["Email"], N.resetLink({ url: "/reset/new?t=example", minutes: 30 }), "Adaeze"],
  passwordChanged: ["Sign-in and security", "Anyone", "Password changed", ["Email"], N.passwordChanged({ fromProfile: true, resetHref: "/reset/owner" }), "Adaeze"],
  inspectorInvite: ["Sign-in and security", "New inspector", "Super admin invites an inspector", ["Email"], N.inspectorInvite({ code: "730215", days: 7 }), "Seyi"],

  ownerWelcome: ["Accounts", "Owner", "Signs up, NIN and BVN pass", STD, N.ownerWelcome(), "Adaeze"],
  ownerApproved: ["Accounts", "Owner", "Super admin approves the owner", STD, N.ownerApproved(), "Adaeze"],
  inspectorApproved: ["Accounts", "Inspector", "Super admin validates the inspector", ["In-app", "Push", "Email"], N.inspectorApproved({ username: "seyi.ade" }), "Seyi"],
  adminOwnerWaiting: ["Accounts", "Super admin", "New owner signs up", ADM, N.adminOwnerWaiting({ name: "Adaeze Okafor" }), "Kola"],
  adminInspectorProfile: ["Accounts", "Super admin", "Inspector submits a profile", ADM, N.adminInspectorProfile({ name: "Engr. Seyi Ade" }), "Kola"],

  projectSubmitted: ["Projects and dates", "Owner", "Owner submits a project", STD, N.projectSubmitted({ p, contractor: "Emeka Builders", advance: false }), "Adaeze"],
  adminSetupFee: ["Projects and dates", "Finance admin", "Owner submits a project", ADM, N.adminSetupFee({ p, plan: "Standard", advance: false }), "Kola"],
  adminProjectToAccept: ["Projects and dates", "Super admin", "Owner submits a project", ADM, N.adminProjectToAccept({ p }), "Kola"],
  adminFeeConfirmed: ["Projects and dates", "Super admin", "Finance confirms the setup fee", ADM, N.adminFeeConfirmed({ p }), "Kola"],
  projectAccepted: ["Projects and dates", "Owner", "SiteProof accepts the project", STD, N.projectAccepted({ p, contractor: "Emeka Builders", advance: false }), "Adaeze"],
  contractorInvite: ["Projects and dates", "Contractor", "SiteProof accepts the project", ["WhatsApp", "Email"], N.contractorInvite({ p, code: "615204", link: "/join/demo", advance: false, days: 14 }), "Emeka"],
  projectDeclined: ["Projects and dates", "Owner", "SiteProof can't accept the project", STD, N.projectDeclined({ p, reason: "The site address doesn't match the land documents." }), "Adaeze"],
  contractorJoined: ["Projects and dates", "Owner", "Contractor joins and signs", STD, N.contractorJoined({ p, contractor: "Emeka Builders" }), "Adaeze"],
  contractorWelcome: ["Projects and dates", "Contractor", "Contractor joins and signs", STD, N.contractorWelcome({ p, advance: false }), "Emeka"],
  datesProposed: ["Projects and dates", "Owner", "Contractor sets the dates", STD, N.datesProposed({ p, contractor: "Emeka Builders", start: "12 Jan 2027", end: "30 Sep 2027" }), "Adaeze"],
  datesApproved: ["Projects and dates", "Contractor", "Owner approves the dates", ["In-app", "WhatsApp"], N.datesApproved({ p, owner: "Adaeze Okafor", due: "30 Sep 2027" }), "Emeka"],
  datesChanges: ["Projects and dates", "Contractor", "Owner asks for date changes", STD, N.datesChanges({ p, owner: "Adaeze Okafor", note: "Please allow two more weeks for the roof in the rainy season." }), "Emeka"],

  stagesProposed: ["Agreed advance plan", "Owner", "Contractor proposes stages", STD, N.stagesProposed({ p, contractor: "Emeka Builders", revised: false, count: 6, total: 4_850_000_000, start: "12 Jan 2027", end: "30 Sep 2027" }), "Adaeze"],
  stagesChanges: ["Agreed advance plan", "Contractor", "Owner asks for stage changes", STD, N.stagesChanges({ p, owner: "Adaeze Okafor", detail: "notes on stage 3 · Lower the advance on roofing to 40%." }), "Emeka"],
  stagesAgreedContractor: ["Agreed advance plan", "Contractor", "Owner agrees the stages", ["In-app", "WhatsApp", "Email"], N.stagesAgreedContractor({ p, owner: "Adaeze Okafor" }), "Emeka"],
  stagesAgreedOwner: ["Agreed advance plan", "Owner", "Owner agrees the stages", ["In-app", "Email"], N.stagesAgreedOwner({ p }), "Adaeze"],

  adminFundingToVerify: ["Payments", "Finance admin", "Owner funds a stage", ADM, N.adminFundingToVerify({ p, s, amount: 750_000_000 }), "Kola"],
  adminPaymentToConfirm: ["Payments", "Finance admin", "Project admin verifies a payment", ADM, N.adminPaymentToConfirm({ p, kind: "release", amount: 750_000_000 }), "Kola"],
  adminAdvanceToVerify: ["Payments", "Project admin", "Stage funded (advance plan)", ADM, N.adminAdvanceToVerify({ p, s, pct: 40, amount: 300_000_000 }), "Kola"],
  stageFundedContractor: ["Payments", "Contractor", "Escrow funding confirmed", ALL, N.stageFundedContractor({ p, s, held: 750_000_000 }), "Emeka"],
  stageFundedOwner: ["Payments", "Owner", "Escrow funding confirmed", STD, N.stageFundedOwner({ p, s }), "Adaeze"],
  advancePaidContractor: ["Payments", "Contractor", "Advance release confirmed", ALL, N.advancePaidContractor({ p, s, pct: 40, amount: 300_000_000, ref: "ESC-R-9F2A11C0" }), "Emeka"],
  advancePaidOwner: ["Payments", "Owner", "Advance release confirmed", STD, N.advancePaidOwner({ p, s, amount: 300_000_000 }), "Adaeze"],
  stagePaidContractor: ["Payments", "Contractor", "Stage release confirmed", ["In-app", "WhatsApp"], N.stagePaidContractor({ p, s, ref: "ESC-R-4C81D2E7" }), "Emeka"],
  stagePaidOwner: ["Payments", "Owner", "Stage release confirmed", STD, N.stagePaidOwner({ p, s }), "Adaeze"],
  inspectorPaid: ["Payments", "Inspector", "Inspector payout confirmed", ["In-app", "Push"], N.inspectorPaid({ p, amount: 4_500_000 }), "Seyi"],

  stageCompleteOwner: ["Inspections and disputes", "Owner", "Contractor requests an inspection", STD, N.stageCompleteOwner({ p, s, contractor: "Emeka Builders" }), "Adaeze"],
  adminAssignInspector: ["Inspections and disputes", "Project admin", "Contractor requests an inspection", ADM, N.adminAssignInspector({ p, s }), "Kola"],
  inspectorJob: ["Inspections and disputes", "Inspector", "Admin assigns a visit", ["In-app", "Push"], N.inspectorJob({ p, s, kind: "standard", hours: 48 }), "Seyi"],
  inspectorSpotBrief: ["Inspections and disputes", "Inspector", "Owner spot-check assigned", ["In-app", "Push"], N.inspectorSpotBrief({ what: "Check the rebar spacing on the first-floor slab." }), "Seyi"],
  inspectorRadius: ["Inspections and disputes", "Inspector", "Super admin changes the site radius", ["In-app", "Push"], N.inspectorRadius({ p, metres: 200 }), "Seyi"],
  adminReportIn: ["Inspections and disputes", "Project admin", "Inspector submits a report", ADM, N.adminReportIn({ p, s, inspector: "Engr. Seyi Ade", kind: "inspection" }), "Kola"],
  reportReadyOwner: ["Inspections and disputes", "Owner", "Report published", STD, N.reportReadyOwner({ p, s }), "Adaeze"],
  adminReleaseToVerify: ["Inspections and disputes", "Project admin", "Owner approves a stage", ADM, N.adminReleaseToVerify({ p, s, owner: "Adaeze Okafor", amount: 450_000_000, balance: true }), "Kola"],
  adminDisputed: ["Inspections and disputes", "Project admin", "Owner disputes a stage", ADM, N.adminDisputed({ p, s, owner: "Adaeze Okafor" }), "Kola"],
  disputedContractor: ["Inspections and disputes", "Contractor", "Owner disputes a stage", STD, N.disputedContractor({ p, s, owner: "Adaeze Okafor" }), "Emeka"],
  disputeDecided: ["Inspections and disputes", "Owner and contractor", "SiteProof decides a dispute", STD, N.disputeDecided({ p, s, decision: "Partial redo", note: "Two columns on grid C are out of plumb. Recast them, then request a new inspection.", confirm: false, to: "contractor" }), "Emeka"],
  holdLifted: ["Inspections and disputes", "Owner and contractor", "SiteProof lifts a hold", STD, N.holdLifted({ p, s, to: "contractor" }), "Emeka"],

  dueAlert: ["Due dates", "Contractor (and owner by email)", "10 days before, then when overdue", ALL, N.dueAlert({ p, s, overdue: false, due: "18 Dec 2026", flag: "Due in 10 days", to: "contractor" }), "Emeka"],

  adminSpotPaid: ["Spot-checks", "Finance admin", "Owner pays for a spot-check", ADM, N.adminSpotPaid({ p, stageNo: 2, owner: "Adaeze Okafor", fee: 9_000_000, ref: "PAY-1A2B3C4D" }), "Kola"],
  adminSpotToAssign: ["Spot-checks", "Project admin", "Owner orders a spot-check", ADM, N.adminSpotToAssign({ p, stageNo: 2, what: "Check the rebar spacing on the first-floor slab." }), "Kola"],
  spotReportReady: ["Spot-checks", "Owner", "Spot-check report published", STD, N.spotReportReady({ p }), "Adaeze"],
  spotIssuesContractor: ["Spot-checks", "Contractor", "Owner sends issues to fix", ALL, N.spotIssuesContractor({ p, stageNo: 2, issues: "Rebar spacing at 250 mm, drawing says 150 mm" }), "Emeka"],
  adminSpotIssuesSent: ["Spot-checks", "Project admin", "Owner sends issues to fix", ADM, N.adminSpotIssuesSent({ p, stageNo: 2, owner: "Adaeze Okafor" }), "Kola"],
  spotFixedOwner: ["Spot-checks", "Owner", "Contractor confirms the fix", STD, N.spotFixedOwner({ p, stageNo: 2, contractor: "Emeka Builders", note: "Rebar re-spaced to 150 mm. Photos uploaded." }), "Adaeze"],
  adminSpotFixed: ["Spot-checks", "Project admin", "Contractor confirms the fix", ADM, N.adminSpotFixed({ p, stageNo: 2, contractor: "Emeka Builders", paused: true }), "Kola"],
  pauseAsked: ["Spot-checks", "Everyone on the project", "Owner asks to pause work", ALL, N.pauseAsked({ p }), "Emeka"],
  paused: ["Spot-checks", "Everyone on the project", "Admin pauses work", ALL, N.paused({ p }), "Emeka"],
  resumed: ["Spot-checks", "Everyone on the project", "Admin resumes work", ALL, N.resumed({ p }), "Emeka"],

  agreementIssued: ["Agreements", "Owner and contractor", "Agreement signed or changed (PDF attached)", ["In-app", "Email"], N.agreementIssued({ p, version: 1, why: "Accepted by all three parties", role: "owner" }), "Adaeze"],
  agreementCopy: ["Agreements", "Owner or contractor", "Asks for another copy (PDF attached)", ["Email"], N.agreementCopy({ p, version: 2, role: "owner" }), "Adaeze"],

  adminPricingChanged: ["Settings", "All admins", "Super admin changes plan pricing", ADM, N.adminPricingChanged({ by: "Kola", change: "Standard: setup ₦250,000 → ₦275,000" }), "Kola"],

  adminTicketNew: ["Support tickets", "All admins", "New ticket", ADM, N.adminTicketNew({ ...T, from: "Adaeze Okafor (owner)", priority: "Normal", hours: 8 }), "Kola"],
  adminTicketLogged: ["Support tickets", "All admins", "Admin logs a call or WhatsApp", ADM, N.adminTicketLogged({ ...T, how: "phone call", by: "Kola" }), "Kola"],
  adminTicketAssigned: ["Support tickets", "Admin", "Ticket assigned to them", ADM, N.adminTicketAssigned({ ...T, by: "Kola", priority: "High" }), "Bisi"],
  adminTicketReply: ["Support tickets", "Assigned admin", "Requester replies", ADM, N.adminTicketReply({ ...T, from: "Adaeze Okafor", reopened: false, text: "Thanks. Can you send it as a PDF?" }), "Bisi"],
  ticketGot: ["Support tickets", "Requester", "Ticket raised in the app", ["In-app", "WhatsApp"], N.ticketGot({ ...T, hours: 8 }), "Adaeze"],
  ticketLogged: ["Support tickets", "Requester", "Admin logs their call", ["In-app", "WhatsApp"], N.ticketLogged({ ...T, how: "phone call" }), "Adaeze"],
  ticketReplied: ["Support tickets", "Requester", "Support replies", ["In-app", "WhatsApp"], N.ticketReplied({ ...T, text: "Your receipt is now under Payments > Receipts." }), "Adaeze"],
  ticketResolvedNote: ["Support tickets", "Requester", "Support resolves the ticket", ["In-app", "WhatsApp"], N.ticketResolvedNote({ ...T, text: "Receipt sent.", days: 7 }), "Adaeze"],
  ticketMail: ["Support tickets", "Requester", "Created, replied, resolved, closed or reopened", ["Email"], N.ticketMail({ ...T, status: "progress", event: "reply", lead: "SiteProof support replied to your ticket.", quote: "Your receipt is now under Payments > Receipts. Reply here if you can't see it.", follow: "You can follow it in the SiteProof app under Support." }), "Adaeze"],
};

export const SAMPLES: Sample[] = (Object.keys(rows) as NoticeKey[]).map((key) => {
  const [group, who, when, ch, notice, greet] = rows[key];
  // WhatsApp is the alternative to email: every notification goes there too when the person has a WhatsApp number.
  const channels: Ch[] = ch.includes("WhatsApp") ? ch : ch.includes("Email") ? ch.flatMap((c) => (c === "Email" ? ["WhatsApp", "Email"] as Ch[] : [c])) : [...ch, "WhatsApp"];
  return { key, group, who, when, channels, notice: greet ? { greet, ...notice } : notice };
});
