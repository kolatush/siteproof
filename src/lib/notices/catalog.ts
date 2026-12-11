/* Every notification SiteProof sends, in one place. Edit the words here; render.ts gives them the SiteProof design
   for email, WhatsApp, push and the in-app alerts. Keep copy short and plain: a title of a few words, one or two
   sentences that make sense on their own, the details as facts, and one button.
   No server-only imports: the prototype bundles this file to preview every notification. */
import type { Notice } from "./render";

type Pj = { id: string; code: string; name: string };
type Sg = { no: number; name: string };
type Role = "owner" | "contractor" | "admin" | "inspector";

const ngn = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-GB");
const projectLink = (role: Role, p: Pj) => ({ owner: `/owner/projects/${p.id}`, contractor: `/contractor/projects/${p.id}`, admin: `/admin/projects/${p.id}`, inspector: "/inspector" })[role];
const open = (role: Role, p: Pj, label = "Open the project") => ({ label, href: projectLink(role, p) });
const pf = (p: Pj): [string, string] => ["Project", `${p.code} · ${p.name}`];
const sf = (s: Sg): [string, string] => ["Stage", `${s.no} · ${s.name}`];

export const STATUS_WORD = { open: "Open", progress: "In progress", waiting: "Waiting on you", resolved: "Resolved", closed: "Closed" } as const;

export const N = {
  /* ---------- Sign-in and account security (email only) ---------- */
  signinCode: (a: { code: string; minutes: number; admin?: boolean }): Notice => ({
    subject: "Your SiteProof sign-in code", title: "Your sign-in code",
    body: `Enter this code to finish signing in${a.admin ? " to SiteProof admin" : ""}. It expires in ${a.minutes} minutes.`,
    code: a.code, foot: "Never share this code, not even with SiteProof staff. If you didn't try to sign in, change your password.",
  }),
  whatsappCode: (a: { code: string; minutes: number }): Notice => ({
    subject: "Your SiteProof WhatsApp code", title: "Confirm your WhatsApp number",
    body: `Enter this code on the SiteProof sign-up page to confirm this WhatsApp number. It expires in ${a.minutes} minutes.`,
    code: a.code, foot: "Never share this code. If you didn't sign up to SiteProof, ignore this message.",
  }),
  accountLocked: (a: { attempts: number; until: string; resetHref: string; codeStep?: boolean }): Notice => ({
    subject: "Wrong passwords on your SiteProof account", title: "Sign-in slowed down", tone: "alert",
    body: a.codeStep
      ? `Someone typed ${a.attempts} wrong passwords for your account, so we've slowed down sign-in. You can still sign in with your password and the code we email you.`
      : `Someone typed ${a.attempts} wrong passwords for your account, so we've paused sign-in until ${a.until} (Lagos time).`,
    cta: { label: "Reset your password", href: a.resetHref }, foot: "If this wasn't you, nobody can get in without your password. To be safe, choose a new one.",
  }),
  adminSignInFailures: (a: { name: string; email: string; attempts: number }): Notice => ({
    subject: `Wrong passwords on admin ${a.name}`, title: "Admin account under attack?", tone: "alert",
    body: `${a.attempts} wrong passwords in a row on the admin account of ${a.name}. Sign-in is slowed down. They can still get in with the right password and the emailed code.`,
    facts: [["Account", a.email]], cta: { label: "Open accounts", href: "/admin/accounts" },
    foot: "If it wasn't them, lock the account or send them a reset link from Accounts.",
  }),
  signupEmailUsed: (a: { resetHref: string }): Notice => ({
    subject: "Someone tried to sign up with your email", title: "You already have an account",
    body: "Someone just tried to create a SiteProof owner account with this email. You already have one, so nothing was created.",
    cta: { label: "Reset your password", href: a.resetHref }, foot: "If it was you, sign in instead. If it wasn't, you can ignore this email.",
  }),
  resetLink: (a: { url: string; minutes: number; byAdmin?: boolean }): Notice => ({
    subject: "Reset your SiteProof password", title: "Reset your password",
    body: `${a.byAdmin ? "A SiteProof administrator started a password reset for your account. " : ""}Choose a new password with the button below. The link works once and expires in ${a.minutes} minutes.`,
    cta: { label: "Choose a new password", href: a.url }, foot: "Didn't ask for this? Ignore this email and your password stays the same.",
  }),
  passwordChanged: (a: { fromProfile?: boolean; resetHref: string }): Notice => ({
    subject: "Your SiteProof password was changed", title: "Password changed", tone: "warn",
    body: `Your SiteProof password was just changed${a.fromProfile ? " from your profile" : ""}. Other devices were signed out.`,
    cta: { label: "Reset your password", href: a.resetHref }, foot: "If this wasn't you, reset your password now and reply to this email.",
  }),
  adminInviteCancelled: (a: { who: string; what: string; tries: number; href: string }): Notice => ({
    subject: `Invite code cancelled: ${a.who}`, title: "Invite code cancelled", tone: "alert",
    body: `${a.tries} wrong invite codes were typed for ${a.what}, so we cancelled that code. Send ${a.who} a new one with one click.`,
    cta: { label: "Send a new code", href: a.href },
  }),
  inspectorInvite: (a: { code: string; days: number }): Notice => ({
    subject: "You're invited to inspect for SiteProof", title: "Join SiteProof as an inspector",
    body: `Open the SiteProof inspector app, choose "Accept your invite" and enter this code. It expires in ${a.days} days.`,
    code: a.code, cta: { label: "Open the inspector app", href: "/inspector/accept" },
  }),

  /* ---------- Accounts ---------- */
  ownerWelcome: (): Notice => ({
    subject: "Welcome to SiteProof", title: "Welcome to SiteProof",
    body: "Your NIN and BVN are verified. We'll approve your account shortly and let you know.",
  }),
  ownerApproved: (): Notice => ({
    subject: "Your SiteProof account is approved", title: "Your account is approved", tone: "good",
    body: "You can fund your first stage once your contractor has joined and the dates are agreed.",
    cta: { label: "Open SiteProof", href: "/owner" },
  }),
  inspectorApproved: (a: { username: string }): Notice => ({
    subject: "You're approved to inspect for SiteProof", title: "You're approved to inspect", tone: "good",
    body: `Sign in to the inspector app with your username ${a.username}.`, cta: { label: "Sign in", href: "/inspector/signin" },
  }),
  adminOwnerWaiting: (a: { name: string }): Notice => ({
    subject: `Owner to approve: ${a.name}`, title: "Owner waiting for approval",
    body: `New owner ${a.name} passed the NIN and BVN checks and is waiting for approval.`, cta: { label: "Review owners", href: "/admin/owners" },
  }),
  adminInspectorProfile: (a: { name: string }): Notice => ({
    subject: `Inspector to validate: ${a.name}`, title: "Inspector profile to check",
    body: `${a.name} submitted an inspector profile for validation.`, cta: { label: "Review inspectors", href: "/admin/inspectors/onboard" },
  }),

  /* ---------- Projects and dates ---------- */
  projectSubmitted: (a: { p: Pj; contractor: string; advance: boolean }): Notice => ({
    subject: `${a.p.code} submitted`, title: "Project submitted",
    body: `Project ${a.p.code} is submitted. ${a.advance ? `Once SiteProof confirms your setup fee, we'll invite ${a.contractor} to propose the stages, prices, dates and advance.` : `SiteProof will review your build plan, then invite ${a.contractor}.`}`,
    facts: [pf(a.p)], cta: open("owner", a.p),
  }),
  adminSetupFee: (a: { p: Pj; plan: string; advance: boolean }): Notice => ({
    subject: `Setup fee to confirm: ${a.p.code}`, title: "Setup fee to confirm",
    body: `New project ${a.p.code} (${a.p.name}). Confirm the ${a.plan} plan setup fee has arrived. ${a.advance ? "Confirming invites the contractor." : "Then the project can be accepted."}`,
    cta: { label: "Open payments", href: "/admin/payments" },
  }),
  adminProjectToAccept: (a: { p: Pj }): Notice => ({
    subject: `Project to accept: ${a.p.code}`, title: "New project to accept",
    body: `New project ${a.p.code} (${a.p.name}) is waiting for you to review and accept.`, cta: open("admin", a.p, "Review the project"),
  }),
  adminFeeConfirmed: (a: { p: Pj }): Notice => ({
    subject: `Ready to accept: ${a.p.code}`, title: "Project ready to accept",
    body: `Setup fee for ${a.p.code} (${a.p.name}) is confirmed. The project is ready to accept.`, cta: open("admin", a.p, "Review the project"),
  }),
  projectAccepted: (a: { p: Pj; contractor: string; advance: boolean }): Notice => ({
    subject: `${a.p.code} accepted`, title: a.advance ? "Setup fee confirmed" : "Project accepted", tone: "good",
    body: a.advance ? `SiteProof confirmed your setup fee for ${a.p.code}. We invited ${a.contractor} to propose the stages, prices, dates and advance for you to review.`
      : `SiteProof accepted ${a.p.code}. We sent ${a.contractor} an invite.`,
    facts: [pf(a.p)], cta: open("owner", a.p),
  }),
  contractorInvite: (a: { p: Pj; code: string; link: string; advance: boolean; days: number }): Notice => ({
    subject: `You're invited to build ${a.p.name} on SiteProof`, title: `You're invited to build ${a.p.name}`,
    body: `${a.advance ? "Join, then propose the stages, prices, dates and the advance you need per stage (up to 60%) for the owner to agree." : "Join the project and sign the milestone agreement."}\n\nTap Join the project and enter this code. Or sign in to SiteProof and enter the Project ID with the same code.`,
    code: a.code, facts: [["Project ID", a.p.code]], cta: { label: "Join the project", href: a.link }, foot: `The code expires in ${a.days} days.`,
  }),
  projectDeclined: (a: { p: Pj; reason: string }): Notice => ({
    subject: `${a.p.code} wasn't accepted`, title: "Project not accepted", tone: "alert",
    body: `SiteProof couldn't accept ${a.p.code}: ${a.reason}`, cta: open("owner", a.p),
  }),
  contractorJoined: (a: { p: Pj; contractor: string }): Notice => ({
    subject: `${a.contractor} joined ${a.p.name}`, title: "Your contractor joined", tone: "good",
    body: `${a.contractor} joined and signed the milestone agreement for ${a.p.name}.`, facts: [pf(a.p)], cta: open("owner", a.p),
  }),
  contractorWelcome: (a: { p: Pj; advance: boolean }): Notice => ({
    subject: "Welcome to SiteProof", title: "Welcome to SiteProof",
    body: a.advance ? `Next, propose the stages for ${a.p.name}: a price, dates and the advance you need for each, for the owner to agree.`
      : `Next, set the start and end dates for ${a.p.name} and each stage, for the owner to approve.`,
    cta: a.advance ? { label: "Propose the stages", href: "/contractor/proposal" } : { label: "Set the dates", href: "/contractor/dates" },
  }),
  datesProposed: (a: { p: Pj; contractor: string; start: string; end: string }): Notice => ({
    subject: `Dates to approve: ${a.p.name}`, title: "Dates ready to approve",
    body: `${a.contractor} set the dates for ${a.p.name}: ${a.start} to ${a.end}. Review and approve them.`, facts: [pf(a.p)], cta: open("owner", a.p, "Review the dates"),
  }),
  datesApproved: (a: { p: Pj; owner: string; due: string }): Notice => ({
    subject: `Dates approved: ${a.p.name}`, title: "Dates approved", tone: "good",
    body: `${a.owner} approved the dates for ${a.p.name}. Due date: ${a.due}.`, facts: [pf(a.p)], cta: open("contractor", a.p),
  }),
  datesChanges: (a: { p: Pj; owner: string; note: string }): Notice => ({
    subject: `Changes asked: dates for ${a.p.name}`, title: "Changes asked to your dates", tone: "warn",
    body: `${a.owner} asked for changes to the dates for ${a.p.name}.`, quote: a.note, cta: { label: "Update the dates", href: "/contractor/dates" },
  }),

  /* ---------- Agreed advance plan ---------- */
  stagesProposed: (a: { p: Pj; contractor: string; revised: boolean; count: number; total: number; start: string; end: string }): Notice => ({
    subject: `Stages to review: ${a.p.name}`, title: a.revised ? "Revised stages to review" : "Stages ready to review",
    body: `${a.contractor} ${a.revised ? "revised" : "proposed"} the stages for ${a.p.name}: ${a.count} stages, ${ngn(a.total)}, ${a.start} to ${a.end}. Review them in SiteProof.`,
    cta: { label: "Review the stages", href: "/owner" },
  }),
  stagesChanges: (a: { p: Pj; owner: string; detail: string }): Notice => ({
    subject: `Changes asked: stages for ${a.p.name}`, title: "Changes asked to your stages", tone: "warn",
    body: `${a.owner} asked for changes to your proposed stages for ${a.p.name}. Revise and resubmit them in SiteProof.`, quote: a.detail,
    cta: { label: "Revise the stages", href: "/contractor/proposal" },
  }),
  stagesAgreedContractor: (a: { p: Pj; owner: string }): Notice => ({
    subject: `Stages agreed: ${a.p.name}`, title: "Stages agreed, project started", tone: "good",
    body: `${a.owner} agreed your stages for ${a.p.name}. You'll get an alert when stage 1 is funded and its advance is on the way.`, facts: [pf(a.p)], cta: open("contractor", a.p),
  }),
  stagesAgreedOwner: (a: { p: Pj }): Notice => ({
    subject: `Stages agreed: ${a.p.name}`, title: "Stages agreed", tone: "good",
    body: `You agreed the stages for ${a.p.name}. Fund stage 1 to get work started.`, facts: [pf(a.p)], cta: open("owner", a.p, "Fund stage 1"),
  }),

  /* ---------- Funding, advances and releases ---------- */
  adminFundingToVerify: (a: { p: Pj; s: Sg; amount: number }): Notice => ({
    subject: `Funding to verify: ${a.p.code} stage ${a.s.no}`, title: "Escrow funding to verify",
    body: `Funding for ${a.p.code} stage ${a.s.no} (${ngn(a.amount)}): verify the escrow partner holds it. Verifying starts the stage.`, cta: { label: "Open payments", href: "/admin/payments" },
  }),
  adminPaymentToConfirm: (a: { p: Pj; kind: string; amount: number }): Notice => ({
    subject: `Payment to confirm: ${a.p.code}`, title: "Payment to confirm",
    body: `A ${a.kind} payment of ${ngn(a.amount)} for ${a.p.code} is verified and waiting for confirmation.`, cta: { label: "Open payments", href: "/admin/payments" },
  }),
  adminAdvanceToVerify: (a: { p: Pj; s: Sg; pct: number; amount: number }): Notice => ({
    subject: `Advance to verify: ${a.p.code} stage ${a.s.no}`, title: "Advance to verify",
    body: `${a.p.code} stage ${a.s.no} is funded. Verify the agreed ${a.pct}% advance of ${ngn(a.amount)} to the contractor.`, cta: { label: "Open payments", href: "/admin/payments" },
  }),
  stageFundedContractor: (a: { p: Pj; s: Sg; held: number; advance?: { pct: number; amount: number } }): Notice => ({
    subject: `Stage ${a.s.no} is funded: ${a.p.name}`, title: `Stage ${a.s.no} is funded`, tone: "good",
    body: `Stage ${a.s.no} (${a.s.name}) of ${a.p.name} is funded. The escrow partner holds ${ngn(a.held)} for it. ${a.advance ? `Your ${a.advance.pct}% advance of ${ngn(a.advance.amount)} is being released. You'll get an alert when it's paid.` : "You can start work, then request an inspection when it's done."}`,
    facts: [pf(a.p), sf(a.s), ["Held in escrow", ngn(a.held)]], cta: open("contractor", a.p),
  }),
  stageFundedOwner: (a: { p: Pj; s: Sg; advance?: number }): Notice => ({
    subject: `Funds confirmed: ${a.p.name} stage ${a.s.no}`, title: "Funds confirmed in escrow", tone: "good",
    body: `Your funds for stage ${a.s.no} of ${a.p.name} are confirmed as held by the escrow partner.${a.advance ? ` The agreed advance of ${ngn(a.advance)} is being released to your contractor.` : ""}`,
    facts: [pf(a.p), sf(a.s)], cta: open("owner", a.p),
  }),
  advancePaidContractor: (a: { p: Pj; s: Sg; pct: number; amount: number; ref: string }): Notice => ({
    subject: `Your advance is on the way: ${a.p.name}`, title: "Your advance is on the way", tone: "good",
    body: `The escrow partner is paying your ${a.pct}% advance of ${ngn(a.amount)} for stage ${a.s.no} (${a.s.name}). You can start work, then request an inspection when it's done.`,
    facts: [pf(a.p), sf(a.s), ["Advance", ngn(a.amount)], ["Reference", a.ref]], cta: open("contractor", a.p),
  }),
  advancePaidOwner: (a: { p: Pj; s: Sg; amount: number }): Notice => ({
    subject: `Advance released: ${a.p.name} stage ${a.s.no}`, title: "Advance released",
    body: `The agreed advance of ${ngn(a.amount)} for stage ${a.s.no} of ${a.p.name} was released to your contractor. The rest is paid after the inspection passes.`,
    facts: [pf(a.p), sf(a.s)], cta: open("owner", a.p),
  }),
  stagePaidContractor: (a: { p: Pj; s: Sg; ref: string }): Notice => ({
    subject: `Stage ${a.s.no} paid: ${a.p.name}`, title: `Stage ${a.s.no} paid`, tone: "good",
    body: `Stage ${a.s.no} (${a.s.name}) of ${a.p.name} has been paid by the escrow partner.`, facts: [pf(a.p), ["Reference", a.ref]], cta: open("contractor", a.p),
  }),
  stagePaidOwner: (a: { p: Pj; s: Sg }): Notice => ({
    subject: `Stage ${a.s.no} released: ${a.p.name}`, title: `Stage ${a.s.no} released`, tone: "good",
    body: `The escrow partner released stage ${a.s.no} of ${a.p.name} to your contractor.`, facts: [pf(a.p), sf(a.s)], cta: open("owner", a.p),
  }),
  inspectorPaid: (a: { p: Pj; amount: number }): Notice => ({
    subject: "SiteProof paid you for an inspection", title: "Inspection payment sent", tone: "good",
    body: `SiteProof paid you ${ngn(a.amount)} for your inspection on ${a.p.code}.`,
  }),

  /* ---------- Inspections, reports and disputes ---------- */
  stageCompleteOwner: (a: { p: Pj; s: Sg; contractor: string }): Notice => ({
    subject: `Stage ${a.s.no} complete: ${a.p.name}`, title: "Inspector on the way",
    body: `${a.contractor} says stage ${a.s.no} (${a.s.name}) is complete. SiteProof is sending an inspector.`, facts: [pf(a.p)], cta: open("owner", a.p),
  }),
  adminAssignInspector: (a: { p: Pj; s: Sg }): Notice => ({
    subject: `Inspector to assign: ${a.p.code} stage ${a.s.no}`, title: "Inspector to assign",
    body: `${a.p.code} stage ${a.s.no} is ready for inspection. Assign an inspector.`, cta: { label: "Open inspections", href: "/admin/inspections" },
  }),
  inspectorJob: (a: { p: Pj; s: Sg; kind: "standard" | "spot" | "owner_spot" | "reinspect"; hours: number }): Notice => {
    const what = a.kind === "standard" ? "inspection" : a.kind === "reinspect" ? "re-inspection" : "unannounced spot-check";
    return {
      subject: `New ${what}: ${a.p.name}`, title: `New ${what}`,
      body: `New ${what}: ${a.p.name}, stage ${a.s.no}. Visit within ${a.hours} hours.`, cta: { label: "Open your jobs", href: "/inspector" },
    };
  },
  inspectorSpotBrief: (a: { what: string }): Notice => ({
    subject: "What the owner wants checked", title: "What to check", body: `What the owner wants checked: ${a.what}`,
  }),
  inspectorRadius: (a: { p: Pj; metres: number }): Notice => ({
    subject: `Site radius changed: ${a.p.name}`, title: "Site radius changed", tone: "warn",
    body: `${a.p.name}: captures must now be within ${a.metres} m of the site pin.`,
  }),
  adminReportIn: (a: { p: Pj; s: Sg; inspector: string; kind: string }): Notice => ({
    subject: `Report in: ${a.p.code} stage ${a.s.no}`, title: "Inspection report in",
    body: `${a.inspector} submitted the ${a.kind} report for ${a.p.code} stage ${a.s.no}.`, cta: open("admin", a.p),
  }),
  reportReadyOwner: (a: { p: Pj; s: Sg }): Notice => ({
    subject: `Report ready: ${a.p.name} stage ${a.s.no}`, title: "Inspection report ready",
    body: `The inspection report for stage ${a.s.no} of ${a.p.name} is ready. Approve it to release payment, or dispute it.`,
    facts: [pf(a.p), sf(a.s)], cta: open("owner", a.p, "Review the report"),
  }),
  adminReleaseToVerify: (a: { p: Pj; s: Sg; owner: string; amount: number; balance: boolean }): Notice => ({
    subject: `Release to verify: ${a.p.code} stage ${a.s.no}`, title: "Release to verify",
    body: `${a.owner} approved ${a.p.code} stage ${a.s.no}. Verify the release of ${ngn(a.amount)}${a.balance ? " (the balance after the advance)" : ""}.`,
    cta: { label: "Open payments", href: "/admin/payments" },
  }),
  adminDisputed: (a: { p: Pj; s: Sg; owner: string }): Notice => ({
    subject: `Disputed: ${a.p.code} stage ${a.s.no}`, title: "Stage disputed", tone: "alert",
    body: `${a.owner} disputed ${a.p.code} stage ${a.s.no}. Assign a different inspector to re-check.`, cta: open("admin", a.p),
  }),
  disputedContractor: (a: { p: Pj; s: Sg; owner: string }): Notice => ({
    subject: `Stage ${a.s.no} disputed: ${a.p.name}`, title: `Stage ${a.s.no} disputed`, tone: "alert",
    body: `${a.owner} disputed stage ${a.s.no} of ${a.p.name}. Payment is frozen until SiteProof decides.`, facts: [pf(a.p), sf(a.s)], cta: open("contractor", a.p),
  }),
  disputeDecided: (a: { p: Pj; s: Sg; decision: string; note: string; confirm: boolean; to: "owner" | "contractor" }): Notice => ({
    subject: `Decision on stage ${a.s.no}: ${a.p.name}`, title: `Dispute decided: ${a.decision}`, tone: a.confirm ? "good" : "warn",
    body: `SiteProof's decision on the dispute for stage ${a.s.no} of ${a.p.name}: ${a.decision}.${a.confirm ? (a.to === "owner" ? " Review the reports again, then approve the stage for payment or dispute it again." : " The owner reviews the reports again before any payment.") : ""}`,
    quote: a.note, facts: [pf(a.p), sf(a.s)], cta: open(a.to, a.p),
  }),
  holdLifted: (a: { p: Pj; s: Sg; to: "owner" | "contractor" }): Notice => ({
    subject: `Hold lifted: ${a.p.name} stage ${a.s.no}`, title: "Hold lifted", tone: "good",
    body: `SiteProof lifted the hold on stage ${a.s.no} of ${a.p.name}. ${a.to === "contractor" ? "Finish the work, then request an inspection." : "The contractor will request a new inspection."}`,
    cta: open(a.to, a.p),
  }),

  /* ---------- Due dates (daily scan) ---------- */
  dueAlert: (a: { p: Pj; s: Sg; overdue: boolean; due: string; flag: string; to: "owner" | "contractor" }): Notice => ({
    subject: `${a.overdue ? "Overdue" : "Due soon"}: ${a.p.name} stage ${a.s.no}`, title: a.overdue ? `Stage ${a.s.no} is overdue` : `Stage ${a.s.no} is due soon`, tone: a.overdue ? "alert" : "warn",
    body: `Stage ${a.s.no} (${a.s.name}) of ${a.p.name} ${a.overdue ? `is ${a.flag.toLowerCase()} (due ${a.due})` : `is due ${a.due}, ${a.flag.toLowerCase().replace("due ", "")}`}.${a.to === "contractor" ? " Finish on time or agree new dates with the owner." : ""}`,
    facts: [pf(a.p), sf(a.s), ["Due date", a.due]], cta: open(a.to, a.p),
  }),

  /* ---------- Spot-checks ---------- */
  adminSpotPaid: (a: { p: Pj; stageNo: number; owner: string; fee: number; ref: string }): Notice => ({
    subject: `Spot-check paid: ${a.p.code}`, title: "Spot-check paid",
    body: `${a.owner} paid ${ngn(a.fee)} for a spot-check on ${a.p.code} stage ${a.stageNo} (${a.ref}).`, cta: { label: "Open payments", href: "/admin/payments" },
  }),
  adminSpotToAssign: (a: { p: Pj; stageNo: number; what: string }): Notice => ({
    subject: `Spot-check to assign: ${a.p.code}`, title: "Spot-check to assign",
    body: `Owner spot-check on ${a.p.code} stage ${a.stageNo}. Assign an inspector. Don't tell the contractor.`, quote: a.what, cta: { label: "Open inspections", href: "/admin/inspections" },
  }),
  spotReportReady: (a: { p: Pj }): Notice => ({
    subject: `Spot-check report ready: ${a.p.name}`, title: "Spot-check report ready",
    body: `Your spot-check report for ${a.p.name} is ready. Close it if all is well, or send the issues to the contractor to fix.`, cta: open("owner", a.p, "Review the report"),
  }),
  spotIssuesContractor: (a: { p: Pj; stageNo: number; issues: string }): Notice => ({
    subject: `Issues to fix: ${a.p.name} stage ${a.stageNo}`, title: "Spot-check issues to fix", tone: "warn",
    body: `A SiteProof spot-check on stage ${a.stageNo} of ${a.p.name} found issues to fix: ${a.issues}. Fix them, then confirm closure in SiteProof. Work isn't paused.`,
    facts: [pf(a.p)], cta: open("contractor", a.p),
  }),
  adminSpotIssuesSent: (a: { p: Pj; stageNo: number; owner: string }): Notice => ({
    subject: `Spot-check issues sent: ${a.p.code}`, title: "Spot-check issues sent",
    body: `${a.owner} sent spot-check issues on ${a.p.code} stage ${a.stageNo} to the contractor.`, cta: open("admin", a.p),
  }),
  spotFixedOwner: (a: { p: Pj; stageNo: number; contractor: string; note: string }): Notice => ({
    subject: `Spot-check issues fixed: ${a.p.name}`, title: "Spot-check issues fixed", tone: "good",
    body: `${a.contractor} confirmed the spot-check issues on stage ${a.stageNo} of ${a.p.name} are fixed.`, quote: a.note, cta: open("owner", a.p),
  }),
  adminSpotFixed: (a: { p: Pj; stageNo: number; contractor: string; paused: boolean }): Notice => ({
    subject: `Spot-check issues fixed: ${a.p.code}`, title: "Spot-check issues fixed",
    body: `${a.contractor} confirmed the spot-check issues on ${a.p.code} stage ${a.stageNo} are fixed.${a.paused ? " Work is paused: resume it once you're satisfied." : ""}`, cta: open("admin", a.p),
  }),
  pauseAsked: (a: { p: Pj }): Notice => ({
    subject: `Pause asked: ${a.p.name}`, title: "Owner asked to pause work", tone: "warn",
    body: `The owner asked SiteProof to pause work on ${a.p.name} until the spot-check issues are fixed. A SiteProof admin will confirm the pause.`, facts: [pf(a.p)],
  }),
  paused: (a: { p: Pj }): Notice => ({
    subject: `Work paused: ${a.p.name}`, title: "Work paused", tone: "alert",
    body: `SiteProof has paused work on ${a.p.name} at the owner's request until the spot-check issues are fixed. No new funding or inspection requests until it resumes.`, facts: [pf(a.p)],
  }),
  resumed: (a: { p: Pj }): Notice => ({
    subject: `Work resumed: ${a.p.name}`, title: "Work resumed", tone: "good", body: `SiteProof has resumed work on ${a.p.name}.`, facts: [pf(a.p)],
  }),

  /* ---------- Agreements (email with the PDF attached) ---------- */
  agreementIssued: (a: { p: Pj; version: number; why: string; role: "owner" | "contractor" }): Notice => ({
    subject: `${a.p.code} ${a.p.name}: ${a.version === 1 ? "your signed project agreement" : `updated project agreement, version ${a.version}`}`,
    title: a.version === 1 ? "Your project agreement" : `Agreement updated to version ${a.version}`,
    body: a.version === 1 ? `Your three-party agreement for ${a.p.name} (${a.p.code}) is attached as a PDF. You can download it any time in SiteProof.`
      : `The agreement for ${a.p.name} (${a.p.code}) was updated (${a.why.toLowerCase()}). Version ${a.version} is attached as a PDF and replaces version ${a.version - 1}. You can download every version in SiteProof.`,
    facts: [pf(a.p), ["Version", String(a.version)]], cta: open(a.role, a.p),
  }),
  agreementCopy: (a: { p: Pj; version: number; role: "owner" | "contractor" }): Notice => ({
    subject: `${a.p.code} ${a.p.name}: copy of your project agreement`, title: "Your agreement copy",
    body: `You asked for another copy of the agreement for ${a.p.name} (${a.p.code}). Version ${a.version} is attached as a PDF.`,
    facts: [pf(a.p), ["Version", String(a.version)]], cta: open(a.role, a.p),
  }),

  /* ---------- Settings ---------- */
  adminPricingChanged: (a: { by: string; change: string }): Notice => ({
    subject: "Plan pricing changed", title: "Plan pricing changed", tone: "warn",
    body: `Plan pricing was changed by ${a.by}, for new projects only: ${a.change}. Existing projects keep their pricing.`, cta: { label: "Open plan pricing", href: "/admin/pricing" },
  }),

  /* ---------- Support tickets ---------- */
  adminTicketNew: (a: { no: string; from: string; subject: string; priority: string; hours: number; web?: boolean }): Notice => ({
    subject: `[${a.no}] New support ticket: ${a.subject}`, title: "New support ticket",
    body: `New support ticket ${a.no} from ${a.web ? "the website: " : ""}${a.from}: ${a.subject} (${a.priority}). Reply${a.web ? " by email" : ""} within ${a.hours} h.`,
    cta: { label: "Open support", href: "/admin/support" },
  }),
  adminTicketLogged: (a: { no: string; how: string; by: string; subject: string }): Notice => ({
    subject: `[${a.no}] Support case to assign: ${a.subject}`, title: "Support case to assign",
    body: `Support case ${a.no} logged from ${a.how} by ${a.by}: ${a.subject}. Nobody is assigned yet.`, cta: { label: "Open support", href: "/admin/support" },
  }),
  adminTicketAssigned: (a: { no: string; by: string; subject: string; priority: string }): Notice => ({
    subject: `[${a.no}] Assigned to you: ${a.subject}`, title: "Ticket assigned to you",
    body: `${a.by} assigned support ticket ${a.no} to you: ${a.subject} (${a.priority}).`, cta: { label: "Open support", href: "/admin/support" },
  }),
  adminTicketReply: (a: { no: string; from: string; subject: string; reopened: boolean; text: string }): Notice => ({
    subject: `[${a.no}] New reply: ${a.subject}`, title: a.reopened ? "Ticket reopened" : "New reply on a ticket",
    body: `${a.from} replied on ${a.no} (${a.subject})${a.reopened ? " and reopened it" : ""}: ${a.text}`, cta: { label: "Open support", href: "/admin/support" },
  }),
  /** In-app / WhatsApp / push to someone with an account (the email version is ticketMail). */
  ticketGot: (a: { no: string; subject: string; hours: number }): Notice => ({
    subject: `[${a.no}] We got your ticket`, title: "We got your ticket", body: `We got your support ticket ${a.no}: ${a.subject}. We'll reply within ${a.hours} hours.`,
  }),
  ticketLogged: (a: { no: string; how: string; subject: string }): Notice => ({
    subject: `[${a.no}] We logged your ${a.how}`, title: "Ticket logged",
    body: `SiteProof logged your ${a.how} about "${a.subject}" as ticket ${a.no}. You can follow it in the app under Support.`,
  }),
  ticketReplied: (a: { no: string; subject: string; text: string }): Notice => ({
    subject: `[${a.no}] New reply`, title: "Support replied", body: `SiteProof support replied on ${a.no} (${a.subject}): ${a.text}`,
  }),
  ticketResolvedNote: (a: { no: string; subject: string; text: string; days: number }): Notice => ({
    subject: `[${a.no}] Resolved`, title: "Ticket resolved", tone: "good",
    body: `SiteProof resolved your ticket ${a.no} (${a.subject}): ${a.text} Not fixed? Reply in the app within ${a.days} days to reopen it.`,
  }),
  /** The email to whoever raised a ticket. Subject keeps the [TKT-0000] prefix: the admin view finds the emails by it. */
  ticketMail: (a: {
    no: string; subject: string; status: keyof typeof STATUS_WORD; event: "created" | "status" | "reply" | "resolved" | "closed" | "reopened";
    lead: string; quote?: string; follow: string;
  }): Notice => ({
    subject: `[${a.no}] ${{ created: "We've received your support ticket", status: "Status update on your support ticket", reply: "New reply on your support ticket", resolved: "Your support ticket is resolved", closed: "Your support ticket is closed", reopened: "Your support ticket is reopened" }[a.event]}: ${a.subject}`,
    title: { created: "We've got your ticket", status: "Ticket update", reply: "New reply from support", resolved: "Ticket resolved", closed: "Ticket closed", reopened: "Ticket reopened" }[a.event],
    tone: a.event === "resolved" ? "good" : a.status === "waiting" ? "warn" : "info",
    body: a.lead, quote: a.quote,
    facts: [["Ticket", a.no], ["Subject", a.subject], ["Status", STATUS_WORD[a.status]]],
    foot: a.follow,
  }),
};

export type NoticeKey = keyof typeof N;
