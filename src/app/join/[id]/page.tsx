import { notFound } from "next/navigation";
import { ActionForm, Submit } from "@/components/ActionForm";
import { StageTable } from "@/components/StageTable";
import { contractorJoinAction, joinCodeAction } from "@/app/actions";
import { INVITE_BAD, inviteTokenOk, tryContractorCode } from "@/domain/projects";
import { project, stagesOf, user } from "@/lib/queries";
import { ADVANCE_MAX, BANKS } from "@/lib/config";
import { F, reveal } from "@/lib/crypto";

export const metadata = { title: "Join your project" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ code?: string; t?: string }> }) {
  const p = await project((await params).id);
  const q = await searchParams;
  const code0 = (q.code ?? "").replace(/\D/g, "").slice(0, 6), token = (q.t ?? "").replace(/[^\w-]/g, "").slice(0, 100);
  if (!p || p.status !== "accepted") notFound();
  /* The emailed Join link carries a long token, so the contractor goes straight in. Otherwise, until the invite code is
     entered, show only the project name: who is involved, their email and the stage amounts stay hidden from anyone who
     only has the link. A wrong code in the address counts as a try, like one typed in the form. */
  const viaLink = inviteTokenOk(p, token);
  const codeOk = !viaLink && !!code0 && (await tryContractorCode(p, code0));
  if (!viaLink && !codeOk) return (
    <div className="wrap" style={{ maxWidth: 560 }}>
      <h1 style={{ marginBottom: 6 }}>Join {p.name}</h1>
      <p className="mute">Enter the 6-digit invite code from your WhatsApp or email message to see the project and its agreement.</p>
      <section className="card">
        {code0 ? <div className="alert err" role="alert">{INVITE_BAD}</div> : null}
        <ActionForm action={joinCodeAction} hidden={{ projectId: p.id }}>
          <div className="field"><label htmlFor="code">Invite code</label><input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} defaultValue={code0} required /></div>
          <Submit>Continue</Submit>
        </ActionForm>
      </section>
    </div>
  );
  const [ss, o, c] = await Promise.all([stagesOf(p.id), user(p.ownerId), user(p.contractorId)]);
  const existing = c?.status === "active";
  return (
    <div className="wrap" style={{ maxWidth: 820 }}>
      <h1 style={{ marginBottom: 6 }}>Join {p.name}</h1>
      {p.paymentModel === "advance" ? <>
        <p className="mute">{o?.name} has invited {c?.name} to build this project with SiteProof on <b>agreed advance per stage</b>.</p>
        <section className="card"><h2>How you&apos;re paid on this project</h2>
          <ol className="sm" style={{ paddingLeft: 18, margin: 0 }}>
            <li>After joining, you propose the stages: a price, dates and the advance you need for each (up to {ADVANCE_MAX}% of the stage).</li>
            <li>{o?.name.split(" ")[0]} accepts, or sends them back with notes on what to change. You revise and resubmit until you agree.</li>
            <li>Once agreed, the project starts. When the owner funds a stage with the escrow partner, you get its advance. The rest is paid after an independent inspection passes.</li>
          </ol></section>
      </> : <>
      <p className="mute">{o?.name} has invited {c?.name} to build this project with SiteProof. Each stage is funded with the escrow partner before you start, and paid after an independent inspection.</p>
      <section className="card"><h2>Milestone agreement</h2><StageTable stages={ss} approved={false} /></section>
      </>}
      <section className="card">
        <ActionForm action={contractorJoinAction} hidden={viaLink ? { projectId: p.id, t: token } : { projectId: p.id }}>
          {viaLink ? null : <div className="field"><label htmlFor="code">Invite code</label><input id="code" name="code" inputMode="numeric" maxLength={6} defaultValue={code0} required /><span className="hint">The 6-digit code in your WhatsApp or email invite.</span></div>}
          <div className="field"><label htmlFor="nin">Your NIN</label><input id="nin" name="nin" inputMode="numeric" maxLength={11} required /></div>
          <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" defaultValue={c?.email} required /></div>
          <div className="field"><label htmlFor="password">{existing ? "Your SiteProof password" : "Choose a password"}</label><input id="password" name="password" type="password" autoComplete={existing ? "current-password" : "new-password"} required />{existing ? null : <span className="hint">At least 10 characters, including a number.</span>}</div>
          {existing ? <input type="hidden" name="password2" value="" /> : <div className="field"><label htmlFor="password2">Repeat password</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>}
          {existing && c?.payoutBank ? <p className="sm">Stage payments go to your account on file: <b>{c.payoutBank} ····{(reveal(c.payoutAccount, F.payoutAccount) ?? "").slice(-4)}</b>.</p> : <>
            <h2 style={{ margin: "16px 0 4px" }}>Bank account for stage payments <span className="reqtag">Required</span></h2>
            <p className="sm mute">The escrow partner pays each approved stage into this account. Use an account in your name or your company&apos;s name.</p>
            <div className="field"><label htmlFor="bank">Bank</label><select id="bank" name="bank" required defaultValue=""><option value="" disabled>Choose your bank</option>{BANKS.map((b) => <option key={b}>{b}</option>)}</select></div>
            <div className="field"><label htmlFor="account">Account number (10-digit NUBAN)</label><input id="account" name="account" inputMode="numeric" pattern="\d{10}" maxLength={10} required /></div>
            <div className="field"><label htmlFor="accountName">Account name</label><input id="accountName" name="accountName" required /><span className="hint">Exactly as your bank shows it. SiteProof checks it before the first payment.</span></div>
          </>}
          <label className="check"><input type="checkbox" name="agree" /><span>{p.paymentModel === "advance" ? "I accept the milestone agreement. After joining, I'll propose the stages, prices, dates and advance for the owner to agree." : "I accept the milestone agreement. After joining, I'll set the start and end dates for the project and each stage, for the owner to approve."}</span></label>
          <Submit>Accept agreement and join</Submit>
        </ActionForm>
      </section>
    </div>
  );
}
