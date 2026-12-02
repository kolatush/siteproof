"use client";
import Link from "next/link";
import { ActionForm, Submit } from "./ActionForm";
import { signInAction } from "@/app/actions";
import { CodeStep } from "./CodeStep";

/** Admin sign-in, step 1 (password) or step 2 (6-digit code emailed to the admin). */
export function AdminSignIn({ step, demoCode }: { step: "password" | "code"; demoCode?: string }) {
  if (step === "code") return <CodeStep kind="admin" demo={!!demoCode} />;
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
