import Link from "next/link";
import type { ReactNode } from "react";
import { dueFlag } from "@/domain/reports";
import { fd, when } from "@/lib/format";
import { signOutAction } from "@/app/actions";
import { IdleSignOut } from "./IdleSignOut";

export const STAGE: Record<string, [string, string, string]> = {
  // status: [label, chip class, who acts next]
  unfunded: ["Awaiting funding", "todo", "owner"],
  funding: ["Funding being confirmed", "act", "admin"],
  advance: ["Funded, advance being paid", "act", "admin"],
  funded: ["Funded, work under way", "", "contractor"],
  requested: ["Inspection requested", "act", "admin"],
  inspecting: ["Inspection under way", "", "inspector"],
  review: ["SiteProof reviewing report", "act", "admin"],
  report: ["Report ready for owner", "act", "owner"],
  approved: ["Approved, releasing", "act", "admin"],
  paid: ["Paid", "done", ""],
  disputed: ["Disputed", "hold", "admin"],
  reinspect: ["Re-inspection under way", "hold", "inspector"],
  decision: ["Awaiting dispute decision", "hold", "admin"],
  hold: ["On hold", "hold", "admin"],
};
export const SCHED: Record<string, [string, string]> = {
  draft: ["Dates not set", "todo"], submitted: ["Waiting for owner approval", "act"], changes: ["Owner asked for changes", "hold"], approved: ["Dates approved", "done"],
};
export const PROJ: Record<string, [string, string]> = {
  submitted: ["Waiting for SiteProof to accept", "act"], accepted: ["Contractor invited", ""], active: ["Active", ""], complete: ["Complete", "done"], rejected: ["Not accepted", "hold"],
};

/** Where an advance-plan project is in agreeing its stages (see dealState). */
export const DEAL: Record<string, [string, string]> = {
  fee: ["Waiting for SiteProof to confirm the setup fee", "act"], invited: ["Contractor invited", ""], propose: ["Contractor preparing stages", "todo"],
  review: ["Stages waiting for the owner", "act"], changes: ["Owner asked for changes", "hold"], agreed: ["Stages agreed", "done"], closed: ["Not accepted", "hold"],
};
export const ModelTag = ({ model }: { model: string }) => <span className="plantag" title="How the contractor is paid on this project">{model === "advance" ? "Agreed advance per stage" : "Pay on approval"}</span>;

export const Chip = ({ c = "", children }: { c?: string; children: ReactNode }) => <span className={`chip ${c}`}>{children}</span>;
/** Project ID tag. With href it opens the project (owner, contractor or admin view). */
export const Pid = ({ code, href }: { code: string; href?: string }) => href ? <Link className="pid" href={href} title={`Open project ${code}`}>{code}</Link> : <span className="pid">{code}</span>;
export const pidHref = (who: "owner" | "contractor" | "admin", id: string) => `/${who}/projects/${id}`;
export const PlanTag = ({ name }: { name: string }) => <span className="plantag" title="Subscribed plan for this project">{name} plan</span>;

export function Due({ end, done, label = "Due" }: { end: string | null | undefined; done?: boolean; label?: string }) {
  if (!end) return null;
  const f = dueFlag(end, !!done);
  return (
    <span className="due">
      <span>{label ? label + " " : ""}<b>{fd(end)}</b>{done ? <span className="mute"> · done</span> : null}</span>
      {f ? <span className={`chip ${f.level}`}>{f.text}</span> : null}
    </span>
  );
}

export function Tile({ k, v, s, href }: { k: string; v: ReactNode; s?: ReactNode; href?: string }) {
  const body = <><div className="k">{k}</div><div className="v">{v}</div>{s ? <div className="s">{s}</div> : null}</>;
  return href ? <Link className="tile drill" href={href} aria-label={`${k}: view details`}>{body}<span className="more" aria-hidden="true">View →</span></Link> : <div className="tile">{body}</div>;
}

export function Bars({ rows, fmt = (v: number) => String(v), links, max: mx, hi }: { rows: [string, number][]; fmt?: (v: number) => string; links?: (label: string) => string | null; max?: number; hi?: (label: string) => boolean }) {
  const max = mx ?? Math.max(1, ...rows.map((r) => r[1]));
  return <div className="bars">{rows.map(([l, v]) => {
    const inner = <><span>{l}</span><span className="tr"><i className={hi?.(l) ? "hi" : undefined} style={{ width: `${(v / max) * 100}%` }} /></span><span className="num">{fmt(v)}</span></>, href = links?.(l);
    return href ? <Link className="hb drill" key={l} href={href} title={`${l}: view details`}>{inner}</Link> : <div className="hb" key={l}>{inner}</div>;
  })}</div>;
}

/** One in-app alert in the SiteProof notification design: bold title, the short message, then how it was sent and when. */
export function NoteItem({ n, cls = "note" }: { n: { title?: string | null; text: string; channels: string[]; createdAt: Date }; cls?: string }) {
  return <div className={cls}>{n.title ? <b className="nt">{n.title}</b> : null}<div>{n.text}</div><div className="meta">{n.channels.join(" + ")} · {when(n.createdAt)}</div></div>;
}

export function Notes({ notes }: { notes: { id: string; title?: string | null; text: string; channels: string[]; createdAt: Date }[] }) {
  if (!notes.length) return <p className="sm mute">No alerts yet.</p>;
  return <>{notes.map((n) => <NoteItem key={n.id} n={n} />)}</>;
}

export type MenuItem = [string, string, (number | string)?, boolean?];
export type MenuEntry = MenuItem | { group: string; items: MenuItem[]; n?: number };

const today = () => new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });

export function Shell({ title, label, menu, current, kind, children, right, bell, theme, top }: {
  title: string; label: string; menu: MenuEntry[]; current: string; kind: string; children: ReactNode; right?: ReactNode; bell?: ReactNode; theme?: string; top?: ReactNode;
}) {
  const link = ([href, l, n, muted]: MenuItem) => (
    <Link key={href} href={href} aria-current={href === current ? "page" : undefined}><span>{l}</span>{n ? <span className={muted ? "sm mute" : "badge"}>{n}</span> : null}</Link>
  );
  return (
    <div className={theme ? `wrap ${theme}` : "wrap"}>
      <div className="shell">
        <nav className="side" aria-label="Menu">
          <Link href="/" className="brand sidebrand"><img src="/siteproof-app-icon.svg" alt="" />SiteProof</Link>
          <div className="lbl">{label}</div>
          {menu.map((e) => Array.isArray(e) ? (e[0] === "---" ? <hr key={"hr" + e[1]} /> : link(e)) : (
            <details key={e.group} className="grp" open={e.items.some(([h]) => h === current) || undefined}>
              <summary className={e.items.some(([h]) => h === current) ? "in" : undefined}><span>{e.group}</span><span className="row" style={{ gap: 6 }}>{e.n ? <span className="badge">{e.n}</span> : null}<span className="chev" aria-hidden="true">›</span></span></summary>
              <div className="sub" role="group" aria-label={e.group}>{e.items.map(link)}</div>
            </details>
          ))}

        </nav>
        <main>
          <div className="ahead"><div className="ptitle"><h1>{title}</h1><span className="sm mute">{today()}</span></div><div className="row">{bell}{right}{kind === "admin" ? null : <form action={signOutAction}><input type="hidden" name="kind" value={kind} /><button className="btn alt">Sign out</button></form>}</div></div>
          {top}
          {children}
        </main>
        {kind === "owner" || kind === "contractor" || kind === "admin" ? <IdleSignOut kind={kind} /> : null}
      </div>
    </div>
  );
}

/** Stage status as the contractor sees it: a funded stage reads as a clear go-ahead. */
export const cStage = (s: { status: keyof typeof STAGE; decisionNote?: string | null }): [string, string] =>
  s.status === "funded" ? [s.decisionNote ? "Funded, redo the work" : "Funded, start work", "done"]
    : s.status === "funding" ? ["Owner paid in, being confirmed", "act"]
    : s.status === "advance" ? ["Funded, your advance is on the way", "act"] : [STAGE[s.status][0], STAGE[s.status][1]];

/** One-line text for list rows: cut with "…" when too long, full text on hover. w = wide, n = narrow. */
export const Clip = ({ t, w, title }: { t?: string | null; w?: "w" | "n"; title?: string }) => t ? <span className={`clip${w ? " " + w : ""}`} title={title ?? t}>{t}</span> : null;
