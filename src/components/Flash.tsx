"use client";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Shows the result of the last action as a toast, even when the item it acted on has left the page. */
export function Flash() {
  const [msg, setMsg] = useState<string | null>(null);
  const path = usePathname(), qs = useSearchParams();
  useEffect(() => {
    const read = () => {
      const m = document.cookie.match(/(?:^|; )sp_flash=([^;]*)/);
      if (m) { setMsg(decodeURIComponent(decodeURIComponent(m[1]))); document.cookie = "sp_flash=; path=/; max-age=0"; }
    };
    read();
    const t = setInterval(read, 400);
    return () => clearInterval(t);
  }, [path, qs]);
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), 7000); return () => clearTimeout(t); } }, [msg]);
  return msg ? <div className="toast" role="status" onClick={() => setMsg(null)}>{msg}</div> : null;
}
