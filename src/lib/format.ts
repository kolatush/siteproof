export const ngn = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-GB");
export const gbp = (pence: number) =>
  "£" + (pence / 100).toLocaleString("en-GB", { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 });
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-01-12" -> "12 Jan 2027" */
export const fd = (iso?: string | null) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MON[m - 1]} ${y}`;
};
export const isoDate = (t: Date) => t.toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoDate(new Date(Date.parse(iso + "T00:00:00Z") + n * 86_400_000));
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
export const when = (t?: Date | null) =>
  t ? t.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }) : "";
/** A fee in its own currency (owner fees are in naira; older ones may be in pounds). */
export const money = (amount: number, currency: string) => (currency === "GBP" ? gbp(amount) : ngn(amount));
/** Owner fees in naira, counting older pound fees at the reporting rate. */
export const feeKobo = (f: { amount: number; currency: string }, ngnPerGbp: number) => (f.currency === "GBP" ? f.amount * ngnPerGbp : f.amount);

/** NINs are never shown in full on any screen, not even to the Super admin: only the last 4 digits. */
export const maskNin = (nin?: string | null) => (nin ? "•••••••" + nin.slice(-4) : "–");
