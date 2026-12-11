"use client";
import Link from "next/link";
import { ActionForm, Submit } from "./ActionForm";
import { AppIcon } from "./SignIn";
import { resetWithLinkAction, sendResetAction } from "@/app/actions";

const signInFor = (kind: string) => (kind === "inspector" ? "/inspector/signin" : kind === "admin" ? "/admin/signin" : `/signin/${kind}`);

/** Step 1: ask for a one-time link by email (same card as the prototype's Forgot password). */
export function Reset({ kind }: { kind: string }) {
  const back = signInFor(kind);
  return (
    <section className="card signcard">
      <AppIcon />
      <h1 className="signh">Forgot password</h1>
      <p className="sm mute">Enter the {kind === "inspector" ? "username or email" : "email"} registered to your account. We&apos;ll email you a link to choose a new password.</p>
      <ActionForm action={sendResetAction} hidden={{ kind }} render={(st) => st?.data?.sent ? (
        <>
          <div className="alert okb">Check your inbox for the reset link. It works once and expires in 30 minutes.</div>
          <p className="sm mute">No email after a few minutes? Check your spam folder, or <a href={`/reset/${kind}`}>send another link</a>.</p>
        </>
      ) : (
        <>
          <div className="field"><label htmlFor="rid">{kind === "inspector" ? "Username or registered email" : "Registered email"}</label><input id="rid" name="id" autoComplete="username" required /></div>
          <div className="full"><Submit>Email me a reset link</Submit></div>
        </>
      )} />
      <p className="sm" style={{ marginTop: 12, textAlign: "center" }}><Link href={back}>Back to sign in</Link></p>
    </section>
  );
}

/** Step 2: the page the emailed link opens. */
export function PasswordChanged({ kind }: { kind: string }) {
  return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>Password changed</h1>
      <div className="alert okb" role="status">Your new password is set. Sign in with it now.</div>
      <Link className="btn act" href={signInFor(kind)}>Sign in</Link>
    </section>
  );
}

export function NewPassword({ token, forName, kind, error }: { token: string; forName?: string; kind?: string; error?: string }) {
  if (error) return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>This link can't be used</h1>
      <div className="alert err" role="alert">{error}</div>
      <p className="sm mute">Go to your sign-in page and choose Forgot password to get a new link.</p>
      <div className="row"><Link className="btn alt" href="/signin/owner">Owner sign-in</Link><Link className="btn alt" href="/signin/contractor">Contractor sign-in</Link><Link className="btn alt" href="/inspector/signin">Inspector app</Link></div>
    </section>
  );
  return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>Choose a new password</h1>
      <p className="sm mute">For {forName}. You'll be signed out on every device.</p>
      <ActionForm action={resetWithLinkAction} hidden={{ t: token }} render={(st) => st?.data?.done ? (
        <>
          <div className="alert okb" role="status">{st.ok}</div>
          <Link className="btn act" href={signInFor(st.data.kind ?? kind ?? "owner")}>Sign in</Link>
        </>
      ) : (
        <>
          <div className="field"><label htmlFor="pw">New password</label><input id="pw" name="password" type="password" autoComplete="new-password" required /><span className="hint">At least 10 characters (12 for admins), including a number. Passwords found in public data breaches are refused.</span></div>
          <div className="field"><label htmlFor="pw2">Repeat new password</label><input id="pw2" name="password2" type="password" autoComplete="new-password" required /></div>
          <Submit>Change password</Submit>
        </>
      )} />
    </section>
  );
}
