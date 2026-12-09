/* WhatsApp message templates, ready to submit to Meta when the WhatsApp Business account is connected.
   WhatsApp only lets a business start a conversation with a pre-approved template, so each notification that goes
   by WhatsApp becomes one template: the title as the header, the message as the body with {{1}}, {{2}}... where the
   details change, and "SiteProof" as the footer. Built from samples.ts so the words always match the other channels. */
import { SAMPLES } from "./samples";
import { whatsappText } from "./render";

export type WaTemplate = { name: string; category: "UTILITY" | "AUTHENTICATION"; language: "en_GB"; header: string; body: string; footer: string; headerExamples: string[]; bodyExamples: string[] };

/* The sample values that change from message to message. Longest first, so "Adaeze Okafor" wins over "Adaeze". */
const VARIABLE = [
  "SP-LAG-0042", "Lekki duplex", "Ground floor slab", "Emeka Builders", "Adaeze Okafor", "Engr. Seyi Ade", "seyi.ade", "Kola",
  "12 Jan 2027", "30 Sep 2027", "18 Dec 2026", "Due in 10 days", "in 10 days", "ESC-R-9F2A11C0", "ESC-R-4C81D2E7", "PAY-1A2B3C4D", "615204", "TKT-0007",
  "Receipt for setup fee", "6 stages", "₦48,500,000", "₦7,500,000", "₦4,500,000", "₦3,000,000", "₦45,000", "₦90,000", "40%", "phone call",
  "https://www.siteproofsolutions.com/join/demo", "https://www.siteproofsolutions.com/owner/projects/demo", "https://www.siteproofsolutions.com/contractor/projects/demo",
  "The site address doesn't match the land documents.", "Please allow two more weeks for the roof in the rainy season.",
  "notes on stage 3 · Lower the advance on roofing to 40%.", "Two columns on grid C are out of plumb. Recast them, then request a new inspection.",
  "Partial redo", "Rebar spacing at 250 mm, drawing says 150 mm", "Rebar re-spaced to 150 mm. Photos uploaded.",
  "Your receipt is now under Payments > Receipts.", "Receipt sent.",
].sort((a, b) => b.length - a.length);

const snake = (k: string) => "sp_" + k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());

function templatise(text: string) {
  const examples: string[] = [];
  let out = text;
  // Find each variable's first position, then number them in reading order.
  const hits: { v: string; at: number }[] = [];
  for (const v of VARIABLE) { const at = out.indexOf(v); if (at >= 0 && !hits.some((h) => at < h.at + h.v.length && h.at < at + v.length)) hits.push({ v, at }); }
  hits.sort((a, b) => a.at - b.at);
  hits.forEach((h, i) => { examples.push(h.v); out = out.split(h.v).join(`{{${i + 1}}}`); });
  return { out, examples };
}

export function whatsappTemplates(appUrl = "https://www.siteproofsolutions.com"): WaTemplate[] {
  return SAMPLES.filter((s) => s.channels.includes("WhatsApp")).map((s) => {
    const lines = whatsappText({ ...s.notice, greet: undefined }, { appUrl }).split("\n\n");
    const header = lines[0].replace(/^\*|\*$/g, "");
    const { out: body, examples } = templatise(lines.slice(1, -1).join("\n\n"));
    const h = templatise(header);
    // One-time sign-in codes must use Meta's Authentication category; everything else is Utility.
    return { name: snake(s.key), category: s.key === "signinCode" || s.key === "whatsappCode" ? "AUTHENTICATION" : "UTILITY", language: "en_GB", header: h.out, body, footer: "SiteProof", headerExamples: h.examples, bodyExamples: examples };
  });
}
