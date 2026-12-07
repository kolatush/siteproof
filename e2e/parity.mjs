// Prototype vs live parity: same menus, tiles and dashboard panels for every role.
// node e2e/parity.mjs <prototypeUrl> [liveUrl]   (live needs seed data; prototype is the published single file)
import { createRequire } from "node:module";
import pg from "pg";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const PROTO = process.argv[2] ?? "http://localhost:8765/index.html", LIVE = process.argv[3] ?? "http://localhost:3000";
const VENDOR = process.env.VENDOR; // optional local copies of React/htm when the CDN is unreachable
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://siteproof:siteproof@localhost:5432/siteproof" });
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const norm = (a) => a.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
const grab = (p, side) => p.evaluate((side) => {
  const t = (sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent);
  return { menu: t(side), tiles: t(".tiles .tile .k"), cards: t(".dash > .card h2, .dgrid > .card h2, .dgrid > section h2").map((x) => x.replace(/Work queue$/, "")) };
}, side);

async function proto(role, admin) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  if (VENDOR) await c.route(/cdnjs|jsdelivr|fonts\./, (r) => { const u = r.request().url(); const f = u.includes("leaflet") ? VENDOR + "leaflet-1.9.4/dist/leaflet.js" : u.includes("react-dom") ? VENDOR + "react-dom-18.3.1/package/umd/react-dom.development.js" : u.includes("/react/") ? VENDOR + "react-18.3.1/package/umd/react.development.js" : u.includes("htm") ? VENDOR + "htm-3.1.1/package/dist/htm.umd.js" : null; return f ? r.fulfill({ path: f, contentType: "text/javascript" }) : r.fulfill({ body: "", contentType: "text/css" }); });
  await p.goto(PROTO); await p.waitForTimeout(900);
  await p.click(`.tabs [data-role=${role}]`); await p.waitForTimeout(300);
  if (await p.locator(".demo-acct").count()) { await p.locator(".demo-acct button").first().click(); await p.getByRole("button", { name: "Sign in", exact: true }).click(); await p.waitForTimeout(400); if (await p.locator(".demo-otp").count()) { await p.click(".demo-otp button"); await p.getByRole("button", { name: "Verify and sign in" }).click(); await p.waitForTimeout(500); } }
  if (admin) { const v = await p.locator("#asel option", { hasText: admin }).first().getAttribute("value"); await p.selectOption("#asel", v); await p.waitForTimeout(400); }
  const r = await grab(p, ".side > button > span:first-child"); await c.close(); return r;
}
async function live(kind, id, pw) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  await p.goto(`${LIVE}${kind === "admin" ? "/admin" : "/signin/" + kind}`);
  await p.fill("#id", id); await p.fill("#password", pw); await p.getByRole("button", { name: "Sign in", exact: true }).click();
  if (kind !== "inspector") { await p.waitForURL(/step=code/); const b = (await db.query("select body from outbox where \"to\" = $1 order by created_at desc limit 1", [id])).rows[0].body; await p.fill("#code", b.match(/code is (\d{6})/)[1]); await p.getByRole("button", { name: "Verify and sign in" }).click(); }
  await p.waitForURL((u) => !/signin/.test(u.pathname)); await p.waitForTimeout(300);
  const r = await grab(p, ".side > a > span:first-child, .side > details > summary > span:first-child"); await c.close(); return r;
}
const CASES = [
  ["Owner", () => proto("owner"), () => live("owner", "adaeze@example.com", "Owner#2026")],
  ["Contractor", () => proto("contractor"), () => live("contractor", "emeka@emekabuilders.ng", "Build#2026")],
  ["Super admin", () => proto("admin", "Super admin"), () => live("admin", "ngozi@siteproof.ng", "Admin#2026")],
  ["Project admin", () => proto("admin", "Project admin"), () => live("admin", "tayo@siteproof.ng", "Admin#2026")],
  ["Finance admin", () => proto("admin", "Finance admin"), () => live("admin", "amaka@siteproof.ng", "Admin#2026")],
];
// Pre-login pages: same headings, field labels and buttons/links on the sign-in, forgot-password and sign-up cards.
const formGrab = (p, sel) => p.evaluate((sel) => {
  const box = document.querySelector(sel); if (!box) return { heads: ["(missing " + sel + ")"], labels: [], actions: [] };
  const t = (q) => [...box.querySelectorAll(q)].filter((e) => e.offsetParent !== null).map((e) => e.textContent);
  return { heads: t("h1, h2"), labels: t("label"), actions: t("button, a").filter((x) => !/^Use$|demo/i.test(x)) };
}, sel);
async function protoPre(role, step) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  if (VENDOR) await c.route(/cdnjs|jsdelivr|fonts\./, (r) => { const u = r.request().url(); const f = u.includes("leaflet") ? VENDOR + "leaflet-1.9.4/dist/leaflet.js" : u.includes("react-dom") ? VENDOR + "react-dom-18.3.1/package/umd/react-dom.development.js" : u.includes("/react/") ? VENDOR + "react-18.3.1/package/umd/react.development.js" : u.includes("htm") ? VENDOR + "htm-3.1.1/package/dist/htm.umd.js" : null; return f ? r.fulfill({ path: f, contentType: "text/javascript" }) : r.fulfill({ body: "", contentType: "text/css" }); });
  await p.goto(PROTO); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(900);
  await p.click(`.tabs [data-role=${role}]`); await p.waitForTimeout(400);
  if (step === "forgot") { await p.getByRole("button", { name: "Forgot password?" }).first().click(); await p.waitForTimeout(300); }
  if (step === "signup") { await p.getByRole("button", { name: "Create an owner account" }).first().click(); await p.waitForTimeout(400); }
  const r = await formGrab(p, step === "signup" ? ".signup > .card" : role === "inspector" ? ".phone .card, .phone section" : ".login > section.card"); await c.close(); return r;
}
async function livePre(path, sel) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  await p.goto(LIVE + path); await p.waitForTimeout(500);
  const r = await formGrab(p, sel); await c.close(); return r;
}
const PRE = [
  ["Owner sign-in", () => protoPre("owner"), () => livePre("/signin/owner", ".signcard")],
  ["Contractor sign-in", () => protoPre("contractor"), () => livePre("/signin/contractor", ".signcard")],
  ["Admin sign-in", () => protoPre("admin"), () => livePre("/admin", ".signcard")],
  ["Owner forgot password", () => protoPre("owner", "forgot"), () => livePre("/reset/owner", ".signcard")],
  ["Contractor forgot password", () => protoPre("contractor", "forgot"), () => livePre("/reset/contractor", ".signcard")],
  ["Owner sign-up", () => protoPre("owner", "signup"), () => livePre("/register", ".signup > .card")],
];
let bad = 0;
for (const [name, a, b] of PRE) {
  const P = await a(), L = await b();
  for (const k of ["heads", "labels", "actions"]) {
    const x = norm(P[k]), y = norm(L[k]);
    if (JSON.stringify(x) === JSON.stringify(y)) console.log(`✓ ${name} ${k} match (${x.length})`);
    else { bad++; console.log(`✗ ${name} ${k} differ\n   prototype: ${x.join(" | ")}\n   live:      ${y.join(" | ")}`); }
  }
}
for (const [name, a, b] of CASES) {
  const P = await a(), L = await b();
  for (const k of ["menu", "tiles", "cards"]) {
    const x = norm(P[k]), y = norm(L[k]);
    if (JSON.stringify(x) === JSON.stringify(y)) console.log(`✓ ${name} ${k} match (${x.length})`);
    else { bad++; console.log(`✗ ${name} ${k} differ\n   prototype: ${x.join(" | ")}\n   live:      ${y.join(" | ")}`); }
  }
}
await browser.close(); await db.end();
console.log(bad ? `${bad} difference(s)` : "Prototype and live match for every role.");
process.exit(bad ? 1 : 0);
