"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { changePasswordAction, myResetLinkAction } from "@/app/actions";

/** Password and sign-in, on every account's own profile. */
export function SecurityCard({ signIn, resetTo, changed, twoStep }: { signIn: [string, string]; resetTo: string; changed: string; twoStep?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card secure">
      <h2>Password and sign-in</h2>
      <div className="kv"><span className="mute">{signIn[0]}</span><span>{signIn[1]}</span></div>
      <div className="kv"><span className="mute">Reset links go to</span><span>{resetTo}</span></div>
      <div className="kv"><span className="mute">Password last changed</span><span>{changed}</span></div>
      {twoStep ? <div className="kv"><span className="mute">Two-step sign-in</span><span className="ok">On · code by email</span></div> : null}
      {open ? (
        <ActionForm action={changePasswordAction} className="cpform" render={(st) => st?.data?.done ? (
          <><div className="alert okb" role="status">Your password is changed. Other devices have been signed out.</div><button type="button" className="btn alt" onClick={() => setOpen(false)}>Done</button></>
        ) : (
          <>
            <h3>Change password</h3>
            <div className="field"><label htmlFor="cp-cur">Current password</label><input id="cp-cur" name="current" type="password" autoComplete="current-password" required /></div>
            <div className="field"><label htmlFor="cp-np">New password</label><input id="cp-np" name="password" type="password" autoComplete="new-password" required /></div>
            <div className="field"><label htmlFor="cp-np2">Repeat new password</label><input id="cp-np2" name="password2" type="password" autoComplete="new-password" required /></div>
            <p className="sm mute">At least 10 characters (12 for admins), including a number. Passwords found in public data breaches are refused. You&apos;ll stay signed in here; other devices are signed out.</p>
            <div className="row"><Submit>Save new password</Submit><button type="button" className="btn alt" onClick={() => setOpen(false)}>Cancel</button></div>
          </>
        )} />
      ) : (
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="btn act" onClick={() => setOpen(true)}>Change password</button>
          <ActionForm action={myResetLinkAction}><Submit cls="alt">Forgot it? Email me a reset link</Submit></ActionForm>
        </div>
      )}
    </section>
  );
}
