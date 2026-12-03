"use client";
import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

export type LatLng = { lat: number; lng: number };
export type MapPoint = LatLng & { label: string; color?: string };

const PIN = `<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 37s12-13.6 12-22A12 12 0 0 0 2 15c0 8.4 12 22 12 22z" fill="#d6127e" stroke="#fff" stroke-width="2"/><circle cx="14" cy="15" r="4.5" fill="#fff"/></svg>`;
const LAGOS: [number, number] = [6.465, 3.52];

/**
 * Real street map (OpenStreetMap). pin = site pin; radius = capture limit in metres; points = capture spots;
 * live = follow the device position (inspector app); onPick makes it a pin picker (click, or drag the pin).
 */
export function MapView({ pin, radius, points = [], onPick, live, className = "", label }: {
  pin?: LatLng | null; radius?: number; points?: MapPoint[]; onPick?: (p: LatLng) => void; live?: boolean; className?: string; label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ L?: typeof Leaflet; map?: Leaflet.Map; layer?: Leaflet.LayerGroup; me?: Leaflet.CircleMarker; pick?: typeof onPick; fitted?: boolean }>({});
  st.current.pick = onPick;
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
      map.on("click", (e: Leaflet.LeafletMouseEvent) => st.current.pick?.({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }));
      map.setView(pin ? [pin.lat, pin.lng] : LAGOS, pin ? 16 : 11);
      st.current = { ...st.current, L, map, layer: L.layerGroup().addTo(map) };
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
      if (onPick) mk.on("dragend", () => { const ll = mk.getLatLng(); st.current.pick?.({ lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) }); });
      if (points.length && !st.current.fitted) {
        const b = L.latLngBounds([[pin.lat, pin.lng], ...points.map((x) => [x.lat, x.lng] as [number, number])]);
        if (radius) { const dl = radius / 111320, dg = dl / Math.cos((pin.lat * Math.PI) / 180); b.extend([pin.lat - dl, pin.lng - dg]); b.extend([pin.lat + dl, pin.lng + dg]); }
        map.fitBounds(b.pad(0.15), { maxZoom: 18 }); st.current.fitted = true;
      } else if (onPick && !map.getBounds().contains([pin.lat, pin.lng])) map.setView([pin.lat, pin.lng], Math.max(map.getZoom(), 16));
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(draw, [key]);

  useEffect(() => {
    if (!live) return;
    const on = (e: Event) => {
      const { L, map } = st.current; const d = (e as CustomEvent<{ lat: number; lng: number }>).detail; if (!L || !map) return;
      if (!st.current.me) st.current.me = L.circleMarker([d.lat, d.lng], { radius: 8, color: "#fff", weight: 2, fillColor: "#1d4ed8", fillOpacity: 1 }).bindTooltip("You").addTo(map);
      else st.current.me.setLatLng([d.lat, d.lng]);
    };
    window.addEventListener("sp-pos", on); return () => window.removeEventListener("sp-pos", on);
  }, [live]);

  return (
    <div>
      <div ref={box} className={"lmap " + className} role="application" aria-label={label ?? (onPick ? "Map. Click or tap where the site is to drop the pin; drag the pin to adjust." : "Map of the site pin")} />
      {pin ? <div className="maplinks"><a href={`https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`} target="_blank" rel="noopener">Open in Google Maps</a><span className="mute num">{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</span></div> : null}
    </div>
  );
}
