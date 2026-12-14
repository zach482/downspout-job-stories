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

export function PhotoPairing({
  photos,
  compact = false,
  jobId,
  confidence = null,
  reason = "",
  beforeAfterUrl = null,
  socialUrl = null,
}: {
  photos: Photo[];
  compact?: boolean;
  jobId?: string;
  confidence?: number | null;
  reason?: string;
  beforeAfterUrl?: string | null;
  socialUrl?: string | null;
}) {
  const [items, setItems] = useState(photos);
  const [message, setMessage] = useState("");
  const [sideUrl, setSideUrl] = useState(beforeAfterUrl);
  const [squareUrl, setSquareUrl] = useState(socialUrl);
  const [busy, setBusy] = useState(false);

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
    if (jobId) {
      const refreshed = await fetch(`/api/admin/jobs/${jobId}/vision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "rebuild" }),
      });
      const next = (await refreshed.json()) as { job?: { beforeAfterUrl?: string | null; socialUrl?: string | null } };
      if (refreshed.ok && next.job) {
        setSideUrl(next.job.beforeAfterUrl || null);
        setSquareUrl(next.job.socialUrl || null);
      }
    }
  }

  async function approve() {
    if (!jobId) return;
    setBusy(true);
    setMessage("");
    const response = await fetch(`/api/admin/jobs/${jobId}/vision`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    });
    const body = (await response.json()) as { error?: string };
    setBusy(false);
    setMessage(response.ok ? "Pair approved and published." : body.error || "Could not approve the pair.");
  }

  if (!items.length) return <p className="help">No photos yet. The next Housecall Pro sync can add them.</p>;
  return (
    <div>
      {compact ? null : (
        <>
          <h2 style={{ marginBottom: "0.2rem" }}>Confirm the before and after</h2>
          <p className="help">
            The suggested pair stays off the public page until you approve it. Approve pair publishes that before, after, and hero. Swapping a photo rebuilds the composites. Hide anything that should not be used.
          </p>
        </>
      )}
      {confidence != null ? (
        <p className="help" style={{ marginTop: 0 }}>
          Suggested pair confidence {Math.round(confidence * 100)}%. {reason}
        </p>
      ) : null}
      {sideUrl || squareUrl ? (
        <div className="photo-admin" style={{ marginBottom: 12 }}>
          {sideUrl ? (
            <article>
              <img src={sideUrl} alt="Before and after composite" />
              <div className="controls">
                <strong>Side by side</strong>
              </div>
            </article>
          ) : null}
          {squareUrl ? (
            <article>
              <img src={squareUrl} alt="Square before and after" />
              <div className="controls">
                <strong>Social square</strong>
              </div>
            </article>
          ) : null}
        </div>
      ) : null}
      {jobId ? (
        <div className="actions" style={{ marginBottom: 12 }}>
          <button type="button" className="primary" disabled={busy || confidence == null} onClick={approve}>
            {busy ? "Approving…" : "Approve pair"}
          </button>
        </div>
      ) : null}
      {message ? <p className={message.startsWith("Pair approved") ? "help" : "error"}>{message}</p> : null}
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
