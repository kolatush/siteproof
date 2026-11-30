// Browser walkthrough against a running server with seed data: node e2e/run.mjs [baseUrl]
import { createRequire } from "node:module";
import pg from "pg";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const BASE = process.argv[2] ?? "http://localhost:3000";
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://siteproof:siteproof@localhost:5432/siteproof" });
const shots = process.env.SHOTS ?? "e2e/shots";
const errors = [];
let n = 0;
const ok = (c, m) => { if (!c) throw new Error("FAILED: " + m); console.log("✓", m); n++; };

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function ctx(w = 1280, extra = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: 900 }, ...extra });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { c, p };
}
const signIn = async (p, kind, id, pw) => {
  await p.goto(`${BASE}${kind === "inspector" ? "/inspector/signin" : "/signin/" + kind}`);
  await p.fill("#id", id); await p.fill("#password", pw);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.waitForURL((u) => !/signin/.test(u.pathname));
};
const click = async (p, name) => { await p.getByRole("button", { name, exact: true }).first().click(); await p.waitForTimeout(600); };
const wide = async (p) => p.evaluate(() => document.documentElement.scrollWidth);

// Owner
{
  const { c, p } = await ctx();
  await signIn(p, "owner", "adaeze@example.com", "Owner#2026");
  ok(await p.getByText("Due within 10 days").isVisible(), "owner sees due-soon card");
  await p.screenshot({ path: `${shots}/owner-dash.png`, fullPage: true });
  await p.getByRole("link", { name: "Open" }).first().click(); await p.waitForLoadState();
  ok(await p.getByText("Project due").first().isVisible(), "owner project shows project due date");
  await p.screenshot({ path: `${shots}/owner-project.png`, fullPage: true });
  await c.close();
}
// Contractor, on a phone
{
  const { c, p } = await ctx(390);
  await signIn(p, "contractor", "emeka@emekabuilders.ng", "Build#2026");
  ok(await p.getByText(/Due in \d+ days/).first().isVisible(), "contractor is flagged about a stage due within 10 days");
  ok((await wide(p)) <= 390, "contractor dashboard fits a 390px phone");
  await p.screenshot({ path: `${shots}/contractor-phone.png`, fullPage: true });
  await p.goto(`${BASE}/contractor/dates`);
  ok(await p.getByText("Dates approved").first().isVisible(), "contractor dates page shows approval");
  await c.close();
}
// Payments: Project admin verifies, Finance confirms, Project admin can't confirm
{
  const { c, p } = await ctx();
  await signIn(p, "admin", "tayo@siteproof.ng", "Admin#2026");
  await p.goto(`${BASE}/admin/payments?f=pending`);
  await click(p, "Verify payment");
  ok(await p.getByText("Tick the box").isVisible(), "verify needs the confirm tick");
  await p.locator("input[name=sure]").first().check(); await click(p, "Verify payment");
  ok(await p.locator(".toast").getByText("Verified. A different admin").isVisible(), "project admin verified funding");
  ok((await p.getByRole("link", { name: "Earnings" }).count()) === 0, "project admin has no Earnings page");
  await p.goto(`${BASE}/admin/earnings`); ok(/404|not be found/i.test(await p.content()), "project admin blocked from earnings URL");
  await c.close();
  const f = await ctx();
  await signIn(f.p, "admin", "amaka@siteproof.ng", "Admin#2026");
  await f.p.goto(`${BASE}/admin/payments?f=verified`);
  await f.p.locator("input[name=sure]").first().check(); await click(f.p, "Confirm funds held");
  ok(await f.p.getByText("Confirmed.").isVisible(), "finance admin confirmed funds held");
  await f.p.goto(`${BASE}/admin/earnings`);
  ok(await f.p.getByText("Company share").first().isVisible(), "finance sees company earnings");
  await f.p.screenshot({ path: `${shots}/earnings.png`, fullPage: true });
  await f.c.close();
}
// Owners and contractors page
{
  const { c, p } = await ctx();
  await signIn(p, "admin", "amaka@siteproof.ng", "Admin#2026");
  await p.goto(`${BASE}/admin/relationships`);
  ok(await p.getByRole("heading", { name: "Adaeze Okafor" }).isVisible() && await p.getByRole("heading", { name: "Tunde Bakare" }).isVisible(), "relationships page lists owners");
  ok(await p.getByText("Sola Build").first().isVisible(), "owner rows show their contractors");
  await p.screenshot({ path: `${shots}/relationships.png`, fullPage: true });
  await p.getByRole("link", { name: "Contractor", exact: true }).click(); await p.waitForURL(/v=contractor/); await p.waitForTimeout(500);
  ok(await p.getByRole("heading", { name: /Emeka Nwosu/ }).isVisible(), "grouping by contractor works");
  await p.fill("#q", "Yaba"); await p.getByRole("button", { name: "Filter" }).click(); await p.waitForURL(/q=Yaba/); await p.waitForTimeout(500);
  ok((await p.locator("tbody tr").count()) >= 1 && !(await p.getByText("4-bed bungalow").count()), "search filters the list");
  await c.close();
  const m = await ctx(390);
  await signIn(m.p, "admin", "ngozi@siteproof.ng", "Admin#2026");
  await m.p.goto(`${BASE}/admin/relationships`);
  ok((await wide(m.p)) <= 390, "relationships page fits a 390px phone");
  await m.c.close();
}
// Contractor requests inspection, project admin assigns, inspector submits from site
{
  const { c, p } = await ctx();
  await signIn(p, "contractor", "emeka@emekabuilders.ng", "Build#2026");
  await p.getByRole("link", { name: "Open stage" }).first().click(); await p.waitForLoadState();
  await click(p, "Request inspection");
  ok(await p.getByText("Inspection requested").first().isVisible(), "contractor requested inspection");
  await c.close();
  const a = await ctx();
  await signIn(a.p, "admin", "tayo@siteproof.ng", "Admin#2026");
  await a.p.goto(`${BASE}/admin`); await a.p.getByRole("link", { name: "Open" }).first().click(); await a.p.waitForLoadState();
  await a.p.locator("select[name=inspectorId]").first().selectOption({ label: "Funmi Adeyemi" });
  await click(a.p, "Assign inspector");
  ok(await a.p.getByText("Inspector assigned").isVisible(), "project admin assigned an inspector");
  await a.c.close();
}
// Inspector: location denied gate, then sign in with location, push banner, submit
{
  const d = await ctx(390, { permissions: [] });
  await signIn(d.p, "inspector", "funmi.adeyemi", "Inspect#2026");
  await d.p.waitForTimeout(1500);
  ok(await d.p.getByText("Turn on location").isVisible(), "inspector app blocks without location");
  await d.c.close();
  const { c, p } = await ctx(390, { permissions: ["geolocation"], geolocation: { latitude: 6.4699, longitude: 3.5853 } });
  await p.goto(`${BASE}/inspector`);
  ok(/signin/.test(p.url()), "inspector must sign in every time (new browser session)");
  await signIn(p, "inspector", "funmi.adeyemi", "Inspect#2026");
  await p.waitForTimeout(1500);
  ok(await p.locator(".banner").isVisible(), "push notification shown in the inspector app");
  await p.getByRole("link", { name: "Start" }).first().click(); await p.waitForLoadState(); await p.waitForTimeout(800);
  const img = (k) => ({ name: `site${k}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, k, 0xff, 0xd9]) });
  await p.setInputFiles("#photos", [0, 1, 2, 3].map(img));
  await p.fill("#notes", "Strip foundation checked for depth, rebar spacing and cover.");
  await p.screenshot({ path: `${shots}/inspector-report.png`, fullPage: true });
  await click(p, "Submit report"); await p.waitForURL(/submitted=1/);
  ok(await p.getByText("Report submitted").isVisible(), "inspector submitted report with GPS photos");
  ok((await wide(p)) <= 390, "inspector app fits a 390px phone");
  await c.close();
}
// Inspector idle timeout (server side): an idle session is refused
{
  const { c, p } = await ctx(390, { permissions: ["geolocation"], geolocation: { latitude: 6.4699, longitude: 3.5853 } });
  await signIn(p, "inspector", "bayo.ogun", "Inspect#2026");
  await db.query("update sessions set last_seen_at = now() - interval '61 seconds'");
  await p.goto(`${BASE}/inspector`);
  ok(/signin/.test(p.url()), "inspector signed out after a minute without activity");
  await c.close();
}
// Password reset by emailed code
{
  const { c, p } = await ctx();
  await p.goto(`${BASE}/reset/owner`);
  await p.fill("#rid", "adaeze@example.com"); await click(p, "Email me a code");
  const { rows } = await db.query("select body from outbox where \"to\" = 'adaeze@example.com' order by created_at desc limit 1");
  const code = rows[0].body.match(/code is (\d{6})/)[1];
  await p.fill("#code", code); await p.fill("#pw", "Owner#2027"); await p.fill("#pw2", "Owner#2027"); await click(p, "Change password");
  ok(await p.getByText("Password changed").isVisible(), "owner reset password with emailed code");
  await signIn(p, "owner", "adaeze@example.com", "Owner#2027");
  ok(/\/owner/.test(p.url()), "owner signed in with new password");
  await c.close();
}
await browser.close(); await db.end();
console.log(`\n${n} checks passed. Console errors: ${errors.length ? JSON.stringify(errors) : "none"}`);
if (errors.length) process.exit(1);
