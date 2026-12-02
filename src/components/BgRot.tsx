"use client";
import { useEffect, useState } from "react";

/** Photos crossfade slowly (12 s each, with a gentle zoom); a single photo just zooms slowly. Still for reduced motion. */
export function BgRot({ imgs, cls = "" }: { imgs: string[]; cls?: string }) {
  const [i, setI] = useState(0);
  const key = imgs.join();
  useEffect(() => {
    setI(0);
    if (imgs.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % imgs.length), 12000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div className={`bgrot${imgs.length === 1 ? " one" : ""}${cls ? " " + cls : ""}`} aria-hidden="true">
      {imgs.map((u, j) => <i key={u} className={j === i ? "on" : ""} style={{ backgroundImage: `url(${u})` }} />)}
    </div>
  );
}
