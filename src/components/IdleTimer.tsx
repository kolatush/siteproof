"use client";
import { useEffect, useRef, useState } from "react";
import { signOutAction } from "@/app/actions";

/** Browser side of the inactivity sign-out for owners, contractors and admins. A tap, click, key press or scroll
 *  counts as activity and keeps the session alive on the server (at most one heartbeat every 20 seconds).
 *  A warning shows for the last 30 seconds; at zero the account is signed out and sent to its sign-in page. */
export function IdleTimer({ kind, idleSeconds }: { kind: "owner" | "contractor" | "admin"; idleSeconds: number }) {
  const IDLE_MS = idleSeconds * 1000, WARN = Math.min(30, Math.max(10, Math.round(idleSeconds / 10)));
  const [left, setLeft] = useState(idleSeconds);
  const last = useRef(Date.now()), beat = useRef(Date.now()), out = useRef<HTMLFormElement>(null), done = useRef(false);

  useEffect(() => {
    const touch = () => {
      last.current = Date.now();
      if (Date.now() - beat.current > 20_000) { beat.current = Date.now(); fetch("/api/heartbeat", { method: "POST" }).catch(() => {}); }
    };
    const ev = ["pointerdown", "keydown", "touchstart", "scroll", "wheel"];
    ev.forEach((e) => window.addEventListener(e, touch, { capture: true, passive: true }));
    const t = setInterval(() => {
      const rem = Math.ceil((IDLE_MS - (Date.now() - last.current)) / 1000);
      setLeft(rem);
      if (rem <= 0 && !done.current) { done.current = true; out.current?.requestSubmit(); }
    }, 1000);
    return () => { ev.forEach((e) => window.removeEventListener(e, touch, { capture: true })); clearInterval(t); };
  }, [IDLE_MS]);

  return (
    <>
      <form ref={out} action={signOutAction} hidden><input type="hidden" name="kind" value={kind} /><input type="hidden" name="timeout" value="1" /></form>
      {left <= WARN ? <div className="toast" role="alert"><b>Signing out in {Math.max(0, left)}s</b> because there&apos;s been no activity. Tap, click or press a key to stay signed in.</div> : null}
    </>
  );
}
