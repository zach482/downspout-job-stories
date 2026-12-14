"use client";

import { useState } from "react";

type Run = {
  estimatedCostUsd: number;
  jobsPaired: number;
  remaining: number;
  finishedAt: string | null;
} | null;

export function VisionActions({ initial }: { initial: Run }) {
  const [run, setRun] = useState(initial);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(action: "backfill" | "approve-high") {
    setBusy(true);
    setMessage("");
    const response = await fetch("/api/admin/vision", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const body = (await response.json()) as {
      error?: string;
      approved?: number;
      skipped?: number;
      jobsPaired?: number;
      jobsSeen?: number;
      estimatedCostUsd?: number;
      remaining?: number;
    };
    setBusy(false);
    if (!response.ok) {
      setMessage(body.error || "That action did not run.");
      return;
    }
    if (action === "approve-high") {
      setMessage(`Approved ${body.approved || 0} high-confidence draft${body.approved === 1 ? "" : "s"}. ${body.skipped || 0} still need review.`);
      return;
    }
    setRun({
      estimatedCostUsd: body.estimatedCostUsd || 0,
      jobsPaired: body.jobsPaired || 0,
      remaining: body.remaining || 0,
      finishedAt: new Date().toISOString(),
    });
    setMessage(
      `Paired ${body.jobsPaired || 0} of ${body.jobsSeen || 0} drafts. Estimated cost $${(body.estimatedCostUsd || 0).toFixed(4)}. ${body.remaining || 0} drafts still waiting.`,
    );
  }

  return (
    <div className="side-card" style={{ marginBottom: 16 }}>
      <h2>Before and after pairs</h2>
      <p className="help">
        New photos are classified when they sync. This reads the next batch of drafts, builds the composites, and logs the cost. Nothing is published until you approve it.
      </p>
      {run ? (
        <p className="help">
          Last batch paired {run.jobsPaired} and estimated ${run.estimatedCostUsd.toFixed(4)}. {run.remaining} drafts are not paired yet.
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={() => post("backfill")}>
          {busy ? "Working…" : "Pair next drafts"}
        </button>
        <button type="button" className="ghost" disabled={busy} onClick={() => post("approve-high")}>
          Approve all high-confidence
        </button>
      </div>
      {message ? <p className="help">{message}</p> : null}
    </div>
  );
}
