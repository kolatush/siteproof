"use client";
import Link from "next/link";
import { ActionForm, Submit } from "./ActionForm";
import { signInAction } from "@/app/actions";
import { CodeStep } from "./CodeStep";

const LABEL: Record<string, string> = { owner: "Owner", contractor: "Contractor", admin: "SiteProof admin", inspector: "Inspector" };

export function SignIn({ kind, step = "password", demo }: { kind: string; step?: "password" | "code"; demo?: boolean }) {
  const insp = kind === "inspector";
  if (step === "code") return <CodeStep kind={kind} demo={demo} />;
  return (
    <section className="card">
      <h1 style={{ marginBottom: 6 }}>{LABEL[kind]} sign-in</h1>
      <p className="sm mute">{insp ? "Use the username and password you created when you accepted your invite. You can sign in once SiteProof has validated your account. " : ""}Two-step sign-in: after your password we email you a 6-digit code.</p>
      <ActionForm action={signInAction} hidden={{ kind }}>
        <div className="field"><label htmlFor="id">{insp ? "Username" : "Email"}</label><input id="id" name="id" autoComplete="username" required /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <div className="row between"><Submit>Sign in</Submit><Link href={`/reset/${kind}`}>Forgot password?</Link></div>
      </ActionForm>
      {insp ? <p className="sm" style={{ marginTop: 14 }}>New inspector? <Link href="/inspector/accept">Accept your invite</Link></p> : null}
      {kind === "owner" ? <p className="sm" style={{ marginTop: 14 }}>New to SiteProof? <Link href="/register">Create an account</Link></p> : null}
    </section>
  );
}
