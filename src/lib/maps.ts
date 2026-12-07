/// <reference types="google.maps" />
/**
 * Which map the app shows. With NEXT_PUBLIC_GOOGLE_MAPS_API_KEY set (on Vercel, per environment) the maps are Google Maps;
 * without it, or if Google refuses the key (wrong domain, billing off), they fall back to OpenStreetMap.
 * The key is public by design: it is sent to the browser and protected by its website restriction in Google Cloud.
 * NEXT_PUBLIC_ values are built into the page, so redeploy after changing them.
 */
export const GOOGLE_MAPS_KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "").trim();
/** Map ID for Google's Advanced Markers. Optional: Google's demo ID works until you create your own. */
export const GOOGLE_MAP_ID = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID ?? "").trim() || "DEMO_MAP_ID";

export type LatLng = { lat: number; lng: number };

let loading: Promise<typeof google.maps> | null = null;
let refused = false;
const failed = new Set<() => void>();

/** True once Google has refused the key in this tab; maps then use OpenStreetMap. */
export const googleRefused = () => refused;

/** Called when Google refuses the key after loading (gm_authFailure), so open maps can switch to OpenStreetMap. */
export function onGoogleRefused(f: () => void) { failed.add(f); return () => { failed.delete(f); }; }

/** Loads the Maps JavaScript API once per tab. Rejects when there is no key or the script can't load. */
export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (!GOOGLE_MAPS_KEY || refused) return Promise.reject(new Error("no-google-maps"));
  if (typeof window === "undefined") return Promise.reject(new Error("server"));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>;
    w.__spMapsReady = () => resolve(window.google.maps);
    w.gm_authFailure = () => { refused = true; failed.forEach((f) => f()); };
    const s = document.createElement("script");
    const q = new URLSearchParams({ key: GOOGLE_MAPS_KEY, v: "weekly", loading: "async", libraries: "marker", region: "NG", callback: "__spMapsReady" });
    s.src = "https://maps.googleapis.com/maps/api/js?" + q;
    s.async = true;
    s.onerror = () => { loading = null; refused = true; reject(new Error("google-maps-load-failed")); };
    document.head.append(s);
  });
  return loading;
}

/**
 * Finds an address on the map. Uses Google's Geocoding when Google Maps is on, otherwise OpenStreetMap's Nominatim.
 * Results are limited to Nigeria. Returns null when nothing matches.
 */
export async function findAddress(address: string): Promise<(LatLng & { label: string }) | null> {
  const q = address.trim(); if (!q) return null;
  const round = (n: number) => +n.toFixed(6);
  try {
    const g = await loadGoogleMaps();
    const { results } = await new g.Geocoder().geocode({ address: q, region: "ng", componentRestrictions: { country: "NG" } });
    const r = results[0]; if (!r) return null;
    return { lat: round(r.geometry.location.lat()), lng: round(r.geometry.location.lng()), label: r.formatted_address };
  } catch (e) {
    if (GOOGLE_MAPS_KEY && !refused && (e as { code?: string })?.code === "ZERO_RESULTS") return null;
  }
  const res = await fetch("https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "jsonv2", limit: "1", countrycodes: "ng" }), { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("search-failed");
  const [r] = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  return r ? { lat: round(+r.lat), lng: round(+r.lon), label: r.display_name } : null;
}
