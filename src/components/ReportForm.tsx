"use client";
import { useEffect, useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { submitReportAction } from "@/app/actions";
import { SITE_RADIUS_M } from "@/lib/config";
import { distanceM } from "@/lib/geo";

/* Shrink phone photos (often 3–8 MB) to about 1600 px JPEG before upload, so reports send quickly on mobile data. */
async function shrink(f: File): Promise<File> {
  if (!f.type.startsWith("image/")) return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.8));
    return blob ? new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
  } catch {
    return f;
  }
}
const MAX_TOTAL = 4 * 1024 * 1024;

export function ReportForm({ inspectionId, pin, radius = SITE_RADIUS_M }: { inspectionId: string; pin?: { lat: number; lng: number } | null; radius?: number }) {
  const [pos, setPos] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false), [warn, setWarn] = useState("");
  const onFiles = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    if (!files.length) return setCount(0);
    setBusy(true); setWarn("");
    const out = await Promise.all(files.map(shrink));
    const dt = new DataTransfer();
    let total = 0;
    for (const f of out) { total += f.size; dt.items.add(f); }
    input.files = dt.files;
    setCount(out.length); setBusy(false);
    if (total > MAX_TOTAL) setWarn("These files are too large to send together. Keep any video under about 20 seconds, or send fewer.");
  };
  useEffect(() => {
    const h = (e: Event) => setPos((e as CustomEvent).detail);
    const last = (window as unknown as { spPos?: { lat: number; lng: number; acc: number } }).spPos;
    if (last) setPos(last);
    window.addEventListener("sp-pos", h);
    return () => window.removeEventListener("sp-pos", h);
  }, []);
  return (
    <ActionForm action={submitReportAction} hidden={{ inspectionId, lat: pos ? String(pos.lat) : "", lng: pos ? String(pos.lng) : "" }}>
      <p className="sm">{pos ? <span className="ok">Location on · {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)} (±{Math.round(pos.acc)} m)</span> : <span className="bad">Waiting for your location…</span>}</p>
      <div className="field"><label htmlFor="photos">Photos and a short video, taken on site</label>
        <input id="photos" name="photos" type="file" accept="image/*,video/*" capture="environment" multiple onChange={(e) => onFiles(e.currentTarget)} />
        {warn ? <span className="bad sm">{warn}</span> : null}<span className="hint">{busy ? "Preparing photos…" : `${count} selected`} · at least 4 photos. Each is stamped with your location and time.</span></div>
      {pin && pos ? (() => { const d = Math.round(distanceM(pos.lat, pos.lng, pin.lat, pin.lng)), ok = d <= radius; return (
        <div className={`geomatch ${ok ? "pass" : "fail"}`} role="status" style={{ marginBottom: 12 }}>
          <div className="row between" style={{ gap: 8 }}><b>Location match: {ok ? "Passed" : "Too far from the site"}</b><span className={`chip ${ok ? "done" : "hold"}`}>{d} m from the pin</span></div>
          <p className="sm" style={{ margin: "4px 0 0" }}>{ok ? `You're within ${radius} m of the site pin the owner set. The server checks this again when you submit.` : `Go within ${radius} m of the site pin the owner set before you take photos and submit. Reports from further away are refused.`}</p>
        </div>); })() : null}
      <div className="field"><label htmlFor="verdict">Is the stage complete as agreed?</label><select id="verdict" name="verdict"><option value="pass">Yes, complete as agreed</option><option value="fail">No, not complete</option></select></div>
      <div className="field"><label htmlFor="notes">What you checked</label><textarea id="notes" name="notes" required /></div>
      <Submit>Submit report</Submit>
    </ActionForm>
  );
}
