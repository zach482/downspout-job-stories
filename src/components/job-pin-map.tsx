"use client";

import { useEffect, useRef } from "react";

export function JobPinMap({
  lat,
  lng,
  maxZoom,
  label,
}: {
  lat: number;
  lng: number;
  maxZoom: number;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: { remove: () => void } | null = null;
    let cancelled = false;
    (async () => {
      const leaflet = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      const L = leaflet.default;
      if (cancelled || !ref.current) return;
      const view = L.map(ref.current, { maxZoom, scrollWheelZoom: false }).setView([lat, lng], Math.min(13, maxZoom));
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(view);
      const icon = L.divIcon({
        className: "ds-pin",
        html: "<span></span>",
        iconSize: [22, 22],
        iconAnchor: [11, 22],
      });
      L.marker([lat, lng], { icon, keyboard: false }).addTo(view);
      map = view;
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng, maxZoom]);

  return (
    <div className="map-frame">
      <div ref={ref} className="map-canvas" role="img" aria-label={`Approximate map pin for ${label}`} />
      <p className="map-note">Approximate location for {label}. The pin is offset from the property, and the map will not zoom closer than level {maxZoom}.</p>
    </div>
  );
}
