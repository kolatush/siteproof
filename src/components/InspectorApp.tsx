"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { signOutAction } from "@/app/actions";

/** Inspector app guard: signs out after the Super admin's inactivity limit, requires location, and shows push notifications. */
export function InspectorApp({ children, idleSeconds }: { children: ReactNode; idleSeconds: number }) {
  const IDLE_MS = idleSeconds * 1000, warnAt = Math.min(30, Math.max(15, Math.round(idleSeconds / 10)));
  const span = idleSeconds % 60 ? `${idleSeconds} seconds` : `${idleSeconds / 60} minute${idleSeconds === 60 ? "" : "s"}`;
  const [loc, setLoc] = useState<"checking" | "on" | "off">("checking");
  const [left, setLeft] = useState(IDLE_MS / 1000);
  const [push, setPush] = useState<{ id: string; title?: string; text: string } | null>(null);
  const last = useRef(Date.now()), beat = useRef(0), out = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!("geolocation" in navigator)) { setLoc("off"); return; }
    const id = navigator.geolocation.watchPosition(
      (p) => { setLoc("on"); const detail = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }; (window as unknown as { spPos?: typeof detail }).spPos = detail; window.dispatchEvent(new CustomEvent("sp-pos", { detail })); },
      () => setLoc("off"), { enableHighAccuracy: true, maximumAge: 10_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  useEffect(() => {
    const touch = () => {
      last.current = Date.now();
      if (Date.now() - beat.current > 20_000) { beat.current = Date.now(); fetch("/api/heartbeat", { method: "POST" }).catch(() => {}); }
    };
    const ev = ["pointerdown", "keydown", "touchstart", "scroll"];
    ev.forEach((e) => window.addEventListener(e, touch, { capture: true, passive: true }));
    const t = setInterval(() => {
      const rem = Math.ceil((IDLE_MS - (Date.now() - last.current)) / 1000);
      setLeft(rem);
      if (rem <= 0) out.current?.requestSubmit();
    }, 1000);
    return () => { ev.forEach((e) => window.removeEventListener(e, touch, { capture: true })); clearInterval(t); };
  }, [IDLE_MS]);

  useEffect(() => {
    const poll = async () => {
      const r = await fetch("/api/notifications").catch(() => null);
      if (r?.status === 401) { window.location.href = "/inspector/signin?timeout=1"; return; }
      const j = r ? await r.json() : null;
      if (j?.notes?.[0]) {
        setPush(j.notes[0]);
        if ("Notification" in window && Notification.permission === "granted") new Notification(j.notes[0].title || "SiteProof", { body: j.notes[0].text, icon: "/siteproof-app-icon-192.png" });
      }
    };
    poll();
    const t = setInterval(poll, 15_000);
    return () => clearInterval(t);
  }, []);

  const dismiss = async () => { if (push) await fetch("/api/notifications", { method: "POST", body: JSON.stringify({ id: push.id }) }); setPush(null); };

  return (
    <div className="phone">
      <form ref={out} action={signOutAction} hidden><input type="hidden" name="kind" value="inspector" /></form>
      {push ? <div className="banner" role="status"><div className="row between"><b>{push.title || "SiteProof"}</b><button type="button" className="btn alt small" style={{ color: "inherit" }} onClick={dismiss}>Dismiss</button></div>{push.text}</div> : null}
      {loc === "off" ? (
        <section className="card gate">
          <h2>Turn on location</h2>
          <p className="sm">SiteProof needs your location to confirm you're on site. Allow location for this app in your phone's settings, then reload.</p>
          <button type="button" className="btn act" onClick={() => window.location.reload()}>I've turned it on</button>
        </section>
      ) : loc === "checking" ? <section className="card gate"><p className="mute">Checking your location…</p></section> : children}
      <div className="row between sm mute" style={{ marginTop: 10 }}>
        <span>{left <= warnAt ? <b className="bad">Signing out in {left}s. Tap to stay signed in.</b> : `Signs out after ${span} without activity`}</span>
        <button type="button" className="btn alt small" onClick={() => "Notification" in window && Notification.requestPermission()}>Allow notifications</button>
      </div>
    </div>
  );
}
