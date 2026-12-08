"use client";
import Link from "next/link";
import { useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { openInviteAction, signInAction } from "@/app/actions";

const RT: Record<string, string> = { owner: "Owner", contractor: "Contractor", admin: "SiteProof admin", inspector: "Inspector" };

export const AppIcon = ({ size = 52 }: { size?: number }) => <img className="appicon" src="/siteproof-app-icon.svg" alt="" width={size} height={size} style={{ display: "block", margin: "4px 0 12px", borderRadius: size * 0.225 }} />;

/* Same card as the prototype: app icon, "Sign in", account type, full-width button, links centred underneath. */
export function SignIn({ kind, idleText = "5 minutes", notice }: { kind: string; idleText?: string; notice?: string }) {
  const insp = kind === "inspector";
  const [inv, setInv] = useState({ pid: "", code: "" });
  return (
    <section className="card signcard">
      <AppIcon />
      <h1 className="signh">Sign in</h1>
      {notice ? <div className="alert err" role="status">{notice}</div> : null}
      <p className="sm mute">{insp ? `For SiteProof inspectors. You're signed out after ${idleText} without activity.` : `${RT[kind]} account · two-step verification`}</p>
      <ActionForm action={signInAction} hidden={{ kind }}>
        <div className="field"><label htmlFor="id">{insp ? "Username" : "Email"}</label><input id="id" name="id" autoComplete="username" required /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <div className="full"><Submit>Sign in</Submit></div>
      </ActionForm>
      <p className="sm" style={{ marginTop: 12, textAlign: "center" }}><Link href={`/reset/${kind}`}>Forgot password?</Link></p>
      {kind === "owner" ? <p className="sm" style={{ textAlign: "center" }}>New to SiteProof? <Link href="/register">Create an owner account</Link></p> : null}
      {insp ? <p className="sm" style={{ textAlign: "center" }}>New inspector? <Link href="/inspector/accept">Accept your invite</Link></p> : null}
      {kind === "contractor" ? (
        <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
          <p className="sm">Invited by an owner? Enter the Project ID and code from your WhatsApp message.</p>
          <ActionForm action={openInviteAction}>
            <div className="row"><input name="pid" aria-label="Project ID" placeholder="SP-LAG-2026-0001" required value={inv.pid} onChange={(e) => setInv({ ...inv, pid: e.target.value })} style={{ flex: "2 1 9rem" }} /><input name="code" aria-label="Invite code" placeholder="Code" inputMode="numeric" maxLength={6} required value={inv.code} onChange={(e) => setInv({ ...inv, code: e.target.value })} style={{ flex: "1 1 6rem" }} /><Submit cls="alt">Open invite</Submit></div>
          </ActionForm>
        </div>
      ) : null}
    </section>
  );
}
