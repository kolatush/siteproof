"use client";
import Link from "next/link";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { resetAction, sendResetAction } from "@/app/actions";

export function Reset({ kind }: { kind: string }) {
  const [id, setId] = useState("");
  const back = kind === "inspector" ? "/inspector/signin" : `/signin/${kind}`;
  return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>Reset your password</h1>
      <p className="sm mute">We'll email a 6-digit code to the email address registered on your account. Enter it below to choose a new password.</p>
      <ActionForm action={sendResetAction} hidden={{ kind }}>
        <div className="field"><label htmlFor="rid">{kind === "inspector" ? "Username or email" : "Email"}</label><input id="rid" name="id" value={id} onChange={(e) => setId(e.target.value)} required /></div>
        <Submit cls="alt">Email me a code</Submit>
      </ActionForm>
      <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
      <ActionForm action={resetAction} hidden={{ kind, id }} render={(s) => s?.data?.done ? <Link className="btn act" href={back}>Sign in</Link> : (
        <>
          <div className="field"><label htmlFor="code">6-digit code</label><input id="code" name="code" inputMode="numeric" maxLength={6} required /></div>
          <div className="field"><label htmlFor="pw">New password</label><input id="pw" name="password" type="password" autoComplete="new-password" required /><span className="hint">At least 8 characters, including a number.</span></div>
          <div className="field"><label htmlFor="pw2">Repeat new password</label><input id="pw2" name="password2" type="password" autoComplete="new-password" required /></div>
          <div className="row between"><Submit>Change password</Submit><Link href={back}>Back to sign-in</Link></div>
        </>
      )} />
    </section>
  );
}
