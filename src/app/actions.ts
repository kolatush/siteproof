"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { UserError } from "@/lib/errors";
import { currentUser, setSessionCookie, COOKIE } from "@/lib/session";
import { cookies, headers } from "next/headers";
import * as sec from "@/domain/security";
import * as auth from "@/lib/auth";
import * as acc from "@/domain/accounts";
import * as phone from "@/domain/phone";
import * as pr from "@/domain/projects";
import * as st from "@/domain/stages";
import * as adv from "@/domain/advance";
import * as ag from "@/domain/agreements";
import * as spot from "@/domain/spots";
import * as cfg from "@/domain/settings";
import * as sup from "@/domain/support";
import { dueScan } from "@/domain/reports";
import { saveUpload } from "@/lib/storage";
import { hit, LIMITS, limitBy, type LimitName } from "@/lib/limits";
import { checkTurnstile, TURNSTILE_FIELD } from "@/lib/turnstile";
import type { AdminRole } from "@/lib/rbac";

export type State = { error?: string; ok?: string; data?: Record<string, string> } | undefined;
type Out = string | void | { ok?: string; go?: string; data?: Record<string, string> };

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const raw = (f: FormData, k: string) => String(f.get(k) ?? "");

async function run(fn: () => Promise<Out>): Promise<State> {
  let go: string | undefined, res: State;
  try {
    const r = await fn();
    if (r && typeof r === "object") { go = r.go; res = { ok: r.ok ?? "Done", data: r.data }; } else res = { ok: r || "Done" };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    if (e instanceof ZodError) return { error: e.issues[0]?.message ?? "Check the form" };
    console.error(e);
    return { error: "Something went wrong. Try again." };
  }
  revalidatePath("/", "layout");
  if (res?.ok && res.ok !== "Done") (await cookies()).set("sp_flash", encodeURIComponent(res.ok), { path: "/", maxAge: 30, sameSite: "lax" });
  if (go) redirect(go);
  return res;
}
const me = () => currentUser();

/** The visitor's network address as Vercel reports it (x-real-ip is set by Vercel's edge, not by the browser). */
async function clientIp() {
  const h = await headers();
  return (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "local").trim();
}
/** Backup guessing limit per device or network, inside the app (Vercel's firewall rules are the first line). */
async function limitIp(name: LimitName) { await limitBy(name, await clientIp()); }
/** Public form: the bot check, then the per-network limit. */
async function publicForm(f: FormData, name: LimitName) {
  const ip = await clientIp();
  await checkTurnstile(s(f, TURNSTILE_FIELD), ip);
  await limitBy(name, ip);
}
type Kind = "owner" | "contractor" | "inspector" | "admin";
const kindOf = (f: FormData) => {
  const k = s(f, "kind");
  if (!["owner", "contractor", "inspector", "admin"].includes(k)) throw new UserError("Unknown account type");
  return k as Kind;
};
const home = (k: Kind) => (k === "inspector" ? "/inspector" : `/${k}`);

/* ---------- Sign-in and passwords ---------- */
const PENDING = "sp_pending"; // sign-in between the password and the emailed code (owners, contractors, admins)
const codePage = (k: Kind) => (k === "admin" ? "/admin/signin?step=code" : `/signin/${k}?step=code`);
const signInPage = (k: string) => (k === "admin" ? "/admin/signin" : k === "owner" || k === "contractor" ? `/signin/${k}` : "/");
/** After the password: either a session, or the pending cookie and the code page. */
async function afterPassword(kind: Kind, r: Awaited<ReturnType<typeof auth.signIn>>, next: string) {
  if (r.pending) {
    (await cookies()).set(PENDING, r.pending, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 15 * 60 });
    return { go: codePage(kind) };
  }
  await setSessionCookie(r.token!, kind === "inspector");
  return { go: next };
}

/** The site's own address, for links in emails: the fixed APP_URL setting, never the address a request claims to come
 *  from (a forged Host header could otherwise put an attacker's site in a password reset email). */
async function origin() {
  const fixed = process.env.APP_URL?.trim().replace(/\/$/, "");
  if (fixed) return fixed;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  const h = await headers(); // local development only
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function signInAction(_: State, f: FormData) {
  return run(async () => {
    const kind = kindOf(f);
    await limitIp("signIn");
    return afterPassword(kind, await auth.signIn(kind, s(f, "id"), raw(f, "password")), home(kind));
  });
}
export async function verifyLoginCodeAction(_: State, f: FormData) {
  return run(async () => {
    const jar = await cookies();
    let r: { token: string; kind: Kind };
    await limitIp("signInCode");
    try { r = await auth.verifyLoginCode(jar.get(PENDING)?.value, s(f, "code")); } catch (e) {
      if (e instanceof UserError && !/not right|expired. Send/.test(e.message)) jar.delete(PENDING);
      throw e;
    }
    jar.delete(PENDING);
    await setSessionCookie(r.token, false);
    return { go: home(r.kind) };
  });
}
export async function resendLoginCodeAction(_: State) {
  return run(async () => {
    const jar = await cookies();
    const p = await auth.resendLoginCode(jar.get(PENDING)?.value);
    jar.set(PENDING, p, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 15 * 60 });
    return { ok: "New code sent. Check your email." };
  });
}
export async function cancelLoginCodeAction(f: FormData) {
  (await cookies()).delete(PENDING);
  redirect(signInPage(s(f, "kind")));
}
export async function signOutAction(f: FormData) {
  const jar = await cookies();
  await auth.signOut(jar.get(COOKIE)?.value);
  jar.delete(COOKIE);
  const k = s(f, "kind");
  /* Signed out by the inactivity timer: back to that account's sign-in page with a note saying why. */
  if (s(f, "timeout")) redirect(k === "inspector" ? "/inspector/signin?timeout=1" : k === "admin" ? "/admin/signin?timeout=1" : `/signin/${k === "contractor" ? "contractor" : "owner"}?timeout=1`);
  redirect(k === "inspector" ? "/inspector/signin" : k === "admin" ? "/admin/signin" : "/");
}
export async function sendResetAction(_: State, f: FormData) {
  return run(async () => {
    const id = s(f, "id");
    if (!id) throw new UserError("Enter the email registered on your account");
    await limitIp("reset");
    // At most a few reset emails a day to one address; past that the page looks the same but nothing is sent.
    if ((await hit("resetPerAccount", `${kindOf(f)}:${id.toLowerCase()}`, LIMITS.resetPerAccount.window)) <= LIMITS.resetPerAccount.max)
      await auth.sendResetLink(kindOf(f), id, await origin());
    return { ok: "If that account exists, we've emailed a link to choose a new password. It works once and expires in 30 minutes.", data: { sent: "1" } };
  });
}
export async function resetWithLinkAction(_: State, f: FormData) {
  return run(async () => {
    const kind = await auth.resetWithLink(s(f, "t"), raw(f, "password"), raw(f, "password2"));
    /* Go to a done page: the link is used now, so re-rendering /reset/new?t=... would show "This link can't be used". */
    return { ok: "Password changed. Sign in with your new password.", go: `/reset/new?done=${kind}` };
  });
}

/* ---------- My profile: every account ---------- */
export async function changePasswordAction(_: State, f: FormData) {
  return run(async () => {
    const u = await me();
    if (!u) throw new UserError("Sign in again to change your password");
    await auth.changePassword(u, raw(f, "current"), raw(f, "password"), raw(f, "password2"), (await cookies()).get(COOKIE)?.value);
    return { ok: "Password changed. Other devices have been signed out.", data: { done: "1" } };
  });
}
export async function myResetLinkAction(_: State) {
  return run(async () => {
    const u = await me();
    if (!u) throw new UserError("Sign in again");
    await auth.emailResetLink(u, await origin(), null);
    return `Reset link emailed to ${u.email}. It works once and expires in 30 minutes.`;
  });
}

/* ---------- Accounts and sign-in (Super admin) ---------- */
export async function lockAccountAction(_: State, f: FormData) { return run(async () => `${await sec.lockAccount(await me(), s(f, "id"))} is locked and signed out.`); }
export async function unlockAccountAction(_: State, f: FormData) { return run(async () => `${await sec.unlockAccount(await me(), s(f, "id"))} is unlocked.`); }
export async function unlockAllAction(_: State) { return run(async () => { const n = await sec.unlockAll(await me()); return `${n} account${n === 1 ? "" : "s"} unlocked.`; }); }
export async function lockAllAction(_: State, f: FormData) {
  return run(async () => {
    if (s(f, "confirm") !== "LOCK") throw new UserError("Type LOCK to confirm");
    const n = await sec.lockAll(await me());
    return `${n} accounts locked. Super admins can still sign in.`;
  });
}
export async function adminResetLinkAction(_: State, f: FormData) { return run(async () => `Reset link emailed to ${await sec.adminSendResetLink(await me(), s(f, "id"), await origin())}.`); }

/* ---------- Public site ---------- */
export async function publicTicketAction(_: State, f: FormData) {
  return run(async () => {
    await publicForm(f, "contact");
    const t = await sup.submitPublicTicket({ name: s(f, "name"), email: s(f, "email"), phone: s(f, "phone"), category: s(f, "category"), subject: s(f, "subject"), body: raw(f, "body"), trap: s(f, "website") });
    if (!t) return { ok: "Done", data: { no: "" } as Record<string, string> }; // a bot filled the hidden field: thank it, store nothing
    return { ok: "Done", data: { no: sup.ticketNo(t), email: t.requesterContact ?? "", hours: String(sup.PRIORITIES[t.priority][1]), name: t.requesterName.split(" ")[0] } };
  });
}
export async function publicTicketStatusAction(_: State, f: FormData) {
  return run(async () => {
    const r = await sup.publicTicketStatus(s(f, "no"), s(f, "email"));
    if (!r) throw new UserError("We couldn't find a ticket with that number and email.");
    return { ok: "Done", data: { no: r.no, subject: r.subject, status: sup.STATUSES[r.status], sent: r.createdAt.toISOString(), reply: r.lastReply ?? "" } };
  });
}
export async function applyToInspectAction(_: State, f: FormData) {
  return run(async () => {
    await publicForm(f, "apply");
    await sec.applyToInspect({ name: s(f, "name"), email: s(f, "email"), phone: s(f, "phone"), background: s(f, "background"), zone: s(f, "zone"), coren: s(f, "coren"), certName: s(f, "certName") });
    return { ok: "Thanks. We've got your application and will email you about next steps.", data: { done: "1" } };
  });
}
export async function resendContractorInviteAction(_: State, f: FormData) {
  return run(async () => `New invite code sent to ${(await pr.resendContractorInvite(await me(), s(f, "projectId"))).name} by WhatsApp and email.`);
}
export async function resendInspectorInviteAction(_: State, f: FormData) {
  return run(async () => `New invite code emailed to ${(await acc.resendInspectorInvite(await me(), s(f, "id"))).name}.`);
}
export async function useApplicationAction(_: State, f: FormData) {
  return run(async () => { await sec.markApplicationUsed(await me(), s(f, "id")); return { go: "/admin/inspectors/onboard?app=" + s(f, "id") }; });
}

/* ---------- Joining ---------- */
export async function registerOwnerAction(_: State, f: FormData) {
  return run(async () => {
    if (f.has("password2") && raw(f, "password") !== raw(f, "password2")) throw new UserError("The passwords don't match");
    if (f.get("consent") !== "on") throw new UserError("Please accept the privacy notice to continue.");
    await publicForm(f, "signUp");
    if (!(await phone.phoneConfirmed(s(f, "phoneCheck"), s(f, "phone")))) throw new UserError("Confirm your WhatsApp number with the code we send to it.");
    await acc.registerOwner({ name: s(f, "name"), email: s(f, "email"), phone: s(f, "phone"), password: raw(f, "password"), nin: s(f, "nin"), bvn: s(f, "bvn"), country: s(f, "country"), consent: true, phoneVerified: true });
    await phone.usePhoneCheck(s(f, "phoneCheck"));
    return afterPassword("owner", await auth.signIn("owner", s(f, "email"), raw(f, "password"), { newAccount: true }), "/owner");
  });
}
export async function sendPhoneCodeAction(_: State, f: FormData) {
  return run(async () => {
    await publicForm(f, "phoneCode");
    return { data: { token: await phone.sendPhoneCode(s(f, "phone")) } };
  });
}
export async function verifyPhoneCodeAction(_: State, f: FormData) {
  return run(async () => ({ data: { phone: await phone.verifyPhoneCode(s(f, "token"), s(f, "code")) } }));
}
export async function checkOwnerIdentityAction(_: State, f: FormData) {
  return run(async () => {
    // Paid identity checks run only for someone who has already confirmed a WhatsApp number.
    if (!(await phone.phoneConfirmed(s(f, "phoneCheck"), s(f, "phone")))) throw new UserError("Confirm your WhatsApp number with the code we send to it.");
    await limitIp("identity");
    return { data: await acc.checkOwnerIdentity({ name: s(f, "name"), nin: s(f, "nin"), bvn: s(f, "bvn") }) };
  });
}
export async function openInviteAction(_: State, f: FormData) {
  return run(async () => {
    await limitIp("invite");
    const id = await pr.findInvite(s(f, "pid"), s(f, "code"));
    return { go: `/join/${id}?code=${encodeURIComponent(s(f, "code"))}` };
  });
}
export async function joinCodeAction(_: State, f: FormData) {
  return run(async () => {
    await limitIp("invite");
    await pr.checkInviteCode(s(f, "projectId"), s(f, "code"));
    return { go: `/join/${s(f, "projectId")}?code=${encodeURIComponent(s(f, "code"))}` };
  });
}
export async function contractorJoinAction(_: State, f: FormData) {
  return run(async () => {
    if (f.get("agree") !== "on") throw new UserError("Accept the milestone agreement to join");
    if (!s(f, "t")) await limitIp("invite");
    await acc.contractorJoin({ projectId: s(f, "projectId"), code: s(f, "code"), token: s(f, "t"), email: s(f, "email"), password: raw(f, "password"), password2: raw(f, "password2"), nin: s(f, "nin"), bank: s(f, "bank"), account: s(f, "account"), accountName: s(f, "accountName") });
    // A brand-new contractor goes straight on. One who already had an account and has signed in before gets the emailed code.
    const p = await pr.projectModel(s(f, "projectId"));
    return afterPassword("contractor", await auth.signIn("contractor", s(f, "email"), raw(f, "password"), { newAccount: true }),
      (p === "advance" ? "/contractor/proposal?p=" : "/contractor/dates?p=") + s(f, "projectId"));
  });
}
export async function inspectorAcceptAction(_: State, f: FormData) {
  return run(async () => {
    await limitIp("invite");
    await acc.inspectorAccept({
      email: s(f, "email"), code: s(f, "code"), username: s(f, "username"), password: raw(f, "password"), password2: raw(f, "password2"),
      nin: s(f, "nin"), residentialAddress: s(f, "address"), bankName: s(f, "bank"), bankAccount: s(f, "account"), agree: f.get("agree") === "on" ? true : (false as never),
    }, ([["cred_id", acc.CRED_ID], ["cred_cert", acc.CRED_CERT], ["cred_coren", acc.CRED_COREN]] as const).map(([k, label]) => {
      const v = f.get(k) instanceof File && (f.get(k) as File).size > 0 ? f.get(k) : f.get(k + "_cam");
      return { label, file: v instanceof File && v.size > 0 ? v : null };
    }), (c) => saveUpload(c.file as File, { sensitive: c.label !== "Profile photo" }), { label: "Profile photo", file: (() => { const v = f.get("photo"); return v instanceof File && v.size > 0 && v.type.startsWith("image/") ? v : null; })() });
    return { ok: "Thanks. SiteProof will check your details. You'll get a notification when you can sign in." };
  });
}

/* ---------- Owner ---------- */
export async function createProjectAction(_: State, f: FormData) {
  return run(async () => {
    const names = f.getAll("stageName").map(String), means = f.getAll("stageMeans").map(String), amounts = f.getAll("stageAmount").map((x) => Number(String(x).replace(/[^\d]/g, "")));
    const stages = names.map((name, i) => ({ name, completeMeans: means[i] ?? "", amountNaira: amounts[i] || 0 })).filter((x) => x.name.trim() || x.amountNaira);
    const lat = Number(s(f, "lat")), lng = Number(s(f, "lng"));
    const p = await pr.createProject(await me(), {
      name: s(f, "name"), address: s(f, "address"), lat: s(f, "lat") ? lat : undefined, lng: s(f, "lng") ? lng : undefined,
      plan: s(f, "plan") as "standard", escrow: f.get("escrow") === "on", paymentModel: s(f, "model") === "advance" ? "advance" : "escrow", stages, extraMilestones: Math.max(0, Math.floor(Number(s(f, "extra")) || 0)),
      contractorName: s(f, "cname"), contractorPhone: s(f, "cphone"), contractorEmail: s(f, "cemail"),
      cardToken: s(f, "card") || "", agree: f.get("agree") === "on" ? true : (false as never),
    });
    return { go: `/owner/projects/${p.id}?created=1` };
  });
}
export async function approveScheduleAction(_: State, f: FormData) { return run(async () => { await pr.approveSchedule(await me(), s(f, "projectId")); return "Dates approved. You can now fund the first stage."; }); }
export async function scheduleChangesAction(_: State, f: FormData) { return run(async () => { await pr.requestScheduleChanges(await me(), s(f, "projectId"), s(f, "note")); return "Sent back to the contractor with your note."; }); }
export async function acceptProposalAction(_: State, f: FormData) {
  return run(async () => { await adv.acceptProposal(await me(), s(f, "projectId"), s(f, "card")); return "Stages agreed and inspection fees prepaid. The project has started. Fund stage 1 to get work going."; });
}
export async function proposalChangesAction(_: State, f: FormData) {
  return run(async () => {
    const notes: Record<string, string> = {};
    for (const [k, v] of f.entries()) { const m = /^note:(\d+)$/.exec(k); if (m && f.get("flag:" + m[1]) === "on") notes[m[1]] = String(v); }
    await adv.requestProposalChanges(await me(), s(f, "projectId"), notes, s(f, "general"));
    return "Sent back to the contractor with your notes.";
  });
}
export async function startFundingAction(_: State, f: FormData) {
  return run(async () => { const r = await st.startFunding(await me(), s(f, "stageId")); return { ok: `Funding started. Pay the stage amount to: ${r.payTo}, reference ${r.payment.externalRef}. SiteProof confirms it once the partner reports it held.`, go: `/owner/projects/${r.payment.projectId}` }; });
}
export async function approveStageAction(_: State, f: FormData) { return run(async () => { await st.approveStage(await me(), s(f, "stageId")); return "Approved. SiteProof will instruct the escrow partner to release payment."; }); }
export async function disputeStageAction(_: State, f: FormData) { return run(async () => { await st.disputeStage(await me(), s(f, "stageId"), s(f, "reason"), s(f, "card")); return "Dispute raised and re-inspection fee paid. A different inspector will re-check the work."; }); }

export async function requestSpotCheckAction(_: State, f: FormData) {
  return run(async () => { await spot.requestSpotCheck(await me(), s(f, "stageId"), s(f, "description"), s(f, "card")); return "Spot-check paid. SiteProof will send an inspector unannounced. Your contractor isn't told."; });
}
export async function closeSpotAction(_: State, f: FormData) { return run(async () => { await spot.ownerCloseSpot(await me(), s(f, "spotId")); return "Spot-check closed."; }); }
export async function sendSpotIssuesAction(_: State, f: FormData) { return run(async () => { await spot.ownerSendIssues(await me(), s(f, "spotId"), s(f, "issues")); return "Issues sent to the contractor to fix. Work carries on unless you ask for a pause."; }); }
export async function requestPauseAction(_: State, f: FormData) { return run(async () => { await spot.requestPause(await me(), s(f, "spotId")); return "Pause requested. A SiteProof admin will confirm it. Everyone has been told."; }); }

/* ---------- Contractor ---------- */
export async function confirmSpotFixedAction(_: State, f: FormData) { return run(async () => { await spot.contractorConfirmFixed(await me(), s(f, "spotId"), s(f, "note")); return "Closure confirmed. The owner and SiteProof have been told."; }); }
export async function submitScheduleAction(_: State, f: FormData) {
  return run(async () => {
    const stages: Record<string, { start: string; end: string }> = {};
    for (const [k, v] of f.entries()) {
      const m = /^s:(start|end):(.+)$/.exec(k);
      if (m) (stages[m[2]] ??= { start: "", end: "" })[m[1] as "start" | "end"] = String(v);
    }
    await pr.submitSchedule(await me(), s(f, "projectId"), { start: s(f, "start"), end: s(f, "end"), stages });
    return "Dates sent to the owner for approval.";
  });
}
export async function submitProposalAction(_: State, f: FormData) {
  return run(async () => {
    const col = (k: string) => f.getAll(k).map(String);
    const names = col("pName"), means = col("pMeans"), amounts = col("pAmount"), advs = col("pAdv"), starts = col("pStart"), ends = col("pEnd");
    const rows = names.map((name, i) => ({ name, completeMeans: means[i] ?? "", amountNaira: Number((amounts[i] ?? "").replace(/[^\d]/g, "")) || 0, advancePct: Number(advs[i]) || 0, start: starts[i] ?? "", end: ends[i] ?? "" }));
    const round = await adv.submitProposal(await me(), s(f, "projectId"), rows);
    return round === 1 ? "Stages sent to the owner for review." : "Revised stages sent to the owner.";
  });
}
export async function requestInspectionAction(_: State, f: FormData) { return run(async () => { await st.requestInspection(await me(), s(f, "stageId")); return "Inspection requested. SiteProof will send an inspector within 72 hours."; }); }

/* ---------- Admin ---------- */
export async function approveOwnerAction(_: State, f: FormData) { return run(async () => { await acc.approveOwner(await me(), s(f, "id")); return "Owner approved."; }); }
export async function confirmSetupFeeAction(_: State, f: FormData) {
  return run(async () => { const p = await pr.confirmSetupFee(await me(), s(f, "projectId")); return p.paymentModel === "advance" ? "Setup fee confirmed. The contractor has been invited to propose stages." : "Setup fee confirmed. A Super admin can now accept the project."; });
}
export async function acceptProjectAction(_: State, f: FormData) { return run(async () => { await pr.acceptProject(await me(), s(f, "projectId")); return "Project accepted. The contractor has been invited."; }); }
export async function rejectProjectAction(_: State, f: FormData) { return run(async () => { await pr.rejectProject(await me(), s(f, "projectId"), s(f, "reason")); return "Project not accepted. The owner has been told why."; }); }
export async function verifyPaymentAction(_: State, f: FormData) {
  return run(async () => { if (f.get("sure") !== "on") throw new UserError("Tick the box to confirm you've checked this payment"); await st.verifyPayment(await me(), s(f, "id")); return "Verified. A different admin must now confirm it."; });
}
export async function confirmPaymentAction(_: State, f: FormData) {
  return run(async () => { if (f.get("sure") !== "on") throw new UserError("Tick the box to confirm"); const k = await st.confirmPayment(await me(), s(f, "id")); return k === "fund" ? "Funding verified. The stage has started." : "Confirmed."; });
}
export async function assignInspectorAction(_: State, f: FormData) {
  return run(async () => {
    const mode = s(f, "mode"), u = await me();
    if (mode === "spot") await st.orderSpotCheck(u, s(f, "stageId"), s(f, "inspectorId"));
    else if (mode === "reinspect") await st.assignReinspection(u, s(f, "stageId"), s(f, "inspectorId"));
    else await st.assignInspector(u, s(f, "stageId"), s(f, "inspectorId"));
    return "Inspector assigned and notified.";
  });
}
export async function assignSpotAction(_: State, f: FormData) { return run(async () => { await spot.assignSpotCheck(await me(), s(f, "spotId"), s(f, "inspectorId")); return "Inspector assigned. The contractor isn't told."; }); }
export async function publishSpotAction(_: State, f: FormData) { return run(async () => { await spot.publishSpotCheck(await me(), s(f, "spotId")); return "Spot-check report published to the owner."; }); }
export async function pauseProjectAction(_: State, f: FormData) { return run(async () => { await spot.pauseProject(await me(), s(f, "spotId")); return "Work paused. Everyone has been told."; }); }
export async function resumeProjectAction(_: State, f: FormData) { return run(async () => { await spot.resumeProject(await me(), s(f, "projectId")); return "Work resumed. Everyone has been told."; }); }
export async function liftHoldAction(_: State, f: FormData) { return run(async () => { await st.liftHold(await me(), s(f, "stageId")); return "Hold lifted. The contractor can request a new inspection."; }); }
export async function setPricingAction(_: State, f: FormData) {
  return run(async () => {
    const changes: Record<string, { setupNaira: number; perInspectionNaira: number }> = {};
    const num = (k: string) => Number(s(f, k).replace(/[^\d.]/g, ""));
    for (const k of s(f, "plans").split(",").filter(Boolean)) changes[k] = { setupNaira: num(`setup:${k}`), perInspectionNaira: num(`per:${k}`) };
    const n = await cfg.setPricing(await me(), changes, f.get("ack") === "on");
    return `Pricing changed for ${n} plan${n === 1 ? "" : "s"}. New projects use it from now; existing projects keep their pricing.`;
  });
}
export async function setGeoRadiusAction(_: State, f: FormData) {
  return run(async () => {
    const r = await cfg.setGeoRadius(await me(), { metres: Number(s(f, "metres")), scope: s(f, "scope") as "all", projectId: s(f, "projectId") || undefined });
    return r.scope === "all" ? `New projects now use ${r.to} m. Existing projects keep their radius.` : `${r.code} now uses ${r.to} m (was ${r.from} m).`;
  });
}
export async function setInspectorIdleAction(_: State, f: FormData) {
  return run(async () => {
    const r = await cfg.setInspectorIdle(await me(), Number(s(f, "minutes")));
    return `The inspector app now signs out after ${cfg.mins(r.to)} without activity, including inspectors already signed in.`;
  });
}
export async function publishReportAction(_: State, f: FormData) { return run(async () => { await st.publishReport(await me(), s(f, "inspectionId")); return "Report published to the owner."; }); }
export async function decideDisputeAction(_: State, f: FormData) { return run(async () => { await st.decideDispute(await me(), s(f, "stageId"), s(f, "outcome") as st.Decision, s(f, "note")); return "Decision recorded and shared."; }); }
export async function inviteInspectorAction(_: State, f: FormData) {
  return run(async () => {
    await acc.inviteInspector(await me(), { name: s(f, "name"), email: s(f, "email"), phone: s(f, "phone"), inspectorType: s(f, "type"), corenNumber: s(f, "coren") || undefined, certName: s(f, "certName"), guarantorName: s(f, "gname"), guarantorPhone: s(f, "gphone") });
    return "Profile created and invite emailed.";
  });
}
export async function validateInspectorAction(_: State, f: FormData) { return run(async () => { await acc.validateInspector(await me(), s(f, "id")); return "Inspector validated. They can now sign in."; }); }
export async function createAdminAction(_: State, f: FormData) {
  return run(async () => { await acc.createAdmin(await me(), { name: s(f, "name"), email: s(f, "email"), role: s(f, "role") as AdminRole }); return "Admin created. They can set a password with Forgot password."; });
}
export async function setAdminRoleAction(_: State, f: FormData) { return run(async () => { await acc.setAdminRole(await me(), s(f, "id"), s(f, "role") as AdminRole); return "Role changed."; }); }
export async function setAdminDisabledAction(_: State, f: FormData) { return run(async () => { await acc.setAdminDisabled(await me(), s(f, "id"), s(f, "disabled") === "1"); return "Updated."; }); }
export async function dueScanAction(_: State) { return run(async () => { const u = await me(); if (u?.kind !== "admin") throw new UserError("Admins only"); return `${await dueScan()} due-date alerts sent.`; }); }

/* ---------- Inspector ---------- */
export async function submitReportAction(_: State, f: FormData) {
  return run(async () => {
    const lat = Number(s(f, "lat")), lng = Number(s(f, "lng"));
    if (!s(f, "lat") || !isFinite(lat) || !isFinite(lng)) throw new UserError("Turn on location to submit from site");
    const u = await me();
    await st.checkReportSender(u, s(f, "inspectionId")); // before anything is stored
    const files = f.getAll("photos").filter((x): x is File => x instanceof File && x.size > 0);
    if (files.length > st.MAX_REPORT_FILES) throw new UserError(`Send at most ${st.MAX_REPORT_FILES} photos and videos with one report`);
    const media = [];
    for (const file of files) {
      let fileKey: string;
      try { fileKey = await saveUpload(file); } catch { throw new UserError(`${file.name || "A file"} couldn't be added. Use photos (JPG, PNG or WebP) or videos (MP4 or MOV) under 50 MB.`); }
      media.push({ kind: file.type.startsWith("video") ? ("video" as const) : ("photo" as const), fileKey, lat, lng, takenAt: new Date() });
    }
    await st.submitReport(u, s(f, "inspectionId"), { verdict: s(f, "verdict") === "fail" ? "fail" : "pass", notes: s(f, "notes"), lat, lng, media });
    return { go: "/inspector?submitted=1" };
  });
}

/* ---------- Project agreements and the document archive ---------- */
export async function emailAgreementAction(_: State, f: FormData) { return run(async () => `Sent to ${await ag.emailAgreementCopy(await me(), s(f, "projectId"))}`); }
export async function connectArchiveAction(_: State, f: FormData) {
  return run(async () => { const n = await ag.connectArchive(await me(), { account: s(f, "account"), space: s(f, "space"), spaceName: s(f, "spaceName") }); return `Google Drive connected. ${n} file${n === 1 ? "" : "s"} copied.`; });
}
export async function saveArchiveAction(_: State, f: FormData) {
  return run(async () => ag.saveArchiveSettings(await me(), { root: s(f, "root"), pattern: s(f, "pattern"), folders: f.getAll("folders").map(String), autoCopy: f.get("autoCopy") === "on", shareWithParties: f.get("share") === "on", offload: f.get("offload") === "on" }));
}
export async function copyArchiveAction(_: State) { return run(async () => { const n = await ag.copyArchiveNow(await me()); return n ? `${n} file${n === 1 ? "" : "s"} copied to Google Drive` : "Everything is already in Google Drive"; }); }
export async function disconnectArchiveAction(_: State) { return run(async () => { await ag.disconnectArchive(await me()); return "Disconnected. Files already in Drive were left in place."; }); }

/* ---------- Support tickets ---------- */
const supportHome = (k: string) => (k === "inspector" ? "/inspector/support" : `/${k}/support`);
export async function raiseTicketAction(_: State, f: FormData) {
  return run(async () => {
    const u = await me();
    const t = await sup.raiseTicket(u, { subject: s(f, "subject"), category: s(f, "category"), priority: s(f, "priority"), projectId: s(f, "projectId") || null, body: raw(f, "body") });
    return { ok: `Ticket ${sup.ticketNo(t)} sent to SiteProof support.`, go: `${supportHome(u!.kind)}?t=${t.id}` };
  });
}
export async function requesterReplyAction(_: State, f: FormData) {
  return run(async () => {
    if (s(f, "op") === "close") { await sup.requesterClose(await me(), s(f, "ticketId")); return "Ticket closed. Thank you."; }
    return (await sup.requesterReply(await me(), s(f, "ticketId"), raw(f, "body"))) ? "Reopened. SiteProof support has been told." : "Reply sent.";
  });
}
export async function logTicketAction(_: State, f: FormData) {
  return run(async () => {
    const t = await sup.logTicket(await me(), {
      channel: s(f, "channel"), requesterKind: s(f, "requesterKind"), requesterId: s(f, "requesterId") || null, name: s(f, "name"), contact: s(f, "contact"),
      projectId: s(f, "projectId") || null, category: s(f, "category"), priority: s(f, "priority"), subject: s(f, "subject"), body: raw(f, "body"), assignToMe: f.get("mine") === "on",
    });
    return { ok: `Logged as ${sup.ticketNo(t)}.`, go: `/admin/support?t=${t.id}` };
  });
}
export async function updateTicketAction(_: State, f: FormData) {
  return run(async () => {
    const id = s(f, "ticketId"), u = await me();
    if (s(f, "op") === "mine") { await sup.updateTicket(u, id, { assigneeId: u?.id ?? null }); return "Assigned to you."; }
    if (s(f, "op") === "reopen") { await sup.reopenTicket(u, id); return "Reopened."; }
    if (s(f, "op") === "close") { await sup.closeTicket(u, id); return "Closed."; }
    await sup.updateTicket(u, id, { assigneeId: f.has("assigneeId") ? s(f, "assigneeId") || null : undefined, priority: s(f, "priority") || undefined, category: s(f, "category") || undefined, status: s(f, "status") || undefined });
    return "Ticket updated.";
  });
}
export async function adminReplyAction(_: State, f: FormData) {
  return run(async () => {
    const id = s(f, "ticketId"), op = s(f, "op"), body = raw(f, "body"), internal = f.get("internal") === "on";
    if (op === "resolve") { if (internal) throw new UserError('Untick "Internal note": the resolution goes to the requester'); await sup.resolveTicket(await me(), id, body); return "Resolved. The requester has been told."; }
    await sup.adminReply(await me(), id, body, { internal, wait: op === "wait" });
    return internal ? "Note added." : "Reply sent.";
  });
}
