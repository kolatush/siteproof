"use client";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import { GOOGLE_MAPS_KEY, GOOGLE_MAP_ID, googleRefused, loadGoogleMaps, onGoogleRefused, type LatLng } from "@/lib/maps";

export type { LatLng };
export type MapPoint = LatLng & { label: string; color?: string };

const PIN = `<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 37s12-13.6 12-22A12 12 0 0 0 2 15c0 8.4 12 22 12 22z" fill="#d6127e" stroke="#fff" stroke-width="2"/><circle cx="14" cy="15" r="4.5" fill="#fff"/></svg>`;
const LAGOS: [number, number] = [6.465, 3.52];
const r6 = (n: number) => +n.toFixed(6);

type Props = { pin?: LatLng | null; radius?: number; points?: MapPoint[]; onPick?: (p: LatLng) => void; live?: boolean; className?: string; label?: string };

/**
 * Real street map. Google Maps when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is set, OpenStreetMap otherwise (or if Google refuses the key).
 * pin = site pin; radius = capture limit in metres; points = capture spots;
 * live = follow the device position (inspector app); onPick makes it a pin picker (click, or drag the pin).
 */
export function MapView(props: Props) {
  const { pin, onPick, className = "", label } = props;
  const [google, setGoogle] = useState(() => !!GOOGLE_MAPS_KEY && !googleRefused());
  useEffect(() => onGoogleRefused(() => setGoogle(false)), []);
  const aria = label ?? (onPick ? "Map. Click or tap where the site is to drop the pin; drag the pin to adjust." : "Map of the site pin");
  return (
    <div>
      {google
        ? <GoogleMap key="g" {...props} className={className} aria={aria} onFail={() => setGoogle(false)} />
        : <OsmMap key="o" {...props} className={className} aria={aria} />}
      {pin ? <div className="maplinks"><a href={`https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`} target="_blank" rel="noopener">Open in Google Maps</a><span className="mute num">{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</span></div> : null}
    </div>
  );
}

/** Listens for the inspector app's position updates (InspectorApp dispatches "sp-pos"). */
function useLivePosition(live: boolean | undefined, move: (p: LatLng) => void) {
  const f = useRef(move); f.current = move;
  useEffect(() => {
    if (!live) return;
    const on = (e: Event) => { const d = (e as CustomEvent<LatLng>).detail; if (d) f.current({ lat: d.lat, lng: d.lng }); };
    const last = (window as unknown as { spPos?: LatLng }).spPos; if (last) f.current(last);
    window.addEventListener("sp-pos", on); return () => window.removeEventListener("sp-pos", on);
  }, [live]);
}

/** Bounds of the pin, the capture circle and the capture points, as [south, west, north, east]. */
function extent(pin: LatLng, radius: number | undefined, points: LatLng[]): [number, number, number, number] {
  let s = pin.lat, n = pin.lat, w = pin.lng, e = pin.lng;
  const dl = (radius ?? 0) / 111320, dg = dl / Math.cos((pin.lat * Math.PI) / 180);
  s -= dl; n += dl; w -= dg; e += dg;
  points.forEach((p) => { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lng); e = Math.max(e, p.lng); });
  return [s, w, n, e];
}

function GoogleMap({ pin, radius, points = [], onPick, live, className, aria, onFail }: Props & { aria: string; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ g?: typeof google.maps; map?: google.maps.Map; drawn: { setMap(m: null): void }[]; me?: google.maps.marker.AdvancedMarkerElement; fitted?: boolean }>({ drawn: [] });
  const pick = useRef(onPick); pick.current = onPick;
  const key = JSON.stringify([pin, radius, points]);

  useEffect(() => {
    let gone = false;
    loadGoogleMaps().then((g) => {
      if (gone || !box.current) return;
      const map = new g.Map(box.current, {
        center: pin ? pin : { lat: LAGOS[0], lng: LAGOS[1] }, zoom: pin ? 16 : 11, maxZoom: 21, mapId: GOOGLE_MAP_ID,
        gestureHandling: "cooperative", clickableIcons: false, streetViewControl: false, fullscreenControl: true, mapTypeControl: true,
        mapTypeControlOptions: { mapTypeIds: ["roadmap", "hybrid"] }, scaleControl: true,
      });
      map.addListener("click", (e: google.maps.MapMouseEvent) => { if (e.latLng) pick.current?.({ lat: r6(e.latLng.lat()), lng: r6(e.latLng.lng()) }); });
      st.current = { ...st.current, g, map };
      draw();
    }, () => { if (!gone) onFail(); });
    return () => { gone = true; st.current.drawn.forEach((x) => x.setMap(null)); st.current = { drawn: [] }; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dot(color: string, size: number) {
    const d = document.createElement("div");
    d.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);transform:translateY(50%)`;
    return d;
  }

  function draw() {
    const { g, map } = st.current; if (!g || !map) return;
    st.current.drawn.forEach((x) => x.setMap(null)); st.current.drawn = [];
    const add = <T extends { setMap(m: null): void }>(x: T) => { st.current.drawn.push(x); return x; };
    if (pin && radius) add(new g.Circle({ map, center: pin, radius, strokeColor: "#d6127e", strokeWeight: 1.5, strokeOpacity: 0.9, fillColor: "#d6127e", fillOpacity: 0.08, clickable: false }));
    points.forEach((x) => add(new g.marker.AdvancedMarkerElement({ map, position: x, title: x.label, content: dot(x.color ?? "#0f6f8f", 14) }) as unknown as { setMap(m: null): void }));
    if (pin) {
      const icon = document.createElement("div"); icon.className = "pinic"; icon.innerHTML = PIN;
      const mk = new g.marker.AdvancedMarkerElement({ map, position: pin, title: "Site pin", content: icon, gmpDraggable: !!onPick });
      add(mk as unknown as { setMap(m: null): void });
      if (onPick) mk.addListener("dragend", () => { const p = mk.position as google.maps.LatLngLiteral | google.maps.LatLng | null; if (!p) return; const lat = typeof p.lat === "function" ? p.lat() : p.lat; const lng = typeof p.lng === "function" ? p.lng() : p.lng; pick.current?.({ lat: r6(lat as number), lng: r6(lng as number) }); });
      if (points.length && !st.current.fitted) {
        const [s, w, n, e] = extent(pin, radius, points);
        map.fitBounds({ south: s, west: w, north: n, east: e }, 24); st.current.fitted = true;
        g.event.addListenerOnce(map, "idle", () => { if ((map.getZoom() ?? 0) > 18) map.setZoom(18); });
      } else if (onPick && !map.getBounds()?.contains(pin)) { map.setCenter(pin); map.setZoom(Math.max(map.getZoom() ?? 16, 16)); }
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(draw, [key]);

  useLivePosition(live, (p) => {
    const { g, map } = st.current; if (!g || !map) return;
    if (!st.current.me) st.current.me = new g.marker.AdvancedMarkerElement({ map, position: p, title: "You", content: dot("#1d4ed8", 16), zIndex: 10 });
    else st.current.me.position = p;
  });

  return <div ref={box} className={"lmap gmap " + className} role="application" aria-label={aria} />;
}

function OsmMap({ pin, radius, points = [], onPick, live, className, aria }: Props & { aria: string }) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ L?: typeof Leaflet; map?: Leaflet.Map; layer?: Leaflet.LayerGroup; me?: Leaflet.CircleMarker; fitted?: boolean }>({});
  const pick = useRef(onPick); pick.current = onPick;
  const key = JSON.stringify([pin, radius, points]);

  useEffect(() => {
    let gone = false, ro: ResizeObserver | undefined;
    import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      if (gone || !box.current) return;
      const map = L.map(box.current, { scrollWheelZoom: false, maxZoom: 19 });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
      map.attributionControl.setPrefix(false);
      L.control.scale({ imperial: false }).addTo(map);
      map.on("focus", () => map.scrollWheelZoom.enable()); map.on("blur", () => map.scrollWheelZoom.disable());
      map.on("click", (e: Leaflet.LeafletMouseEvent) => pick.current?.({ lat: r6(e.latlng.lat), lng: r6(e.latlng.lng) }));
      map.setView(pin ? [pin.lat, pin.lng] : LAGOS, pin ? 16 : 11);
      st.current = { L, map, layer: L.layerGroup().addTo(map) };
      ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(box.current);
      draw();
    });
    return () => { gone = true; ro?.disconnect(); st.current.map?.remove(); st.current = {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const { L, map, layer } = st.current; if (!L || !map || !layer) return;
    layer.clearLayers();
    if (pin && radius) L.circle([pin.lat, pin.lng], { radius, color: "#d6127e", weight: 1.5, dashArray: "5 4", fillColor: "#d6127e", fillOpacity: 0.08, interactive: false }).addTo(layer);
    points.forEach((x) => L.circleMarker([x.lat, x.lng], { radius: 7, color: "#fff", weight: 2, fillColor: x.color ?? "#0f6f8f", fillOpacity: 1 }).bindTooltip(x.label).addTo(layer));
    if (pin) {
      const mk = L.marker([pin.lat, pin.lng], { draggable: !!onPick, keyboard: true, title: "Site pin", alt: "Site pin", icon: L.divIcon({ className: "pinic", html: PIN, iconSize: [28, 38], iconAnchor: [14, 37] }) }).addTo(layer);
      if (onPick) mk.on("dragend", () => { const ll = mk.getLatLng(); pick.current?.({ lat: r6(ll.lat), lng: r6(ll.lng) }); });
      if (points.length && !st.current.fitted) {
        const [s, w, n, e] = extent(pin, radius, points);
        map.fitBounds(L.latLngBounds([s, w], [n, e]).pad(0.15), { maxZoom: 18 }); st.current.fitted = true;
      } else if (onPick && !map.getBounds().contains([pin.lat, pin.lng])) map.setView([pin.lat, pin.lng], Math.max(map.getZoom(), 16));
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(draw, [key]);

  useLivePosition(live, (d) => {
    const { L, map } = st.current; if (!L || !map) return;
    if (!st.current.me) st.current.me = L.circleMarker([d.lat, d.lng], { radius: 8, color: "#fff", weight: 2, fillColor: "#1d4ed8", fillOpacity: 1 }).bindTooltip("You").addTo(map);
    else st.current.me.setLatLng([d.lat, d.lng]);
  });

  return <div ref={box} className={"lmap " + className} role="application" aria-label={aria} />;
}
