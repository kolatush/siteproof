"use client";
import Link from "next/link";
import { ActionForm, Submit } from "./ActionForm";
import { cancelLoginCodeAction, resendLoginCodeAction, verifyLoginCodeAction } from "@/app/actions";

/** Sign-in, step 2 for every account: the 6-digit code emailed after the password is right. */
export function CodeStep({ kind, demo }: { kind: string; demo?: boolean }) {
  return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>Enter your sign-in code</h1>
      <p className="sm mute">Password accepted. We&apos;ve emailed a 6-digit code to your registered address. It expires in 10 minutes. Never share it with anyone.</p>
      {demo ? <p className="sm demo-otp">Test site: the code is in the <Link href="/demo/outbox" target="_blank">demo outbox</Link>.</p> : null}
      <ActionForm action={verifyLoginCodeAction}>
        <div className="field"><label htmlFor="code">6-digit code</label><input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required autoFocus /></div>
        <Submit>Verify and sign in</Submit>
      </ActionForm>
      <div className="row" style={{ marginTop: 12 }}>
        <ActionForm action={resendLoginCodeAction} render={(st) => <>{st?.ok ? <span className="sm ok" role="status">{st.ok} </span> : null}<Submit cls="alt">Send a new code</Submit></>} />
        <form action={cancelLoginCodeAction}><input type="hidden" name="kind" value={kind} /><button type="submit" className="btn alt">Start again</button></form>
      </div>
    </section>
  );
}
