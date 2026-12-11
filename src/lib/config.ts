/* Business constants. Placeholder values are marked; change them here until a settings screen exists. */

/** Owner plans, priced in naira (kobo). Owners can pay the same value in another currency at the day's rate.
 *  "premium" is the old plan name, kept only so older projects still show their plan; it can't be chosen. */
export const PLANS = {
  starter: { name: "Starter", setupKobo: 30_000_000, perInspectionKobo: 9_000_000, maxMilestones: 5, extraDivisor: 5, who: "Renovation or small build, up to 5 milestones", hidden: false },
  standard: { name: "Standard", setupKobo: 60_000_000, perInspectionKobo: 8_000_000, maxMilestones: 10, extraDivisor: 10, who: "Full bungalow or duplex, up to 10 milestones", hidden: false },
  engineer: { name: "Engineer-grade", setupKobo: 100_000_000, perInspectionKobo: 18_000_000, maxMilestones: null, extraDivisor: null, who: "COREN-registered engineer does every inspection, unlimited milestones", hidden: false },
  premium: { name: "Engineer-grade", setupKobo: 100_000_000, perInspectionKobo: 18_000_000, maxMilestones: null, extraDivisor: null, who: "COREN-registered engineer does every inspection", hidden: true },
} as const;
export type PlanKey = keyof typeof PLANS;
export type PlanLike = { name: string; setupKobo: number; perInspectionKobo: number; maxMilestones: number | null; extraDivisor: number | null };
type PlanDef = (typeof PLANS)[PlanKey];

/** Milestone limits. Each plan covers one project. Starter covers 5 milestones, Standard 10, Engineer-grade is unlimited.
 *  An extra milestone costs the plan's setup fee divided by 5 (Starter) or 10 (Standard). */
export const planOf = (k: string): PlanDef => PLANS[(k in PLANS ? k : "standard") as PlanKey];
export const extraMilestoneKobo = (p: PlanLike) => (p.extraDivisor ? Math.round(p.setupKobo / p.extraDivisor) : 0);
/** How many milestones a project may have: the plan's allowance plus any extra milestones paid for. Infinity when unlimited. */
export const milestoneCap = (p: PlanLike, extra = 0) => (p.maxMilestones == null ? Infinity : p.maxMilestones + extra);
export const capText = (p: PlanLike, extra = 0) => p.maxMilestones == null ? "unlimited project milestones"
  : `up to ${p.maxMilestones + extra} project milestones${extra ? ` (${p.maxMilestones} in the plan + ${extra} extra)` : ""}`;
/** The plan setup fee row (extra-milestone add-ons are also "setup" fees but are labelled separately). */
export const isPlanSetupFee = (f: { kind: string; label: string }) => f.kind === "setup" && !f.label.startsWith("Extra project milestones");
/** Extra milestones needed for a number of stages (0 when the plan covers them). */
export const extraNeeded = (p: PlanLike, stages: number) => (p.maxMilestones == null ? 0 : Math.max(0, stages - p.maxMilestones));

/** Escrow handling, in percent of each stage funded. The partner's share is a placeholder until a partner is signed. */
/* Payment models the owner picks when submitting a project. */
export const PAYMENT_MODELS = {
  escrow: { name: "Pay on approval", short: "The owner sets the stages. Each stage is funded with the escrow partner and paid in full after it passes inspection." },
  advance: { name: "Agreed advance per stage", short: "The contractor proposes the stages, prices, dates and an advance per stage. Once the owner agrees, the advance is paid when a stage is funded and the rest after it passes inspection." },
} as const;
export type PaymentModel = keyof typeof PAYMENT_MODELS;
export const modelOf = (k: string | null | undefined): PaymentModel => (k === "advance" ? "advance" : "escrow");
/** Advance plan: the advance per stage is capped at this share of the stage amount (the database enforces it too). */
export const ADVANCE_MAX = 60;
export const ADVANCE_OPTIONS = [0, 10, 20, 25, 30, 40, 50, 60];
export const advanceKobo = (s: { amount: number; advancePct: number }) => Math.round((s.amount * s.advancePct) / 100);

export const ESCROW = { partnerPct: 1.0, marginPct: 0.75 };

/** Inspector pay per visit, in kobo. */
export const PAYOUT = { baseKobo: 2_000_000, transportKobo: 400_000 };

/** Reporting assumptions for the Earnings page (placeholders). */
export const REPORTING = {
  ngnPerGbp: 2000, // only used for fees charged in pounds before fees moved to naira
  cardPct: 2.9,
  cardFixedKobo: 40_000,
  idCheckKobo: 25_000,
  messageKobo: { WhatsApp: 800, SMS: 500, Email: 100, Push: 0 } as Record<string, number>,
  hostingKoboPerProjectMonth: 300_000,
};

export const INSPECTION_DEADLINE_HOURS = 72;
export const DUE_SOON_DAYS = 10;
/** Inspector phone app: signed out after this long without activity. The Super admin can change it under Configuration (1 to 60 minutes). */
export const INSPECTOR_IDLE_SECONDS = 300;
export const INSPECTOR_IDLE_MIN_MINUTES = 1;
export const INSPECTOR_IDLE_MAX_MINUTES = 60;
export const SESSION_DAYS = 14;
export const RESET_CODE_MINUTES = 15;
export const RESET_CODE_TRIES = 5;
/** Password reset links (all accounts) last this long and work once. */
export const RESET_LINK_MINUTES = 30;
/** From this many wrong passwords in a row, sign-in slows down: each further wrong password waits longer (minutes below).
 *  Owners, contractors and admins can still sign in during a slow-down with the right password and the emailed code. */
export const MAX_FAILED_SIGN_INS = 3;
const SLOW_DOWN_MINUTES = [1, 2, 5, 10, 15, 30];
export const slowDownMinutes = (fails: number) => SLOW_DOWN_MINUTES[Math.min(Math.max(fails - MAX_FAILED_SIGN_INS, 0), SLOW_DOWN_MINUTES.length - 1)];
/** Super admins are alerted when an admin account reaches this many wrong passwords in a row (and every 10 after). */
export const ADMIN_ALERT_FAILS = 5;
/** New passwords: at least this many characters (admins need more). Existing passwords keep working until next changed. */
export const PASSWORD_MIN = 10;
export const PASSWORD_MIN_ADMIN = 12;
/** Invite codes (contractor and inspector): this many wrong codes cancel the code, and the Super admin is alerted. */
export const INVITE_CODE_TRIES = 3;
/** Sign-in second step for owners, contractors and admins: a 6-digit code emailed to them. */
export const LOGIN_CODE_MINUTES = 2;
export const LOGIN_CODE_TRIES = 5;
/** Owner sign-up: the WhatsApp confirmation code lasts this long, allows this many tries, and can be resent after this many seconds. */
export const WA_CODE_MINUTES = 10;
export const WA_CODE_TRIES = 5;
export const WA_CODE_RESEND_SECONDS = 60;
/** A confirmed WhatsApp number must be used to create the account within this many minutes. */
export const WA_CHECK_VALID_MINUTES = 60;

/** Indicative exchange rates for showing naira prices in other currencies (naira per 1 unit). CBN official, 30 Nov 2026.
 *  Placeholder until a daily rates feed is connected; the naira price is what counts. */
export const FX = {
  asOf: "30 Nov 2026",
  rates: { NGN: 1, GBP: 1793.41, USD: 1367.45, EUR: 1497.09, CAD: 990 } as Record<string, number>,
  names: { NGN: ["₦", "Nigerian naira"], GBP: ["£", "British pound"], USD: ["$", "US dollar"], EUR: ["€", "Euro"], CAD: ["C$", "Canadian dollar"] } as Record<string, [string, string]>,
};

export const STAGE_TEMPLATES: Record<string, { name: string; means: string; days: number }[]> = {
  bungalow: [
    { name: "Site clearing and setting out", means: "Site cleared and building lines pegged out to the approved drawing.", days: 10 },
    { name: "Foundation", means: "Strip foundation dug, blinded, reinforced and cast to drawing depth.", days: 21 },
    { name: "Blockwork to DPC and oversite", means: "Blockwork to damp-proof course, hardcore compacted, membrane and oversite concrete laid.", days: 18 },
    { name: "Walls to lintel level", means: "Walls raised to lintel with openings as drawn and lintel cast.", days: 25 },
    { name: "Decking (ceiling slab)", means: "Formwork, beams and slab cast and curing.", days: 30 },
    { name: "Roofing", means: "Roof trusses fixed and roof covering complete and watertight.", days: 28 },
  ],
  renovation: [
    { name: "Strip-out", means: "Old finishes and fittings removed, rubbish cleared.", days: 7 },
    { name: "First fix", means: "Electrical and plumbing first fix done and tested.", days: 14 },
    { name: "Plaster and screed", means: "Walls plastered and floors screeded level.", days: 14 },
    { name: "Second fix and finishes", means: "Fittings installed, painting and tiling complete.", days: 21 },
  ],
};

/* Nigerian banks offered when a contractor adds the account for stage payments. */
export const BANKS = ["Access Bank", "First Bank of Nigeria", "GTBank", "Zenith Bank", "UBA", "Fidelity Bank", "Stanbic IBTC", "Sterling Bank", "Wema Bank", "Opay", "Kuda", "Moniepoint"];

/** Default geo-tag radius: photos must be taken within this distance of the site pin (metres).
 *  The Super admin can change it for new projects, or for one project (src/domain/settings.ts). */
export const SITE_RADIUS_M = 50;
export const GEO_RADIUS_MIN = 10, GEO_RADIUS_MAX = 1000;
/** A dispute re-inspection costs the owner half the project's per-inspection fee. */
export const reinspectionKobo = (perInspectionKobo: number) => Math.round(perInspectionKobo / 2);
/** The prices a project is charged: frozen on the project when it was created, else the plan's config price. */
export const projectPrices = (p: { plan: string; setupKobo?: number | null; perInspectionKobo?: number | null }) => {
  const pl = planOf(p.plan);
  return { name: pl.name, setupKobo: p.setupKobo ?? pl.setupKobo, perInspectionKobo: p.perInspectionKobo ?? pl.perInspectionKobo };
};
