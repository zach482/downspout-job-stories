"use client";

import { useState } from "react";

type Photo = {
  id: string;
  url: string;
  isCover: boolean;
  role: "before" | "after" | "general";
  suggestedRole: string;
  suggestionReason: string;
  roleConfirmed: boolean;
  hidden: boolean;
  reviewFlag: string;
  capturedAt: string | null;
};

export function PhotoPairing({ photos, compact = false }: { photos: Photo[]; compact?: boolean }) {
  const [items, setItems] = useState(photos);
  const [message, setMessage] = useState("");

  async function tap(id: string, action: string) {
    setMessage("");
    const response = await fetch(`/api/admin/photos/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const body = (await response.json()) as { error?: string; photos?: Photo[] };
    if (!response.ok || !body.photos) {
      setMessage(body.error || "Could not update that photo.");
      return;
    }
    setItems(body.photos);
  }

  if (!items.length) return <p className="help">No photos yet. The next Housecall Pro sync can add them.</p>;
  return (
    <div>
      {compact ? null : (
        <>
          <h2 style={{ marginBottom: "0.2rem" }}>Confirm the before and after</h2>
          <p className="help">
            Suggestions stay off the public page until you tap Before, After, or Hero. Hide a photo to keep it out. Nothing publishes while a visible photo is still unconfirmed.
          </p>
        </>
      )}
      {message ? <p className="error">{message}</p> : null}
      <div className="photo-admin">
        {items.map((photo) => (
          <article key={photo.id} style={photo.hidden ? { opacity: 0.45 } : undefined}>
            <img src={photo.url} alt="" />
            <div className="controls">
              <strong>{photo.roleConfirmed ? `Confirmed ${photo.role}` : "Not confirmed"}</strong>
              {photo.isCover ? <span className="chip">Hero</span> : null}
              {photo.suggestedRole ? (
                <p className="help" style={{ margin: 0 }}>
                  Suggested {photo.suggestedRole}. {photo.suggestionReason}
                </p>
              ) : null}
              {photo.reviewFlag ? <p className="help" style={{ margin: 0 }}>Flagged: {photo.reviewFlag.replaceAll("_", " ")}</p> : null}
              <div className="actions">
                <button type="button" className="ghost" onClick={() => tap(photo.id, "before")}>
                  Before
                </button>
                <button type="button" className="ghost" onClick={() => tap(photo.id, "after")}>
                  After
                </button>
                <button type="button" className="ghost" onClick={() => tap(photo.id, "hero")}>
                  Hero
                </button>
                <button type="button" className="ghost" onClick={() => tap(photo.id, photo.hidden ? "unhide" : "hide")}>
                  {photo.hidden ? "Unhide" : "Hide"}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
