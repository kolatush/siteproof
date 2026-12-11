import { notFound } from "next/navigation";
import { isPlanSetupFee, planOf } from "@/lib/config";
import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip, Pid, pidHref } from "@/components/ui";
import { confirmPaymentAction, confirmSetupFeeAction, verifyPaymentAction } from "@/app/actions";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/rbac";
import { ngn, when } from "@/lib/format";
import { F, reveal } from "@/lib/crypto";

export const metadata = { title: "Payments" };
const KIND: Record<string, string> = { fund: "Escrow funding", advance: "Stage advance", release: "Stage release", payout: "Inspector payout" };

export default async function Page({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const a = await requireUser("admin");
  if (!can(a.adminRole, "verify") && !can(a.adminRole, "confirm")) notFound();
  const f = (await searchParams).f ?? "open";
  const [pays, ps, ss, users, ins, media, profs, fees] = await Promise.all([
    db.select().from(schema.payments), db.select().from(schema.projects), db.select().from(schema.stages), db.select().from(schema.users),
    db.select().from(schema.inspections), db.select().from(schema.inspectionMedia), db.select().from(schema.inspectorProfiles), db.select().from(schema.fees),
  ]);
  const feeWait = can(a.adminRole, "confirm") ? ps.filter((p) => p.status === "submitted" && !p.setupFeeConfirmedAt) : [];
  const U = (id: string | null) => users.find((u) => u.id === id);
  const seeBank = can(a.adminRole, "onboard") || can(a.adminRole, "confirm");
  const list = pays.filter((p) => f === "all" || (f === "open" ? p.status === "pending" || p.status === "verified" : f === "done" ? p.status === "confirmed" : p.status === f))
    .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime());
  const tabs: [string, string][] = [["open", "Open"], ["pending", "Waiting for verification"], ["verified", "Waiting for confirmation"], ["done", "Completed"], ["all", "All"]];
  return (
    <AdminShell a={a} title="Payments" current="/admin/payments">
      <section className="card"><h2>Payment control</h2>
        <p className="sm"><b>Money in:</b> when an owner funds a stage, a <b>Finance or Super admin</b> verifies the escrow partner holds the money. That one check starts the stage.</p>
        <p className="sm"><b>Money out</b> (advances, stage releases and inspector payouts) needs two different admins: a <b>Project admin</b> verifies it against the project record, then a <b>Finance admin</b> confirms it. Nobody can confirm a payment they verified. SiteProof never holds escrow money: verifying funding records the partner&apos;s confirmation, and confirming an advance or release sends the partner an instruction.</p>
        <div className="row">{tabs.map(([k, l]) => <a key={k} className={`btn small ${k === f ? "" : "alt"}`} href={`?f=${k}`}>{l} {pays.filter((p) => k === "all" || (k === "open" ? p.status === "pending" || p.status === "verified" : k === "done" ? p.status === "confirmed" : p.status === k)).length}</a>)}</div>
      </section>
      {feeWait.length ? <section className="card" id="setup"><h2>Setup fees to confirm ({feeWait.length})</h2>
        <p className="sm mute">The owner paid the plan setup fee by card when submitting the project. Check the money has arrived, then confirm. A Super admin can accept the project only after this.</p>
        {feeWait.map((p) => { const f = fees.find((x) => x.projectId === p.id && isPlanSetupFee(x)); return (
          <div className="q" key={p.id}><div><b><Pid code={p.code} href={pidHref("admin", p.id)} /> {p.name}</b><div className="sm mute">{p.paymentModel === "advance" ? "Agreed advance per stage: confirming invites the contractor · " : ""}{planOf(p.plan).name} plan{p.extraMilestones ? ` + ${p.extraMilestones} extra milestones` : ""} · {U(p.ownerId)?.name} · {f ? ngn(f.amount) : "–"} · ref {f?.ref ?? "–"} · paid {when(f?.createdAt ?? p.createdAt)}</div></div>
            <div className="acts"><ActionForm action={confirmSetupFeeAction} hidden={{ projectId: p.id }}><Submit>Confirm setup fee received</Submit></ActionForm></div></div>); })}
      </section> : null}
      {list.length ? list.map((p) => {
        const pr = ps.find((x) => x.id === p.projectId)!, st = ss.find((x) => x.id === p.stageId), x = ins.find((i) => i.id === p.inspectionId);
        const prof = profs.find((q) => q.userId === p.payeeId);
        return (
          <section className="card" key={p.id} id={p.id}>
            <div className="row between"><div><b>{KIND[p.kind]}</b> · <Pid code={pr.code} href={pidHref("admin", pr.id)} /> {pr.name}{st ? ` · stage ${st.idx + 1}: ${st.name}` : ""}</div><span className="num" style={{ fontWeight: 800, fontSize: "1.15rem" }}>{ngn(p.amount)}</span></div>
            <div className="kv"><span>Reference</span><span>{p.externalRef ?? "–"}</span></div>
            {p.kind === "payout" && x ? <>
              <div className="kv"><span>Inspector</span><span>{U(p.payeeId)?.name}</span></div>
              <div className="kv"><span>Work</span><span>{x.kind} inspection · submitted {when(x.submittedAt)}{x.submittedAt && x.submittedAt > x.deadline ? " (late)" : " (on time)"} · {media.filter((m) => m.inspectionId === x.id).length} photos and videos</span></div>
              <div className="kv"><span>Notes</span><span className="sm">{x.notes}</span></div>
              <div className="kv"><span>Pay to</span><span>{seeBank ? `${prof?.bankName ?? ""} ${reveal(prof?.bankAccount, F.inspectorBank) ?? ""}` : "Bank account on file (visible to Finance and Super admins)"}</span></div>
            </> : null}
            {p.kind === "advance" && st ? <div className="kv"><span>Agreed advance</span><span>{st.advancePct}% of {ngn(st.amount)} · to {U(p.payeeId)?.name}. The rest is paid after the inspection passes.</span></div> : null}
            {p.kind === "fund" ? <>
              <div className="kv"><span>Verified (Finance or Super admin)</span><span>{p.confirmedBy ? `${U(p.confirmedBy)?.name} · ${when(p.confirmedAt)}` : <span className="bad">Not verified</span>}</span></div>
              {p.status !== "confirmed" ? (can(a.adminRole, "confirm") ? (
                <ActionForm action={confirmPaymentAction} hidden={{ id: p.id }}>
                  <label className="check"><input type="checkbox" name="sure" /><span>I&apos;ve checked the escrow partner holds {ngn(p.amount)} for this stage (ref {p.externalRef ?? "–"}). Verifying starts the stage{st?.advancePct ? ` and queues the agreed ${st.advancePct}% advance` : ""}. This is logged with my name.</span></label>
                  <Submit small>Verify funds held</Submit>
                </ActionForm>
              ) : <p className="sm mute">A Finance or Super admin verifies escrow funding.</p>) : null}
            </> : <>
            <div className="kv"><span>1. Verified (Project admin)</span><span>{p.verifiedBy ? `${U(p.verifiedBy)?.name} · ${when(p.verifiedAt)}` : <span className="bad">Not verified</span>}</span></div>
            <div className="kv"><span>2. Confirmed (Finance admin)</span><span>{p.confirmedBy ? `${U(p.confirmedBy)?.name} · ${when(p.confirmedAt)}` : p.verifiedBy ? "Waiting" : "Blocked until verified"}</span></div>
            {p.status === "pending" && can(a.adminRole, "verify") ? (
              <ActionForm action={verifyPaymentAction} hidden={{ id: p.id }}>
                <label className="check"><input type="checkbox" name="sure" /><span>I&apos;ve checked this {p.kind === "payout" ? "visit" : "payment"} against the project record{p.kind === "advance" ? " and the agreed advance" : ""}. This is logged with my name.</span></label>
                <Submit small>Verify {p.kind === "payout" ? "payout" : "payment"}</Submit>
              </ActionForm>
            ) : null}
            {p.status === "verified" && can(a.adminRole, "confirm") ? (p.verifiedBy === a.id ? <p className="sm mute">You verified this, so a different admin must confirm it.</p> : (
              <ActionForm action={confirmPaymentAction} hidden={{ id: p.id }}>
                <label className="check"><input type="checkbox" name="sure" /><span>{p.kind === "advance" ? "Send the advance instruction to the escrow partner." : p.kind === "release" ? "Send the release instruction to the escrow partner." : "Mark this payout as paid from SiteProof's own account."}</span></label>
                <Submit small>{p.kind === "advance" ? "Send advance instruction" : p.kind === "release" ? "Send release instruction" : "Mark paid"}</Submit>
              </ActionForm>
            )) : null}
            </>}
            {p.status === "confirmed" ? <Chip c="done">Completed</Chip> : null}
          </section>
        );
      }) : <section className="card"><p className="mute">Nothing here.</p></section>}
    </AdminShell>
  );
}
