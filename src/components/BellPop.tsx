"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** The bell button and its dropdown. The content is rendered on the server and passed in.
 *  Opening the bell marks every alert as read, so the counter clears. A click on an alert follows its link and closes the bell. */
export function BellPop({ count: unread, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(unread);
  useEffect(() => setCount(unread), [unread]);
  const toggle = () => {
    if (!open && count) { setCount(0); fetch("/api/notifications", { method: "POST", body: JSON.stringify({ all: true }) }).catch(() => {}); }
    setOpen(!open);
  };
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const c = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    addEventListener("keydown", k); addEventListener("pointerdown", c);
    return () => { removeEventListener("keydown", k); removeEventListener("pointerdown", c); };
  }, [open]);
  return (
    <div className="bellwrap" ref={ref}>
      <button type="button" className="bell" aria-label={"Alerts" + (count ? `, ${count} new` : "")} aria-expanded={open} onClick={toggle}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
        {count ? <span className="belln">{count > 9 ? "9+" : count}</span> : null}
      </button>
      {open ? <div className="pop bellpop" role="dialog" aria-label="Alerts" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>{children}</div> : null}
    </div>
  );
}
