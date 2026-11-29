import { notFound } from "next/navigation";
import { ActionForm, Submit } from "@/components/ActionForm";
import { StageTable } from "@/components/StageTable";
import { contractorJoinAction } from "@/app/actions";
import { project, stagesOf, user } from "@/lib/queries";

export const metadata = { title: "Join your project" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const p = await project((await params).id);
  if (!p || p.status !== "accepted") notFound();
  const [ss, o, c] = await Promise.all([stagesOf(p.id), user(p.ownerId), user(p.contractorId)]);
  const existing = c?.status === "active";
  return (
    <div className="wrap" style={{ maxWidth: 820 }}>
      <h1 style={{ marginBottom: 6 }}>Join {p.name}</h1>
      <p className="mute">{o?.name} has invited {c?.name} to build this project with SiteProof. Each stage is funded with the escrow partner before you start, and paid after an independent inspection.</p>
      <section className="card"><h2>Milestone agreement</h2><StageTable stages={ss} approved={false} /></section>
      <section className="card">
        <ActionForm action={contractorJoinAction} hidden={{ projectId: p.id }}>
          <div className="field"><label htmlFor="code">Invite code</label><input id="code" name="code" inputMode="numeric" maxLength={6} required /><span className="hint">The 6-digit code in your WhatsApp or email invite.</span></div>
          <div className="field"><label htmlFor="nin">Your NIN</label><input id="nin" name="nin" inputMode="numeric" maxLength={11} required /></div>
          <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" defaultValue={c?.email} required /></div>
          <div className="field"><label htmlFor="password">{existing ? "Your SiteProof password" : "Choose a password"}</label><input id="password" name="password" type="password" autoComplete={existing ? "current-password" : "new-password"} required /></div>
          {existing ? <input type="hidden" name="password2" value="" /> : <div className="field"><label htmlFor="password2">Repeat password</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>}
          <label className="check"><input type="checkbox" name="agree" /><span>I accept the milestone agreement. After joining, I'll set the start and end dates for the project and each stage, for the owner to approve.</span></label>
          <Submit>Accept agreement and join</Submit>
        </ActionForm>
      </section>
    </div>
  );
}
