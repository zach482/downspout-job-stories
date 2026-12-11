"use client";

import { useMemo, useState } from "react";

type Photo = {
  id: string;
  url: string;
  role: "before" | "after" | "general";
  alt: string;
  isCover: boolean;
};

export function Gallery({ photos }: { photos: Photo[] }) {
  const initial = photos.find((photo) => photo.isCover)?.id || photos[0]?.id;
  const [activeId, setActiveId] = useState(initial);
  const active = photos.find((photo) => photo.id === activeId) || photos[0];
  const hasBefore = useMemo(() => photos.some((photo) => photo.role === "before"), [photos]);
  const hasAfter = useMemo(() => photos.some((photo) => photo.role === "after"), [photos]);
  if (!active) return null;
  const label = active.role === "before" ? "Before" : active.role === "after" ? "After" : "Project";

  function showRole(role: "before" | "after") {
    const photo = photos.find((item) => item.role === role);
    if (photo) setActiveId(photo.id);
  }

  return (
    <div className="gallery">
      <div className="stage">
        <img src={active.url} alt={active.alt} />
        <span className="badge">{label}</span>
      </div>
      <div className="thumbs" role="tablist" aria-label="Project photos">
        {hasBefore && hasAfter ? (
          <>
            <button type="button" onClick={() => showRole("before")}>
              Before
            </button>
            <button type="button" onClick={() => showRole("after")}>
              After
            </button>
          </>
        ) : null}
        {photos.map((photo) => (
          <button
            key={photo.id}
            type="button"
            className={photo.id === active.id ? "active" : ""}
            onClick={() => setActiveId(photo.id)}
            aria-label={photo.alt}
          >
            <img src={photo.url} alt="" />
          </button>
        ))}
      </div>
    </div>
  );
}
