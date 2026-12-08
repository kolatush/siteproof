"use client";
import Link from "next/link";
import { ActionForm, Submit } from "./ActionForm";
import { AppIcon, SignIn } from "./SignIn";
import { cancelLoginCodeAction, resendLoginCodeAction, verifyLoginCodeAction } from "@/app/actions";
import { LOGIN_CODE_MINUTES } from "@/lib/config";

/** Website sign-in for owners, contractors and admins: step 1 (password) or step 2 (6-digit code emailed to them).
 *  Same cards as the prototype. */
export function TwoStepSignIn({ kind, step, demoCode, notice }: { kind: "owner" | "contractor" | "admin"; step: "password" | "code"; demoCode?: string; notice?: string }) {
  if (step === "code") return (
    <section className="card signcard">
      <AppIcon />
      <h1 className="signh">Two-step verification</h1>
      <p className="sm mute">Password accepted. Enter the 6-digit code we emailed to {kind === "admin" ? "your SiteProof address" : "you"}. It expires in {LOGIN_CODE_MINUTES} minutes. Never share it with anyone.</p>
      {demoCode ? <p className="sm demo-otp">Test site: the code is in the <Link href="/demo/outbox" target="_blank">demo outbox</Link>.</p> : null}
      <ActionForm action={verifyLoginCodeAction}>
        <div className="field"><label htmlFor="code">6-digit code</label><input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required autoFocus /></div>
        <div className="full"><Submit>Verify and sign in</Submit></div>
      </ActionForm>
      <div style={{ marginTop: 12, textAlign: "center" }}>
        <ActionForm action={resendLoginCodeAction} render={(st) => <>{st?.ok ? <p className="sm ok" role="status">{st.ok}</p> : null}<Submit cls="alt">Send a new code</Submit></>} />
      </div>
      <form action={cancelLoginCodeAction} style={{ textAlign: "center", marginTop: 8 }}><input type="hidden" name="kind" value={kind} /><button type="submit" className="linkbtn sm">Back to sign in</button></form>
    </section>
  );
  return <SignIn kind={kind} notice={notice} />;
}

export const AdminSignIn = ({ step, demoCode, notice }: { step: "password" | "code"; demoCode?: string; notice?: string }) => <TwoStepSignIn kind="admin" step={step} demoCode={demoCode} notice={notice} />;
