/* Business constants. Placeholder values are marked; change them here until a settings screen exists. */

/** Owner plans, priced in naira (kobo). Owners can pay the same value in another currency at the day's rate.
 *  "premium" is the old plan name, kept only so older projects still show their plan; it can't be chosen. */
export const PLANS = {
  starter: { name: "Starter", setupKobo: 30_000_000, perInspectionKobo: 9_000_000, who: "Renovation or small build, up to 5 milestones", hidden: false },
  standard: { name: "Standard", setupKobo: 60_000_000, perInspectionKobo: 8_000_000, who: "Full bungalow or duplex, 6 to 10 milestones", hidden: false },
  engineer: { name: "Engineer-grade", setupKobo: 100_000_000, perInspectionKobo: 18_000_000, who: "COREN-registered engineer does every inspection", hidden: false },
  premium: { name: "Engineer-grade", setupKobo: 100_000_000, perInspectionKobo: 18_000_000, who: "COREN-registered engineer does every inspection", hidden: true },
} as const;
export type PlanKey = keyof typeof PLANS;

/** Escrow handling, in percent of each stage funded. The partner's share is a placeholder until a partner is signed. */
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
export const INSPECTOR_IDLE_SECONDS = 60;
export const SESSION_DAYS = 14;
export const RESET_CODE_MINUTES = 15;
export const RESET_CODE_TRIES = 5;
/** Password reset links (all accounts) last this long and work once. */
export const RESET_LINK_MINUTES = 30;
/** Any account locks after this many wrong passwords in a row, and unlocks itself after LOCK_MINUTES. */
export const MAX_FAILED_SIGN_INS = 3;
export const LOCK_MINUTES = 10;
/** Admin sign-in: second step, a 6-digit code emailed to the admin. */
export const LOGIN_CODE_MINUTES = 10;
export const LOGIN_CODE_TRIES = 5;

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

/** Photos must be taken within this distance of the site pin (metres). */
export const SITE_RADIUS_M = 300;
