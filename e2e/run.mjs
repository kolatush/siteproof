// Browser walkthrough against a running server with seed data: node e2e/run.mjs [baseUrl]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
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
  const c = await browser.newContext({ viewport: { width: w, height: 900 }, acceptDownloads: true, ...extra });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { c, p };
}
const lastBody = async (to) => (await db.query("select body from outbox where \"to\" = $1 order by created_at desc limit 1", [to])).rows[0]?.body ?? "";
const signIn = async (p, kind, id, pw) => {
  await p.goto(`${BASE}${kind === "inspector" ? "/inspector/signin" : kind === "admin" ? "/admin" : "/signin/" + kind}`);
  await p.fill("#id", id); await p.fill("#password", pw);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  if (kind !== "inspector") {
    await p.waitForURL(/step=code/);
    const code = (await lastBody(id)).match(/code is (\d{6})/)[1];
    await p.fill("#code", code);
    await p.getByRole("button", { name: "Verify and sign in" }).click();
  }
  await p.waitForURL((u) => !/signin/.test(u.pathname));
};
const click = async (p, name) => { await p.getByRole("button", { name, exact: true }).first().click(); await p.waitForTimeout(600); };
const wide = async (p) => p.evaluate(() => document.documentElement.scrollWidth);

// Owner sign-up: same two steps as the prototype
{
  const { c, p } = await ctx();
  await p.goto(`${BASE}/register`);
  ok(await p.getByRole("heading", { name: "Create your owner account" }).isVisible() && await p.locator(".signup-photo").isVisible(), "sign-up page matches the prototype heading and photo");
  ok((await p.locator(".wsteps span").allTextContents()).join("|") === "1. Your details|2. Verify identity", "sign-up shows the two steps");
  await p.fill("#s-name", "Chioma Test"); await p.fill("#s-email", "chioma.signup@x.test");
  await p.selectOption("#s-country", "Canada");
  ok(await p.inputValue("#s-dial") === "CA", "the WhatsApp country code follows the country you live in");
  await p.selectOption("#s-dial", "GB"); await p.fill("#s-phone", "07700 900123"); await p.fill("#s-password", "Owner#2026");
  await click(p, "Continue");
  ok(await p.getByText("Confirm your WhatsApp number").isVisible(), "the WhatsApp number must be confirmed with a code");
  await click(p, "Send code"); await p.waitForTimeout(800);
  const waCode = (await db.query("select body from outbox where channel = 'WhatsApp' and \"to\" = '+447700900123' order by created_at desc limit 1")).rows[0]?.body.match(/\b\d{6}\b/)?.[0];
  await p.fill('input[aria-label="Code from WhatsApp"]', waCode ?? ""); await click(p, "Confirm"); await p.waitForTimeout(800);
  ok(await p.getByText("WhatsApp number confirmed").isVisible(), "the code from WhatsApp confirms the number");
  await click(p, "Continue");
  ok(await p.getByText("Please accept the privacy notice").isVisible(), "privacy consent is required");
  await p.locator("input[name=consent]").check(); await click(p, "Continue");
  ok(await p.locator("#s-nin").isVisible() && await p.getByRole("button", { name: "Create account" }).isDisabled(), "step 2 asks for NIN and BVN; Create account waits for verification");
  await p.fill("#s-nin", "12345678000"); await p.fill("#s-bvn", "22123456789"); await click(p, "Verify identity"); await p.waitForTimeout(800);
  ok(await p.getByText(/NIN: Failed/).isVisible(), "a failing NIN is shown");
  await p.fill("#s-nin", "12345678901"); await click(p, "Verify identity"); await p.waitForTimeout(800);
  ok(await p.getByText("NIN: Verified").isVisible() && await p.getByText("BVN: Verified").isVisible(), "NIN and BVN verify");
  await click(p, "Create account"); await p.waitForURL(/\/owner/);
  const u = (await db.query("select country, phone, phone_verified_at, privacy_consent_at from users where email = 'chioma.signup@x.test'")).rows[0];
  ok(u?.country === "Canada" && u?.phone === "+447700900123" && !!u?.phone_verified_at && !!u?.privacy_consent_at, "account created with country, confirmed WhatsApp number and privacy consent recorded");
  await c.close();
}
// Owner and contractor two-step sign-in: password, then a 6-digit emailed code
{
  const { c, p } = await ctx();
  await p.goto(`${BASE}/signin/owner`);
  ok(await p.getByText("Owner account · two-step verification").isVisible(), "owner sign-in says it uses two-step verification");
  await p.fill("#id", "adaeze@example.com"); await p.fill("#password", "Owner#2026"); await click(p, "Sign in");
  await p.waitForURL(/\/signin\/owner\?step=code/);
  ok(await p.getByRole("heading", { name: "Two-step verification" }).isVisible(), "owner is asked for the emailed code after the password");
  const mail = await lastBody("adaeze@example.com");
  ok(/Your sign-in code/.test(mail) && /Your code is \d{6}/.test(mail), "owner gets the sign-in code by email");
  await p.fill("#code", "000000" === mail.match(/code is (\d{6})/)[1] ? "111111" : "000000"); await click(p, "Verify and sign in");
  ok(await p.getByText("That code is not right. 2 tries left.").isVisible(), "a wrong code is refused with tries left");
  await click(p, "Back to sign in"); await p.waitForURL(/\/signin\/owner$/);
  ok(await p.locator("#password").isVisible(), "Back to sign in returns to the owner password step");
  await p.goto(`${BASE}/owner`);
  ok(/signin|\/$/.test(new URL(p.url()).pathname) || !(await p.locator(".bell").count()), "no session without the code");
  await c.close();
  const k = await ctx();
  await signIn(k.p, "contractor", "emeka@emekabuilders.ng", "Build#2026");
  ok(/\/contractor/.test(k.p.url()), "contractor signs in with password and emailed code");
  await k.c.close();
}
// Owner
{
  const { c, p } = await ctx();
  await signIn(p, "owner", "adaeze@example.com", "Owner#2026");
  ok((await p.locator(".duecard").count()) === 0, "owner dashboard has no due-date banner");
  ok(await p.locator(".ptitle .sm").isVisible(), "page title shows today's date");
  await p.locator(".bell").click(); await p.waitForTimeout(300);
  ok(await p.locator(".bellpop").getByText("Due within 10 days").isVisible() && (await p.locator(".bellpop .kv").count()) > 0, "alert bell opens due dates and alerts");
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  ok((await p.locator(".bellpop").count()) === 0, "alert bell closes on Escape");
  ok(await p.getByRole("heading", { name: "Latest inspections" }).isVisible() && (await p.locator(".strack li").count()) > 0 && await p.getByRole("heading", { name: "Where your money is" }).isVisible(), "owner dashboard shows inspections, money and stage progress");
  await p.screenshot({ path: `${shots}/owner-dash.png`, fullPage: true });
  // The project with approved dates (newest projects are listed first)
  await p.locator("div.row.between", { has: p.getByText("SP-LAG-2026-0001", { exact: true }) }).getByRole("link", { name: "Open", exact: true }).click(); await p.waitForURL(/owner\/projects\//);
  ok(await p.getByText("Project due").first().isVisible(), "owner project shows project due date");
  await p.screenshot({ path: `${shots}/owner-project.png`, fullPage: true });
  await c.close();
}
// Contractor, on a phone
{
  const { c, p } = await ctx(390);
  await signIn(p, "contractor", "emeka@emekabuilders.ng", "Build#2026");
  await p.locator(".bell").click(); await p.waitForTimeout(300);
  ok(await p.locator(".bellpop").getByText(/Due in \d+ days/).first().isVisible(), "contractor is flagged in the alert bell about a stage due within 10 days");
  const bx = await p.locator(".bellpop").boundingBox();
  ok(bx.x >= 0 && bx.x + bx.width <= 390, "alert panel fits a 390px phone");
  await p.screenshot({ path: `${shots}/contractor-bell-phone.png` });
  await p.locator("main h1").click(); await p.waitForTimeout(200);
  ok((await p.locator(".bellpop").count()) === 0, "alert panel closes on an outside tap");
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
  ok(!(await p.locator("body>.top").isVisible()) && await p.locator(".side .sidebrand").isVisible(), "empty top band is gone, logo sits at the top of the sidebar");
  { const y = await p.locator(".ahead h1").evaluate((e) => e.getBoundingClientRect().top); ok(y < 60, "page title sits at the top of the page (" + Math.round(y) + "px)"); }
  ok(await p.locator(".wrap.adm .hello").isVisible(), "admin dashboard uses the admin theme");
  await p.locator(".tile.drill", { hasText: "Payments to verify" }).click(); await p.waitForURL(/payments\?f=pending/);
  ok(true, "Payments to verify figure drills down to the payments waiting for verification");
  await p.goto(`${BASE}/admin`);
  await p.locator(".hb.drill", { hasText: "Awaiting funding" }).click(); await p.waitForURL(/projects\?sg=funding/);
  ok(await p.locator("p.sm b", { hasText: "Awaiting funding" }).isVisible(), "stage bar drills down to the matching projects");
  await p.goto(`${BASE}/admin/payments?f=pending`);
  ok(await p.getByText("A Finance or Super admin verifies escrow funding.").first().isVisible() && (await p.getByRole("button", { name: "Verify funds held" }).count()) === 0, "project admin can't verify escrow funding");
  ok((await p.getByRole("link", { name: "Earnings" }).count()) === 0 && (await p.getByRole("link", { name: "Financial reports" }).count()) === 0, "project admin has no Earnings or Financial reports page");
  ok((await p.request.get(`${BASE}/api/reports?r=pl&p=all&format=pdf`)).status() === 404, "project admin can't export financial reports");
  await p.goto(`${BASE}/admin/earnings`); ok(/404|not be found/i.test(await p.content()), "project admin blocked from earnings URL");
  await c.close();
  const f = await ctx();
  await signIn(f.p, "admin", "amaka@siteproof.ng", "Admin#2026");
  await f.p.goto(`${BASE}/admin/payments?f=pending`);
  await click(f.p, "Verify funds held");
  ok(await f.p.getByText("Tick the box").first().isVisible(), "verifying funding needs the confirm tick");
  await f.p.locator("input[name=sure]").first().check(); await click(f.p, "Verify funds held");
  ok(await f.p.getByText("Funding verified. The stage has started.").first().isVisible(), "finance admin verified the escrow funding");
  await f.p.goto(`${BASE}/admin/earnings`);
  ok(await f.p.getByText("Company share").first().isVisible(), "finance sees company earnings");
  await f.p.screenshot({ path: `${shots}/earnings.png`, fullPage: true });
  ok((await f.p.getByRole("link", { name: "Audit log" }).count()) === 0, "finance admin has no Audit log menu");
  await f.p.goto(`${BASE}/admin/audit`); ok(/404|not be found/i.test(await f.p.content()), "finance admin blocked from the audit log URL");
  await f.p.goto(`${BASE}/admin/reports`);
  ok(await f.p.getByRole("heading", { name: "Profit and loss" }).isVisible() && await f.p.getByText("Net profit").isVisible(), "finance admin sees financial reports");
  await f.p.selectOption("#rep-k", "all"); await f.p.selectOption("#rep-p", "year"); await click(f.p, "Show report");
  ok((await f.p.locator("table.rep").count()) === 8, "full pack shows all 8 reports");
  for (const [name, ext, magic] of [["Export to Excel", "xlsx", "PK"], ["Export to PDF", "pdf", "%PDF"]]) {
    const [d] = await Promise.all([f.p.waitForEvent("download"), f.p.getByRole("link", { name }).click()]);
    const file = `${shots}/${d.suggestedFilename()}`; await d.saveAs(file);
    ok(readFileSync(file).subarray(0, magic.length).toString("latin1") === magic && d.suggestedFilename().endsWith(ext), `exports the reports as ${ext}: ${d.suggestedFilename()}`);
  }
  await f.p.selectOption("#rep-j", { index: 1 }); await click(f.p, "Show report");
  const code = (await f.p.locator("#rep-j option:checked").innerText()).split(" · ")[0];
  ok((await f.p.locator("table.rep").count()) === 8 && (await f.p.locator("section.card h2", { hasText: code }).count()) === 8, `reports filter by project (${code})`);
  {
    const [d] = await Promise.all([f.p.waitForEvent("download"), f.p.getByRole("link", { name: "Export to PDF" }).click()]);
    ok(d.suggestedFilename().includes(code), `project export is named for the project: ${d.suggestedFilename()}`);
  }
  await f.c.close();
}
// Contractor join page: bank account for stage payments is compulsory
{
  const { rows: [pj] } = await db.query("select id from projects where code = 'SP-LAG-2026-0002'");
  const { c, p } = await ctx(390);
  await p.goto(`${BASE}/join/${pj.id}`);
  ok(await p.getByRole("heading", { name: /Bank account for stage payments/ }).isVisible() && await p.locator("#bank[required]").count() === 1 && await p.locator("#account[required]").count() === 1 && await p.locator("#accountName[required]").count() === 1, "contractor join form requires bank, account number and account name");
  ok((await wide(p)) <= 390, "contractor join form fits a phone");
  await c.close();
}
// Contractor sign-in: open an invite with the Project ID and code (as in the prototype)
{
  const { c, p } = await ctx();
  await p.goto(`${BASE}/signin/contractor`);
  ok(await p.getByRole("heading", { name: "Sign in" }).isVisible() && await p.getByText("Contractor account").isVisible() && await p.locator(".appicon").isVisible(), "contractor sign-in card matches the prototype");
  await p.fill("input[name=pid]", "SP-LAG-2026-0002"); await p.fill("input[name=code]", "000000"); await click(p, "Open invite");
  ok(await p.getByText("don't match an open invite").isVisible(), "a wrong invite code is refused");
  const code = (await lastBody("sola@solabuild.ng")).match(/code(?: is)? (\d{6})/)[1];
  await p.fill("input[name=code]", code); await click(p, "Open invite"); await p.waitForURL(/\/join\//);
  ok((await p.inputValue("#code")) === code, "Open invite goes to the join page with the code filled in");
  await p.goto(`${BASE}/reset/owner`);
  ok(await p.getByRole("heading", { name: "Forgot password" }).isVisible() && await p.getByRole("link", { name: "Back to sign in" }).isVisible(), "forgot password card matches the prototype");
  await c.close();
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
  { const ban = await p.locator(".fundban").first().innerText().catch(() => "");
    ok(/is funded\..*held by the escrow partner since .*You can start work/s.test(ban), "contractor dashboard shows the funded-stage banner"); }
  ok(await p.locator(".q", { hasText: /is funded\. Start work/ }).locator(".ok", { hasText: /^Funded / }).first().isVisible(), "Needs you shows the funded date");
  ok(await p.locator(".note", { hasText: /is funded\. The escrow partner holds/ }).first().isVisible(), "contractor got the funded alert");
  await p.screenshot({ path: `${shots}/contractor-funded.png`, fullPage: true });
  await p.goto(`${BASE}/contractor/payments`);
  ok(await p.locator(".chip.done", { hasText: /^Funded .*held by partner/ }).first().isVisible(), "Payments shows the stage as funded with its date");
  await p.goto(`${BASE}/contractor/projects`);
  ok(await p.locator(".chip.done", { hasText: "Funded, start work" }).first().isVisible(), "My projects shows Funded, start work");
  await p.goto(`${BASE}/contractor`);
  await p.getByRole("link", { name: "Request inspection" }).first().click(); await p.waitForURL(/contractor\/projects\//);
  await click(p, "Request inspection");
  ok(await p.getByText("Inspection requested").first().isVisible(), "contractor requested inspection");
  await c.close();
  const a = await ctx();
  await signIn(a.p, "admin", "tayo@siteproof.ng", "Admin#2026");
  await a.p.goto(`${BASE}/admin/queue`); await a.p.getByRole("link", { name: "Open", exact: true }).first().click(); await a.p.waitForURL(/admin\/projects\//);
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
  ok(await p.locator(".geomatch.pass", { hasText: "Location match: Passed" }).isVisible(), "inspector sees the location match before submitting");
  { const far = await ctx(390, { permissions: ["geolocation"], geolocation: { latitude: 6.4708, longitude: 3.5852 } });
    await signIn(far.p, "inspector", "funmi.adeyemi", "Inspect#2026"); await far.p.goto(p.url()); await far.p.locator(".geomatch").waitFor({ timeout: 15000 }).catch(() => {});
    ok(await far.p.locator(".geomatch.fail", { hasText: "Too far from the site" }).isVisible(), "inspector form warns when more than 50 m from the pin");
    await far.p.screenshot({ path: `${shots}/inspector-too-far.png`, fullPage: true });
    await far.c.close(); }
  await p.screenshot({ path: `${shots}/inspector-report.png`, fullPage: true });
  await click(p, "Submit report"); await p.waitForURL(/submitted=1/);
  ok(await p.getByText("Report submitted").isVisible(), "inspector submitted report with GPS photos");
  ok((await wide(p)) <= 390, "inspector app fits a 390px phone");
  await c.close();
  const pid = (await db.query("select project_id from inspections where status = 'submitted' order by submitted_at desc limit 1")).rows[0].project_id;
  const a = await ctx();
  await signIn(a.p, "admin", "tayo@siteproof.ng", "Admin#2026");
  await a.p.goto(`${BASE}/admin/projects/${pid}`);
  ok(await a.p.locator(".geomatch.pass", { hasText: /Location match: Passed.*within \d+ m of the site pin the owner set \(limit 50 m\)/s }).first().isVisible(), "submitted report shows the location match");
  ok(await a.p.getByText("✓ On site").first().isVisible(), "report lists each capture's distance from the pin");
  ok(/location match passed \(furthest \d+ m, limit 50 m\)/.test((await db.query("select detail from audit_log where action = 'Report submitted' order by at desc limit 1")).rows[0].detail), "audit log records the location match");
  await a.c.close();
}
// Inspector idle timeout (server side): an idle session is refused
{
  const { c, p } = await ctx(390, { permissions: ["geolocation"], geolocation: { latitude: 6.4699, longitude: 3.5853 } });
  await signIn(p, "inspector", "bayo.ogun", "Inspect#2026");
  await db.query("update sessions set last_seen_at = now() - interval '301 seconds'");
  // The app may already be redirecting itself to sign-in, which can abort this navigation; either way it must end on sign-in.
  await p.goto(`${BASE}/inspector`).catch(() => {});
  await p.waitForURL(/signin/, { timeout: 5000 });
  ok(/signin/.test(p.url()), "inspector signed out after 5 minutes without activity");
  await c.close();
}
// Password reset by a one-time emailed link
{
  const { c, p } = await ctx();
  await p.goto(`${BASE}/reset/owner`);
  await p.fill("#rid", "adaeze@example.com"); await click(p, "Email me a reset link");
  ok(await p.getByText("Check your inbox for the reset link").isVisible(), "reset link requested");
  const link = (await lastBody("adaeze@example.com")).match(/(https?:\/\/\S+\/reset\/new\?t=[\w-]+)/)[1];
  await p.goto(link);
  await p.fill("#pw", "Owner#2027"); await p.fill("#pw2", "Owner#2027"); await click(p, "Change password");
  ok(await p.getByText("Password changed").first().isVisible(), "owner chose a new password from the emailed link");
  await p.goto(link);
  ok(await p.getByText("already been used").isVisible(), "reset link works only once");
  await signIn(p, "owner", "adaeze@example.com", "Owner#2027");
  ok(/\/owner/.test(p.url()), "owner signed in with new password");
  await c.close();
}
// Lock after 3 failed sign-ins; Super admin unlocks from Accounts and sign-in
{
  const { c, p } = await ctx();
  await p.goto(`${BASE}/signin/contractor`);
  for (let i = 0; i < 3; i++) { await p.fill("#id", "emeka@emekabuilders.ng"); await p.fill("#password", "wrong" + i); await click(p, "Sign in"); }
  ok(await p.getByText("locked after 3 failed sign-ins").isVisible(), "account locks after 3 failed sign-ins");
  await p.fill("#id", "emeka@emekabuilders.ng"); await p.fill("#password", "Build#2026"); await click(p, "Sign in");
  ok(/signin/.test(p.url()) && await p.getByText("locked").first().isVisible(), "locked account can't sign in with the right password");
  const a = await ctx();
  await signIn(a.p, "admin", "ngozi@siteproof.ng", "Admin#2026");
  await a.p.goto(`${BASE}/admin/accounts?f=locked`);
  ok(await a.p.getByText("Emeka").first().isVisible(), "Super admin sees the locked contractor");
  await a.p.screenshot({ path: `${shots}/accounts.png`, fullPage: true });
  await click(a.p, "Unlock");
  ok(await a.p.getByText("No accounts match").isVisible(), "Super admin unlocked the account");
  await a.p.goto(`${BASE}/admin/accounts?f=admin`);
  const superRow = a.p.locator("tr", { hasText: "ngozi@siteproof.ng" });
  ok(await superRow.getByText("This is you").isVisible() && !(await superRow.getByText("Send reset link").count()), "no reset link for the Super admin's own account");
  ok((await a.p.locator("tr", { hasText: "tayo@siteproof.ng" }).getByRole("button", { name: "Send reset link" }).count()) === 1, "Super admin can send a reset link to a Project admin");
  await a.c.close();
  await signIn(p, "contractor", "emeka@emekabuilders.ng", "Build#2026");
  ok(/\/contractor/.test(p.url()), "unlocked contractor signs in");
  await c.close();
}
// Project admin can't open Accounts and sign-in
{
  const { c, p } = await ctx();
  await signIn(p, "admin", "tayo@siteproof.ng", "Admin#2026");
  const r = await p.goto(`${BASE}/admin/accounts`);
  ok(r.status() === 404, "Accounts and sign-in is for the Super admin only");
  await c.close();
}
// Public site
{
  const { c, p } = await ctx(1280);
  await p.goto(`${BASE}/`);
  ok(await p.getByRole("heading", { name: "Build at home, from anywhere" }).isVisible(), "landing page headline");
  ok(await p.locator(".powered a[href=\"https://stratvanta.com\"]").innerText() === "stratvanta.com", "Powered by stratvanta.com shows on every page");
  ok(await p.locator('link[rel="icon"][href*="favicon.ico"]').count() === 1 && (await p.request.get(`${BASE}/favicon.ico`)).ok(), "SiteProof logo is the browser tab icon");
  ok((await p.locator('a[href*="admin"]').count()) === 0, "public site has no admin link");
  ok((await p.locator(".slides img").count()) >= 9, "landing photo slideshows");
  ok(await p.getByText("Free for contractors and inspectors.").first().isVisible(), "free badge");
  ok((await p.locator("#fees").count()) === 0, "fees are not on the home page");
  ok((await p.locator('#contact a[href="mailto:info@siteproofsolutions.com"]').count()) === 1, "contact shows the support email");
  await p.locator(".lpnav").getByRole("link", { name: "Pricing" }).click(); await p.waitForURL(/\/pricing/);
  ok(await p.getByRole("heading", { name: "Simple pricing, set in naira" }).isVisible() && (await p.locator(".pcard").count()) === 3, "Pricing page shows the three plans");
  ok(await p.locator(".pcard.featured").getByText("₦600,000").isVisible(), "pricing in naira");
  await p.selectOption("#lp-cur", "GBP");
  ok(await p.locator(".pcard.featured").getByText(/£334\.\d\d/).isVisible(), "pricing shown in pounds");
  await p.selectOption("#lp-cur", "NGN");
  await p.screenshot({ path: `${shots}/pricing.png`, fullPage: true });
  await p.locator(".lpnav").getByRole("link", { name: "FAQs" }).click(); await p.waitForURL((u) => u.pathname === "/");
  await p.waitForTimeout(500);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.getByRole("link", { name: "Inspector app (download)" }).click(); await p.waitForTimeout(800);
  ok(await p.evaluate(() => { const r = document.querySelector("#getapp h2").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), "Inspector app sign-in option goes to the download section");
  await p.getByRole("button", { name: "Apply to inspect" }).click();
  await p.fill("#ap-name", "Kunle Bello"); await p.fill("#ap-email", "kunle@example.com"); await p.fill("#ap-phone", "08030000000"); await p.fill("#ap-certName", "HND Building Technology");
  await click(p, "Send application");
  ok(await p.getByText("We've got your application").first().isVisible(), "Apply to inspect sends an application");
  await p.screenshot({ path: `${shots}/landing.png`, fullPage: true });
  const m = await ctx(390);
  await m.p.goto(`${BASE}/`);
  ok((await wide(m.p)) <= 390, "landing page fits a 390px phone");
  await m.p.goto(`${BASE}/pricing`);
  ok((await wide(m.p)) <= 390, "Pricing page fits a 390px phone");
  await m.p.goto(`${BASE}/inspector/signin`);
  ok((await wide(m.p)) <= 390, "inspector sign-in with background fits a phone");
  await m.p.screenshot({ path: `${shots}/inspector-signin.png` });
  await m.c.close();
  const a = await ctx();
  await signIn(a.p, "admin", "ngozi@siteproof.ng", "Admin#2026");
  await a.p.goto(`${BASE}/admin/inspectors/onboard`);
  await a.p.locator(".kv", { hasText: "Kunle Bello" }).getByRole("button", { name: "Use in invite form" }).click();
  await a.p.waitForURL(/app=/);
  ok((await a.p.inputValue("#iemail")) === "kunle@example.com", "website application fills the inspector invite form");
  await a.c.close();
  await c.close();
}
// My profile: change password; one Accounts and admins page; credentials compulsory for inspectors
{
  const { c, p } = await ctx();
  await signIn(p, "contractor", "emeka@emekabuilders.ng", "Build#2026");
  await p.getByRole("link", { name: "My profile" }).click(); await p.waitForURL(/\/contractor\/profile/);
  ok(await p.getByRole("heading", { name: "Password and sign-in" }).isVisible(), "contractor has a My profile page with password and sign-in");
  await click(p, "Change password");
  await p.fill("#cp-cur", "wrong#2026"); await p.fill("#cp-np", "Build#2027"); await p.fill("#cp-np2", "Build#2027"); await click(p, "Save new password");
  ok(await p.getByText("current password is not right").isVisible(), "wrong current password is refused");
  await p.fill("#cp-cur", "Build#2026"); await p.fill("#cp-np", "Build#2027"); await p.fill("#cp-np2", "Build#2027"); await click(p, "Save new password");
  ok(await p.getByText("Your password is changed").first().isVisible(), "contractor changed password from profile");
  await p.screenshot({ path: `${shots}/profile.png`, fullPage: true });
  await click(p, "Done");
  await click(p, "Forgot it? Email me a reset link");
  ok(/reset\/new\?t=/.test(await lastBody("emeka@emekabuilders.ng")), "profile can email a reset link");
  await c.close();
  const a = await ctx();
  await signIn(a.p, "admin", "ngozi@siteproof.ng", "Admin#2026");
  ok((await a.p.locator(".side").getByRole("link", { name: "Control" }).count()) === 0 && (await a.p.locator(".side").getByRole("link", { name: "Accounts and admins", includeHidden: true }).count()) === 1, "Control is merged into Accounts and admins");
  await a.p.goto(`${BASE}/admin/control`); await a.p.waitForURL(/tab=admins/);
  ok(await a.p.getByRole("heading", { name: "Add an admin" }).isVisible(), "Admins and roles tab has add admin");
  await a.p.goto(`${BASE}/admin/profile`);
  ok(await a.p.getByText("Two-step sign-in").isVisible(), "admin profile shows two-step sign-in");
  // invite an inspector, then accept with and without credentials
  await a.p.goto(`${BASE}/admin/inspectors/onboard`);
  await a.p.fill("#iname", "Seyi Ade"); await a.p.fill("#iemail", "seyi@example.com"); await a.p.fill("#iphone", "+2348050000000");
  await a.p.selectOption("#itype", "Quantity surveyor"); await a.p.fill("#icertName", "NIQS membership"); await a.p.fill("#igname", "G Ade"); await a.p.fill("#igphone", "+2348060000000");
  await click(a.p, "Create profile and email invite");
  const code = (await lastBody("seyi@example.com")).match(/code(?: is)? (\d{6})/)[1];
  const m = await ctx(390);
  await m.p.goto(`${BASE}/inspector/accept`);
  ok(await m.p.getByRole("button", { name: "Open camera and take photo" }).isVisible() && await m.p.locator("#photo[capture=user]").count() === 1, "invite form asks for a profile photo from the app camera");
  ok(await m.p.getByText("Choose from phone").count() === 3 && await m.p.getByText("Scan with camera").count() === 3 && await m.p.locator("#cred_cert_cam[capture=environment]").count() === 1, "each credential has a document picker and a camera scan");
  ok(/\.docx/.test(await m.p.locator("#cred_cert").getAttribute("accept")), "document picker accepts Word files");
  const fill = async () => {
    await m.p.fill("#email", "seyi@example.com"); await m.p.fill("#code", code); await m.p.fill("#username", "seyi.ade");
    await m.p.fill("#password", "Inspect#2027"); await m.p.fill("#password2", "Inspect#2027"); await m.p.fill("#nin", "62345678901");
    await m.p.fill("#address", "3 Herbert Macaulay Way, Yaba"); await m.p.fill("#bank", "Access Bank"); await m.p.fill("#account", "0123456780"); await m.p.check("input[name=agree]");
  };
  await fill();
  await click(m.p, "Submit for validation");
  ok(await m.p.getByText("Take your profile photo with the app camera").isVisible(), "invite form refuses to submit without a profile photo");
  const png = { name: "profile-photo.png", mimeType: "image/png", buffer: readFileSync(new URL("../public/siteproof-app-icon-192.png", import.meta.url)) };
  await m.p.setInputFiles("#photo", png);
  ok(await m.p.locator("img.shot").isVisible() && await m.p.getByRole("button", { name: "Retake photo" }).isVisible(), "photo preview and retake show after capture");
  await click(m.p, "Submit for validation");
  ok(await m.p.getByText("Add your government ID").isVisible() && await m.p.inputValue("#username") === "seyi.ade", "invite form refuses to submit without credentials and keeps the answers");
  const pdf = { mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") };
  await m.p.setInputFiles("#cred_id_cam", { name: "id-scan.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]) });
  await m.p.setInputFiles("#cred_cert", { name: "cert.pdf", ...pdf });
  ok(await m.p.getByText("Scanned: id-scan.jpg").isVisible() && await m.p.getByText("Chosen: cert.pdf").isVisible(), "picked and scanned documents are listed");
  await click(m.p, "Submit for validation"); await m.p.waitForTimeout(800);
  ok(await m.p.getByText("SiteProof will check your details").first().isVisible(), "inspector accepted the invite with credentials: " + (await m.p.locator(".alert.err").innerText().catch(() => "")));
  await m.c.close();
  await a.p.goto(`${BASE}/admin/inspectors/onboard`);
  await a.p.locator("tr", { hasText: "Seyi Ade" }).getByRole("button", { name: "Validate" }).click(); await a.p.waitForTimeout(800);
  ok(await a.p.getByText("Inspector validated").first().isVisible(), "inspector with credentials can be validated");
  await a.p.goto(`${BASE}/admin/inspectors`); await a.p.locator("section.card", { hasText: "Seyi Ade" }).getByRole("link", { name: "Profile" }).click(); await a.p.waitForURL(/\/admin\/inspectors\/[^/]+$/);
  ok(await a.p.waitForFunction(() => { const im = document.querySelector("img.avatar"); return !!im && im.complete && im.naturalWidth > 0; }, null, { timeout: 8000 }).then(() => true, async () => { console.log("debug", a.p.url(), await a.p.locator("img.avatar").getAttribute("src").catch(() => "none")); return false; }), "admin sees the inspector's profile photo");
  await a.c.close();
  const i = await ctx(390, { permissions: ["geolocation"], geolocation: { latitude: 6.4699, longitude: 3.5853 } });
  await signIn(i.p, "inspector", "seyi.ade", "Inspect#2027");
  await i.p.getByRole("link", { name: "My profile" }).click(); await i.p.waitForURL(/\/inspector\/profile/);
  await i.p.getByRole("heading", { name: "Password and sign-in" }).waitFor({ timeout: 8000 }).catch(() => {});
  ok(await i.p.getByText("2 uploaded").isVisible() && await i.p.getByRole("heading", { name: "Password and sign-in" }).isVisible(), "inspector app has My profile with credentials and password");
  ok(await i.p.waitForFunction(() => { const im = document.querySelector("img.avatar"); return !!im && im.complete && im.naturalWidth > 0; }, null, { timeout: 8000 }).then(() => true, () => false), "inspector sees their profile photo");
  ok((await wide(i.p)) <= 390, "inspector profile fits a phone");
  await i.c.close();
}
{ // Wide screens: signed-in pages use the full width (no big empty side margins), for every account type
  for (const [kind, id, pw, path] of [["owner", "adaeze@example.com", "Owner#2027", "/owner"], ["contractor", "emeka@emekabuilders.ng", "Build#2027", "/contractor"], ["admin", "amaka@siteproof.ng", "Admin#2026", "/admin"]]) {
    const w = await ctx(1920); await signIn(w.p, kind, id, pw);
    for (const vw of [1920, 2560]) {
      await w.p.setViewportSize({ width: vw, height: 1080 }); await w.p.goto(BASE + path);
      const r = await w.p.evaluate(() => [document.querySelector(".wrap").getBoundingClientRect().width, innerWidth, document.documentElement.scrollWidth]);
      ok(r[0] >= r[1] * 0.98 && r[2] <= r[1], `${kind} pages fill a ${vw}px screen`);
      const g = await w.p.evaluate(() => { const f = document.querySelector(".powered").getBoundingClientRect(); return [Math.round(f.bottom), innerHeight, document.documentElement.scrollHeight]; });
      ok(g[2] > g[1] || g[1] - g[0] <= 30, `${kind}: "Powered by" sits at the bottom of a ${vw}px screen`);
    }
    await w.c.close();
  }
}
// A project can be accepted only after Finance confirms the plan setup fee
{
  const { rows: [pj] } = await db.query("select id from projects where code = 'SP-LAG-2026-0003'");
  const su = await ctx(); await signIn(su.p, "admin", "ngozi@siteproof.ng", "Admin#2026");
  await su.p.goto(`${BASE}/admin/projects/${pj.id}`);
  ok(await su.p.getByRole("button", { name: "Accept project and invite contractor" }).isDisabled() && await su.p.getByText("Waiting for Finance to confirm the setup fee").isVisible(), "Accept is locked until the setup fee is confirmed");
  const fi = await ctx(); await signIn(fi.p, "admin", "amaka@siteproof.ng", "Admin#2026");
  await fi.p.goto(`${BASE}/admin/queue`);
  ok(await fi.p.getByText("Confirm setup fee: Boys' quarters, Yaba").isVisible(), "Finance sees the setup fee in the work queue");
  await fi.p.goto(`${BASE}/admin/payments#setup`);
  await fi.p.locator("#setup").getByRole("button", { name: "Confirm setup fee received" }).click();
  await fi.p.waitForTimeout(800);
  ok(!(await fi.p.locator("#setup").count()), "Finance confirmed the setup fee");
  await su.p.goto(`${BASE}/admin/projects/${pj.id}`);
  ok(await su.p.getByRole("button", { name: "Accept project and invite contractor" }).isEnabled(), "Accept unlocks once the setup fee is confirmed");
  const { rows: [a] } = await db.query("select count(*)::int n from audit_log where action = 'Setup fee confirmed'");
  ok(a.n >= 1, "the confirmation is in the audit log");
  await su.c.close(); await fi.c.close();
}
await browser.close(); await db.end();
console.log(`\n${n} checks passed. Console errors: ${errors.length ? JSON.stringify(errors) : "none"}`);
if (errors.length) process.exit(1);
