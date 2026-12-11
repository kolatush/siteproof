# SiteProof

Independent stage inspections and escrow-backed stage payments for building projects in Nigeria, for owners at home and in the diaspora.

**SiteProof never holds money.** Stage money goes from the owner straight to a licensed escrow partner. SiteProof records the partner's confirmations and sends release instructions after an inspector confirms the work and the owner approves it (or SiteProof decides a dispute).

## What's in this version

| Area | What works |
|---|---|
| Accounts | Sign-in for owners, contractors, admins and inspectors. Any account locks for 10 minutes after 3 wrong passwords, then unlocks itself. Password reset by a one-time link emailed to the registered address (30 minutes). Owner sign-up with NIN and BVN checks. |
| Two-step sign-in | Owners, contractors and admins sign in with their password, then a 6-digit code emailed to them (2 minutes, 3 tries; 3 wrong codes count as a failed sign-in). The first sign-in straight after creating an account (owner sign-up, a new contractor joining) skips the code. Every account (owners, contractors, admins and inspectors) is signed out after 5 minutes without activity, with a 30-second warning first, and lands on its sign-in page with a note saying why. The server enforces it too. The Super admin sets the time (1 to 60 minutes) under Configuration > Sign-in and timeouts. Inspectors use the phone app, which signs them out after 5 minutes without activity (the Super admin can change this), and don't get a code. On Sandbox the codes are in `/demo/outbox`. |
| Admin sign-in | Unlisted at `/admin` (no link from the public site, not indexed). |
| Configuration (Super admin) | Menu group with Sign-in and timeouts (inspector app timeout, editable; emailed code expiry, fixed at 2 minutes), Geo-tag settings, Plan pricing, Document storage, and Accounts and admins. |
| Accounts and admins (Super admin) | One page with two tabs. All accounts and sign-in: lock or unlock any account, Unlock all, Lock all (Super admins excluded), and email a reset link to anyone except a Super admin. Admins and roles: add admins, change roles, disable (was Control). |
| My profile (every account) | Owners, contractors, admins and inspectors see their details and can change their password (current password needed; other devices are signed out) or email themselves a reset link. |
| Financial reports (Finance and Super admin) | Profit and loss, cash flow by month, revenue register, profit by project, escrow statement (client money), stage payments register, inspector payouts and payments awaiting approval. Pick a period or the full pack, then export to Excel (one sheet per report) or PDF (`/api/reports`). Each export is recorded. The Finance admin has no audit log access. |
| Inspector onboarding fields | Every field is compulsory except the certification number. Certification name is required on the invite form and the Apply to inspect form. The COREN certificate upload is still required for COREN-registered engineers. |
| Contractor bank details | Compulsory when a contractor joins: bank, 10-digit NUBAN account number and account name, stored on the contractor's account for stage payments. Shown masked on their profile and to Finance and Super admins on Owners and contractors. A contractor already holding an account on file isn't asked again. |
| Fonts | Self-hosted with `next/font`: Overpass on the public site (`.lp` pages), Inter in the signed-in areas, matching the prototype. |
| Inspector credentials | Compulsory when accepting the invite: a profile photo taken with the app camera (no gallery uploads), government ID and a degree or professional certificate, plus the COREN certificate for COREN-registered engineers. Each document can be chosen from the phone (PDF, JPG, PNG or Word) or scanned with the camera. The photo shows on the inspector's profile and to admins. An inspector without credentials can't be validated. |
| Public site | Landing page with photo slideshows, how it works, who it's for, Apply to inspect (lands on Onboard inspectors), inspector app download section, FAQs and contact (email and +234 812 323 3332). Fees are on their own `/pricing` page with a currency picker (GBP, USD, EUR, CAD at indicative CBN rates in `FX`, `src/lib/config.ts`). |
| Owners | Create a project with a build plan (stages, "complete means", amounts), pay the setup fee, approve or send back the contractor's dates, fund stages in order, approve or dispute each inspection report. |
| Contractors | Invited only after the Super admin accepts the project. Join with the invite code, NIN check and signed agreement. Set project and stage start and end dates for the owner to approve. Request inspections. |
| Due dates | Every project and stage shows its due date. Within 10 days it's flagged "Due in N days", then "Overdue". Contractors get a dashboard card and Push, WhatsApp and email alerts (`dueScan`). |
| Admins | Three roles. **Super**: everything, and the only one who accepts projects, approves owners, onboards and validates inspectors, and manages admins (Control). **Project**: projects, inspections, inspectors (no private details), verifies payments. **Finance**: confirms payments after a different admin verifies, sees Earnings and the audit log. |
| Owners and contractors | Admin page (all three roles) listing each owner and the contractors working for them, or grouped by contractor. Per project: due date, status, stages paid, budget, amount with escrow, released, and payments still waiting for the two-admin check. Search by name, company, email or project. The owner sign-up queue is now called **Owner approvals**. |
| Inspectors (admin) | Menu group with All inspectors (filters and cards), Onboard inspectors (validation queue and invite, Super admin only), Inspectors and payouts (quality score: on-time rate minus 8 per dispute and 25 per spot-check mismatch, plus the payout list), and a profile page per inspector. Private details show to the Super admin only. |
| Private details | Inspector NIN and bank account, contractor payout account and inspector ID and certificate files are encrypted (AES-256-GCM) with `DATA_KEY`, set in Vercel and never stored in the database. Older values are encrypted on the next build (`npm run db:encrypt`, part of `vercel-build`). Production refuses to build or save these details without the key. |
| Guessing and bots | Invite codes (contractor and inspector) are cancelled after 3 wrong tries and the Super admin is alerted, with a "Send a new code" button. The contractor's emailed Join link carries a long token, so they normally never type the code. From the 3rd wrong password, sign-in slows down (1 to 30 minutes); owners, contractors and admins can still get in with the right password and the emailed code, and Super admins are alerted at 5 wrong passwords on an admin. Per-network limits live in `src/lib/limits.ts` (backup to Vercel Firewall rules). Public forms use Cloudflare Turnstile when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set. New passwords need 10 characters (12 for admins) and are checked against Have I Been Pwned. |
| Payments | Two-step control on escrow funding, stage releases and inspector payouts. The database itself refuses a confirmation by the admin who verified. |
| Inspector app | Phone web app (installable). Sign-in every time, signed out after 5 minutes without activity by default (enforced on the server too; the Super admin sets 1 to 60 minutes under Configuration > Sign-in and timeouts), blocked until location is on, photos checked against the site's GPS (300 m), push notifications in the app. |
| Earnings | What SiteProof keeps after inspector pay and project costs, overall and per project. |
| Audit | Append-only log; a database trigger blocks edits and deletes. |
| Project agreement (PDF) | Drafted for every project from its build plan, between the owner, the contractor and SiteProof. Version 1 is issued when the contractor signs after the Super admin accepts the project, and a new version whenever stages, prices or agreed dates change. Each version is emailed as a PDF to the owner and the contractor (not to SiteProof). The owner, the contractor and any admin can download the current or any earlier version at any time from the project page (`/api/agreements`); a draft is available before acceptance. Every download is in the audit log. |
| Document storage (Super admin) | Connect a Google Drive (Shared drive or My Drive), choose the folder layout and what to copy (agreements, inspection reports, photos and videos, payment receipts), copy automatically or on demand, and see each project's archived files. |

## Placeholders to replace before launch

All outside services sit behind small interfaces in `src/lib/services/index.ts`, with a `mock` version today:

| Service | Mock behaviour | Replace with |
|---|---|---|
| Escrow partner | Returns made-up references | The licensed partner's API |
| NIN and BVN | Any 11 digits pass, ending in `000` fails | e.g. Smile ID, Dojah, Prembly |
| Card payments (owner fees in naira) | Token `decline` is declined | e.g. Stripe |
| Email | Written to the `outbox` table | Done: Google Workspace (Gmail SMTP), set `EMAIL_PROVIDER=gmail`, `SMTP_USER` and `SMTP_PASS` (see `.env.example`). Gmail allows about 2,000 emails a day per mailbox. Each email is still logged in `outbox` with its delivery status |
| WhatsApp, SMS, Push | Written to the `outbox` table | e.g. WhatsApp Business API (via Twilio or 360dialog), Termii, Web Push |
| File storage | Local `uploads/` folder | S3 or Cloudflare R2 (`src/lib/storage.ts`) |
| Email attachments | Agreement PDFs are generated, the file name is recorded in `outbox.attachments` | Sent as real attachments when Gmail sending is on |
| Google Drive archive | Without `GOOGLE_SERVICE_ACCOUNT_JSON`, `mockArchive` records file names and nothing leaves the server | **Built** (`src/lib/services/gdrive.ts`): set `GOOGLE_SERVICE_ACCOUNT_JSON` to a service account's JSON key (raw or base64), and add that account's `client_email` to the Workspace Shared drive as Content manager. Copies recorded while simulated are then uploaded for real. |

Rates and fees (plans, escrow percentages, inspector pay, reporting costs, exchange rate) are in `src/lib/config.ts`.

## Run it locally

Needs Node 22 and Postgres 16.

```bash
cp .env.example .env          # set DATABASE_URL
npm install
npm run db:migrate
npm run db:seed               # demo data; prints the sign-ins
npm run dev                   # http://localhost:3000
```

Read mock emails and messages (reset links, admin sign-in codes, invites) in the `outbox` table.

## Environments: Production, Dev and Sandbox

Three copies of the app, each with its own database.

| | Production | Dev | Sandbox |
|---|---|---|---|
| Address | www.siteproofsolutions.com | dev.siteproofsolutions.com | sandbox.siteproofsolutions.com |
| Vercel project | `siteproof`, Production | `siteproof`, Preview (domain tied to the `dev` branch) | `siteproof-sandbox`, Production (builds production only) |
| Branch | `main` | `dev` (other pull requests also build here) | `main` |
| Database | Live Neon branch | Own Neon branch per test build (`preview/<branch>`, made by the Neon integration) | Separate Sandbox database |
| `APP_ENV` | `production` | `dev` | `sandbox` |
| `DEMO_MODE` / `SEED_DEMO` | never | `1` / `1` | `1` / `1` (demo data reset on each deploy) |
| Payments, ID checks, messages | real providers when connected | mock or provider test keys | always mock or provider test keys |
| Who can open it | anyone | Vercel sign-in (Preview protection) | anyone |

How a change moves: work branch → pull request into `dev` → check on dev.siteproofsolutions.com → pull request from `dev` into `main` (only with Kolawole's go-ahead) → live, and Sandbox redeploys with fresh demo data.

Every build runs database migrations against the `DATABASE_URL` it is given. The Neon integration's "Create Database Branch For Deployment: Preview" option gives each Preview build its own copy-on-write branch of the live database, so test builds never change live data. The free Neon plan allows 10 branches and preview branches are only removed when their Vercel deployments expire, so delete old `preview/...` branches in the Neon console (Branches) when a preview fails with a branch-limit error. Keep `preview/dev`. `APP_ENV=production` makes the seed script refuse to run, so the live data can't be wiped by a stray `SEED_DEMO`.

## Google Maps

The site pin picker (new project), the site maps on owner and admin project pages and the inspector app's on-site map use **Google Maps** when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is set, and **OpenStreetMap** when it isn't (or when Google refuses the key, for example on a domain the key doesn't allow). "Find the address on the map" uses Google's Geocoding with a key and OpenStreetMap's search without one. Code: `src/components/MapView.tsx`, `src/lib/maps.ts`.

Set it up once:

1. Google Cloud console (console.cloud.google.com): create a project, e.g. `siteproof-maps`, and link a billing account (a card is required; Google gives a free monthly allowance per API, see [pricing](https://developers.google.com/maps/billing-and-pricing/pricing)).
2. APIs & Services > Library: enable **Maps JavaScript API** and **Geocoding API**.
3. APIs & Services > Credentials > Create credentials > API key. Edit the key:
   - Application restrictions: **Websites**, add `https://www.siteproofsolutions.com/*`, `https://siteproofsolutions.com/*`, `https://dev.siteproofsolutions.com/*`, `https://sandbox.siteproofsolutions.com/*` (and `http://localhost:3000/*` for local work).
   - API restrictions: **Restrict key** to Maps JavaScript API and Geocoding API.
4. Optional: Google Maps Platform > Quotas, cap Maps JavaScript API map loads per day so a traffic spike can't run up a bill; Billing > Budgets & alerts, add an alert.
5. Vercel > `siteproof` (and `siteproof-sandbox` if wanted) > Settings > Environment Variables: add `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` for the environments that should use Google, then **redeploy** (the key is built into the pages).
6. Optional: Google Maps Platform > Map management > Create Map ID (JavaScript, Vector) and set `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`. Without it the maps use Google's demo Map ID, which works but can't be styled.

The key is visible in the browser by design; the website and API restrictions are what protect it. Never paste it in chats or commit it.

## Test site on Vercel

1. Import the GitHub repo in Vercel, and add a Neon Postgres database from the project's **Storage** tab (this sets `DATABASE_URL`).
2. Add environment variables: `DEMO_MODE=1`, `SEED_DEMO=1`, `SESSION_SECRET` (any long random text), `CRON_SECRET` (any long random text).
3. Deploy. Each build runs migrations and, with `SEED_DEMO=1`, resets the demo data. Photos are stored in Postgres on Vercel.

`DEMO_MODE=1` shows the demo sign-ins on the home page, opens `/demo/outbox` (mock emails and messages, including reset links and admin sign-in codes), and relaxes the on-site GPS check. **Never set `DEMO_MODE` or `SEED_DEMO` on a real deployment.**

Demo sign-ins (not shown on the public site):

| Role | Sign in at | With | Password |
|---|---|---|---|
| Owner | /signin/owner | adaeze@example.com | Owner#2026 |
| Contractor | /signin/contractor | emeka@emekabuilders.ng | Build#2026 |
| Super admin | /admin | ngozi@siteproof.ng | Admin#2026 |
| Project admin | /admin | tayo@siteproof.ng | Admin#2026 |
| Finance admin | /admin | amaka@siteproof.ng | Admin#2026 |
| Inspector (phone) | /inspector/signin | funmi.adeyemi or bayo.ogun | Inspect#2026 |

Admin sign-in codes and reset links appear in `/demo/outbox`.

## Tests

```bash
npm test                      # workflow tests against siteproof_test (see vitest.config.ts)
npm run build && npm start    # then, with seed data:
node e2e/run.mjs              # browser walkthrough (needs Playwright)
```

## Notifications

Every email, WhatsApp, push and in-app alert uses one design (`src/lib/notices`):

- `catalog.ts`: the words of every notification, in one file. Edit copy here.
- `render.ts`: the design. A branded HTML email (logo, coloured band, title, short message, details, one button, footer) with a plain-text twin, plus the WhatsApp, push and in-app versions.
- `whatsapp.ts`: the WhatsApp templates to submit to Meta once the WhatsApp Business account is connected.
- On a test site, `/demo/notifications` shows every notification in every channel, and `/demo/outbox` shows each email as it was sent.

Emails send from `EMAIL_FROM` (info@siteproofsolutions.com). The logo is attached inline, so it shows without "load images".

## Code map

- `src/db/schema.ts`: tables. Money is in minor units (kobo, pence).
- `src/domain/`: business rules (accounts, projects and dates, stages and payments, reports). Every change writes to the audit log.
- `src/lib/`: auth and sessions, roles (`rbac.ts`), config, services, storage.
- `src/app/`: pages for each role and server actions (`actions.ts`).
