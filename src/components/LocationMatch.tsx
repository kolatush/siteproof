import { SITE_RADIUS_M } from "@/lib/config";
import { distanceM } from "@/lib/geo";
import { when } from "@/lib/format";

type Cap = { id?: string; kind: string; lat: number | null; lng: number | null; takenAt?: Date | null };

/** Distance of each capture from the owner's pin, and whether all of them are within the limit. */
export function geoMatch(media: Cap[], pin: { lat: number; lng: number }, R = SITE_RADIUS_M) {
  const rows = media.filter((m) => m.lat != null && m.lng != null).map((m) => ({ ...m, d: Math.round(distanceM(m.lat!, m.lng!, pin.lat, pin.lng)) }));
  const out = rows.filter((r) => r.d > R).length, ds = rows.map((r) => r.d);
  return { rows, n: rows.length, out, ok: rows.length > 0 && !out, min: ds.length ? Math.min(...ds) : 0, max: ds.length ? Math.max(...ds) : 0 };
}

/** The location match box shown on a submitted report: overall pass or fail, then each capture's distance. */
export function LocationMatch({ media, pin, table = true, radius: R = SITE_RADIUS_M }: { media: Cap[]; pin: { lat: number; lng: number } | null; table?: boolean; radius?: number }) {
  if (!pin) return <div className="geomatch fail" role="status"><b>Location match: not checked</b><p className="sm" style={{ margin: "4px 0 0" }}>This project has no site pin, so captures can&apos;t be matched to the site.</p></div>;
  const g = geoMatch(media, pin, R);
  return (
    <>
      <div className={`geomatch ${g.ok ? "pass" : "fail"}`} role="status">
        <div className="row between" style={{ gap: 8 }}><b>Location match: {g.ok ? "Passed" : g.n ? "Failed" : "No location on captures"}</b><span className={`chip ${g.ok ? "done" : "hold"}`}>{g.ok ? "Inspector was on site" : "Check the visit"}</span></div>
        <p className="sm" style={{ margin: "4px 0 0" }}>{g.n ? (g.ok ? `All ${g.n} capture${g.n === 1 ? " was" : "s were"} taken within ${g.max} m of the site pin the owner set (limit ${R} m). Closest ${g.min} m, furthest ${g.max} m.` : `${g.out} of ${g.n} captures were more than ${R} m from the owner's site pin.`) : "None of the captures carried a location."}</p>
      </div>
      {table ? <LocationTable media={media} pin={pin} radius={R} /> : null}
    </>
  );
}
/** Each capture's distance from the pin, with an on-site tick. */
export function LocationTable({ media, pin, radius: R = SITE_RADIUS_M }: { media: Cap[]; pin: { lat: number; lng: number }; radius?: number }) {
  const g = geoMatch(media, pin, R);
  if (!g.n) return null;
  return (
    <div className="scroll"><table><thead><tr><th>#</th><th>Capture</th><th>Taken</th><th className="r">From pin</th><th>Match</th></tr></thead><tbody>
        {g.rows.map((r, j) => <tr key={r.id ?? j}><td>{j + 1}</td><td>{r.kind === "video" ? "Video" : "Photo"}</td><td className="sm num">{when(r.takenAt ?? null)}</td><td className="r num">{r.d} m</td><td className={`sm ${r.d <= R ? "ok" : "bad"}`}>{r.d <= R ? "✓ On site" : "✗ Too far"}</td></tr>)}
      </tbody></table></div>
  );
}
