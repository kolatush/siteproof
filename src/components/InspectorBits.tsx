import type { InspectorStats } from "@/lib/inspectors";

export function Score({ s }: { s: InspectorStats }) {
  return s.jobs
    ? <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}><span className="tr" style={{ flex: 1, minWidth: 60 }}><i style={{ width: s.score + "%" }} /></span><span className="num">{s.score}</span></div>
    : <span className="sm mute">No jobs yet</span>;
}
