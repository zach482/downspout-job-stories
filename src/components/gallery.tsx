"use client";

import { useMemo, useState } from "react";

type Photo = {
  id: string;
  url: string;
  role: "before" | "after" | "general";
  alt: string;
  isCover: boolean;
};

export function Gallery({ photos, compareMode = "slider" }: { photos: Photo[]; compareMode?: "slider" | "pair" | "single" }) {
  const initial = photos.find((photo) => photo.isCover)?.id || photos[0]?.id;
  const [activeId, setActiveId] = useState(initial);
  const active = photos.find((photo) => photo.id === activeId) || photos[0];
  const before = useMemo(() => photos.find((photo) => photo.role === "before"), [photos]);
  const after = useMemo(() => photos.find((photo) => photo.role === "after"), [photos]);
  const [split, setSplit] = useState(56);
  if (!active) return null;
  if (before && after && compareMode === "pair") {
    return (
      <div className="gallery pair">
        <figure>
          <img src={before.url} alt={before.alt} />
          <span className="badge">Before</span>
        </figure>
        <figure>
          <img src={after.url} alt={after.alt} />
          <span className="badge">After</span>
        </figure>
      </div>
    );
  }
  if (before && after && compareMode !== "single") {
    return (
      <div className="gallery">
        <div className="compare">
          <img src={after.url} alt={after.alt} />
          <img src={before.url} alt={before.alt} style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
          <span className="badge">Before</span>
          <span className="badge after">After</span>
          <span className="handle" style={{ left: `${split}%` }} />
          <input
            type="range"
            min={8}
            max={92}
            value={split}
            aria-label="Before and after comparison"
            onChange={(event) => setSplit(Number(event.target.value))}
          />
        </div>
      </div>
    );
  }
  const hasBefore = Boolean(before);
  const hasAfter = Boolean(after);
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
