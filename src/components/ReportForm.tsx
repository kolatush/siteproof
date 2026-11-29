"use client";
import { useEffect, useState } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { submitReportAction } from "@/app/actions";

export function ReportForm({ inspectionId }: { inspectionId: string }) {
  const [pos, setPos] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const h = (e: Event) => setPos((e as CustomEvent).detail);
    window.addEventListener("sp-pos", h);
    return () => window.removeEventListener("sp-pos", h);
  }, []);
  return (
    <ActionForm action={submitReportAction} hidden={{ inspectionId, lat: pos ? String(pos.lat) : "", lng: pos ? String(pos.lng) : "" }}>
      <p className="sm">{pos ? <span className="ok">Location on · {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)} (±{Math.round(pos.acc)} m)</span> : <span className="bad">Waiting for your location…</span>}</p>
      <div className="field"><label htmlFor="photos">Photos and a short video, taken on site</label>
        <input id="photos" name="photos" type="file" accept="image/*,video/*" capture="environment" multiple onChange={(e) => setCount(e.target.files?.length ?? 0)} />
        <span className="hint">{count} selected · at least 4 photos. Each is stamped with your location and time.</span></div>
      <div className="field"><label htmlFor="verdict">Is the stage complete as agreed?</label><select id="verdict" name="verdict"><option value="pass">Yes, complete as agreed</option><option value="fail">No, not complete</option></select></div>
      <div className="field"><label htmlFor="notes">What you checked</label><textarea id="notes" name="notes" required /></div>
      <Submit>Submit report</Submit>
    </ActionForm>
  );
}
