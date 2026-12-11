"use client";
/* Cloudflare Turnstile bot check. Renders nothing unless NEXT_PUBLIC_TURNSTILE_SITE_KEY is set. The widget adds a hidden
   "cf-turnstile-response" field to the form it sits in. A token works once, so `reset` changes after each submit to get a new one. */
import { useEffect, useRef } from "react";

declare global {
  interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id: string) => void } }
}
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;
function load() {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((ok, bad) => {
    const s = document.createElement("script");
    s.src = SRC; s.async = true; s.onload = () => ok(); s.onerror = () => { loading = null; bad(new Error("Turnstile didn't load")); };
    document.head.appendChild(s);
  });
  return loading;
}

export function Turnstile({ reset, action }: { reset?: unknown; action?: string }) {
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const el = useRef<HTMLDivElement>(null), id = useRef<string | null>(null);
  useEffect(() => {
    if (!key || !el.current) return;
    let gone = false;
    load().then(() => {
      if (gone || !el.current || !window.turnstile) return;
      id.current = window.turnstile.render(el.current, { sitekey: key, action, appearance: "interaction-only", "response-field-name": "cf-turnstile-response" });
    }).catch(() => {});
    return () => { gone = true; if (id.current && window.turnstile) window.turnstile.remove(id.current); id.current = null; };
  }, [key, action]);
  useEffect(() => { if (id.current && window.turnstile) window.turnstile.reset(id.current); }, [reset]);
  if (!key) return null;
  return <div ref={el} className="turnstile" />;
}
