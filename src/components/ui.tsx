import Link from "next/link";
import type { ReactNode } from "react";
import { dueFlag } from "@/domain/reports";
import { fd, when } from "@/lib/format";
import { signOutAction } from "@/app/actions";

export const STAGE: Record<string, [string, string, string]> = {
  // status: [label, chip class, who acts next]
  unfunded: ["Awaiting funding", "todo", "owner"],
  funding: ["Funding being confirmed", "act", "admin"],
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

export const Chip = ({ c = "", children }: { c?: string; children: ReactNode }) => <span className={`chip ${c}`}>{children}</span>;
export const Pid = ({ code }: { code: string }) => <span className="pid">{code}</span>;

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
  return href ? <Link className="tile" href={href}>{body}</Link> : <div className="tile">{body}</div>;
}

export function Bars({ rows, fmt = (v: number) => String(v) }: { rows: [string, number][]; fmt?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return <div className="bars">{rows.map(([l, v]) => <div className="hb" key={l}><span>{l}</span><span className="tr"><i style={{ width: `${(v / max) * 100}%` }} /></span><span className="num">{fmt(v)}</span></div>)}</div>;
}

export function Notes({ notes }: { notes: { id: string; text: string; channels: string[]; createdAt: Date }[] }) {
  if (!notes.length) return <p className="sm mute">No alerts yet.</p>;
  return <>{notes.map((n) => <div className="note" key={n.id}><div><span className="ch">{n.channels.join(" + ")}</span><span className="sm mute">{when(n.createdAt)}</span></div>{n.text}</div>)}</>;
}

export type MenuItem = [string, string, (number | string)?];
export type MenuEntry = MenuItem | { group: string; items: MenuItem[] };

const today = () => new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });

export function Shell({ title, label, menu, current, kind, children, right, bell }: {
  title: string; label: string; menu: MenuEntry[]; current: string; kind: string; children: ReactNode; right?: ReactNode; bell?: ReactNode;
}) {
  const link = ([href, l, n]: MenuItem) => (
    <Link key={href} href={href} aria-current={href === current ? "page" : undefined}><span>{l}</span>{n ? <span className="chip act">{n}</span> : null}</Link>
  );
  return (
    <div className="wrap">
      <div className="shell">
        <nav className="side" aria-label="Menu">
          <div className="lbl">{label}</div>
          {menu.map((e) => Array.isArray(e) ? link(e) : (
            <details key={e.group} className="grp" open={e.items.some(([h]) => h === current) || undefined}>
              <summary className={e.items.some(([h]) => h === current) ? "in" : undefined}><span>{e.group}</span><span className="chev" aria-hidden="true">›</span></summary>
              <div className="sub" role="group" aria-label={e.group}>{e.items.map(link)}</div>
            </details>
          ))}
          <hr />
          <form action={signOutAction}><input type="hidden" name="kind" value={kind} /><button className="btn alt small" style={{ width: "100%" }}>Sign out</button></form>
        </nav>
        <main>
          <div className="ahead"><div className="ptitle"><h1>{title}</h1><span className="sm mute">{today()}</span></div><div className="row">{right}{bell}</div></div>
          {children}
        </main>
      </div>
    </div>
  );
}
