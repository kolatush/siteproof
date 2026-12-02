"use client";
import Link from "next/link";
import { ActionForm, Submit } from "./ActionForm";
import { cancelLoginCodeAction, resendLoginCodeAction, signInAction, verifyLoginCodeAction } from "@/app/actions";

/** Admin sign-in, step 1 (password) or step 2 (6-digit code emailed to the admin). */
export function AdminSignIn({ step, demoCode }: { step: "password" | "code"; demoCode?: string }) {
  if (step === "code") return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>Enter your sign-in code</h1>
      <p className="sm mute">We've emailed a 6-digit code to your SiteProof address. It expires in 10 minutes. Never share it with anyone.</p>
      {demoCode ? <p className="sm demo-otp">Test site: the code is in the <Link href="/demo/outbox" target="_blank">demo outbox</Link>.</p> : null}
      <ActionForm action={verifyLoginCodeAction}>
        <div className="field"><label htmlFor="code">6-digit code</label><input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required autoFocus /></div>
        <Submit>Verify and sign in</Submit>
      </ActionForm>
      <div className="row" style={{ marginTop: 12 }}>
        <ActionForm action={resendLoginCodeAction} render={(st) => <>{st?.ok ? <span className="sm ok" role="status">{st.ok} </span> : null}<Submit cls="alt">Send a new code</Submit></>} />
        <form action={cancelLoginCodeAction}><button type="submit" className="btn alt">Start again</button></form>
      </div>
    </section>
  );
  return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>SiteProof admin sign-in</h1>
      <p className="sm mute">Two-step sign-in: after your password we email you a 6-digit code.</p>
      <ActionForm action={signInAction} hidden={{ kind: "admin" }}>
        <div className="field"><label htmlFor="id">Email</label><input id="id" name="id" type="email" autoComplete="username" required /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <div className="row between"><Submit>Sign in</Submit><Link href="/reset/admin">Forgot password?</Link></div>
      </ActionForm>
    </section>
  );
}
