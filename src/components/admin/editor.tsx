"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SERVICE_CATALOG } from "@/lib/services";

type Photo = {
  id: string;
  url: string;
  isCover: boolean;
  role: "before" | "after" | "general";
  sortOrder: number;
  alt: string;
};

type Review = {
  reviewerName: string;
  rating: number;
  text: string;
  ownerResponse: string;
  source: string;
};

type Job = {
  id: string;
  title: string;
  description: string;
  neighborhood: string;
  locationLabel: string;
  town: string;
  state: string;
  zip: string;
  status: "draft" | "published" | "hidden";
  isShowcase: boolean;
  pinMode: "offset" | "town_center";
  hasCoordinates: boolean;
  serviceLabels: string[];
  hcpJobType: string | null;
  hcpTags: string[];
  source: string;
  href: string;
  summary?: string;
  summaryStatus?: string;
  photos: Photo[];
  reviews: Array<Review & { id: string }>;
};

export function JobEditor({ job, offsetFeet }: { job: Job; offsetFeet: number }) {
  const router = useRouter();
  const [title, setTitle] = useState(job.title);
  const [description, setDescription] = useState(job.description);
  const [summary, setSummary] = useState(job.summary || "");
  const [summaryStatus, setSummaryStatus] = useState(job.summaryStatus || "");
  const [neighborhood, setNeighborhood] = useState(job.neighborhood);
  const [labels, setLabels] = useState<string[]>(job.serviceLabels);
  const [showcase, setShowcase] = useState(job.isShowcase);
  const [pinMode, setPinMode] = useState(job.pinMode);
  const [photos, setPhotos] = useState<Photo[]>(job.photos);
  const existing = job.reviews[0];
  const [includeReview, setIncludeReview] = useState(Boolean(existing));
  const [review, setReview] = useState<Review>({
    reviewerName: existing?.reviewerName || "",
    rating: existing?.rating || 5,
    text: existing?.text || "",
    ownerResponse: existing?.ownerResponse || "",
    source: existing?.source || "google",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const catalog = useMemo(() => {
    const extra = labels.filter((label) => !SERVICE_CATALOG.includes(label as (typeof SERVICE_CATALOG)[number]));
    return [...SERVICE_CATALOG, ...extra];
  }, [labels]);

  function toggleLabel(label: string) {
    setLabels((current) => (current.includes(label) ? current.filter((item) => item !== label) : [...current, label]));
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...photos];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setPhotos(next);
  }

  async function save(status: Job["status"]) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/admin/jobs/${job.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title,
        description,
        neighborhood,
        serviceLabels: labels,
        isShowcase: showcase,
        pinMode,
        status,
        photos: photos.map((photo, index) => ({
          id: photo.id,
          role: photo.role,
          isCover: photo.isCover,
          sortOrder: index,
        })),
        review: includeReview ? review : null,
      }),
    });
    const body = (await response.json()) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error || "Could not save.");
      return;
    }
    router.refresh();
    if (status !== job.status) router.push("/admin");
  }

  const previewPlace = neighborhood.trim() || job.town;

  return (
    <div className="editor-grid">
      <div className="panel" style={{ background: "white", borderRadius: 18, border: "1px solid var(--line)" }}>
        <label>
          Title
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>
          Description
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label>
          Project summary {summaryStatus ? `(${summaryStatus})` : ""}
          <textarea value={summary} onChange={(event) => setSummary(event.target.value)} />
        </label>
        <div className="actions">
          <button
            type="button"
            className="ghost"
            onClick={async () => {
              const response = await fetch(`/api/admin/jobs/${job.id}/summary`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: "{}",
              });
              const body = await response.json();
              if (body.job) {
                setSummary(body.job.summary || "");
                setSummaryStatus(body.job.summaryStatus || "draft");
              }
            }}
          >
            Generate summary
          </button>
          <button
            type="button"
            className="ghost"
            onClick={async () => {
              const response = await fetch(`/api/admin/jobs/${job.id}/summary`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ approve: true, summary }),
              });
              const body = await response.json();
              if (body.job) setSummaryStatus(body.job.summaryStatus || "approved");
            }}
          >
            Approve summary
          </button>
        </div>
        <label>
          Neighborhood or village
          <input
            value={neighborhood}
            placeholder="Conimicut, Wakefield, The Point…"
            onChange={(event) => setNeighborhood(event.target.value)}
          />
        </label>
        <p className="help">Public location: {previewPlace}, {job.state} {job.zip}. Do not enter a street.</p>
        <p>
          <strong>Service labels</strong>
        </p>
        <div className="checks">
          {catalog.map((label) => (
            <label key={label}>
              <input type="checkbox" checked={labels.includes(label)} onChange={() => toggleLabel(label)} />
              {label}
            </label>
          ))}
        </div>
        <div className="photo-admin" style={{ marginTop: "1rem" }}>
          {photos.map((photo, index) => (
            <article key={photo.id}>
              <img src={photo.url} alt={photo.alt} />
              <div className="controls">
                <select
                  value={photo.role}
                  onChange={(event) =>
                    setPhotos((current) =>
                      current.map((item) =>
                        item.id === photo.id ? { ...item, role: event.target.value as Photo["role"] } : item,
                      ),
                    )
                  }
                >
                  <option value="before">Before</option>
                  <option value="after">After</option>
                  <option value="general">General</option>
                </select>
                <label>
                  <input
                    type="radio"
                    name="cover"
                    checked={photo.isCover}
                    onChange={() =>
                      setPhotos((current) => current.map((item) => ({ ...item, isCover: item.id === photo.id })))
                    }
                  />{" "}
                  Cover
                </label>
                <div className="actions">
                  <button type="button" className="ghost" onClick={() => move(index, -1)}>
                    Left
                  </button>
                  <button type="button" className="ghost" onClick={() => move(index, 1)}>
                    Right
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
        {photos.length === 0 ? <p className="help">No photos yet. The next Housecall Pro sync can add them.</p> : null}
      </div>
      <div>
        <div className="side-card">
          <p className="meta">
            {job.hcpJobType || "Job"} · {job.source === "seed" ? "Example" : job.source} · {job.status}
          </p>
          {job.source === "seed" ? (
            <p className="help">
              Example story, using the sample photos. Remove these from Settings once real Housecall Pro and CompanyCam photos are in.
            </p>
          ) : null}
          <p className="help">Tags from Housecall Pro: {job.hcpTags.join(", ") || "none"}</p>
          <label>
            <input type="checkbox" checked={showcase} onChange={(event) => setShowcase(event.target.checked)} /> Featured
            on the homepage
          </label>
          <fieldset>
            <legend>Map pin</legend>
            <label>
              <input type="radio" checked={pinMode === "offset"} onChange={() => setPinMode("offset")} /> Offset about{" "}
              {offsetFeet} ft from the property
            </label>
            <label>
              <input type="radio" checked={pinMode === "town_center"} onChange={() => setPinMode("town_center")} /> Snap
              to {job.town} town center
            </label>
            {!job.hasCoordinates ? <p className="help">Housecall Pro did not send coordinates for this job. Town center is the only public pin.</p> : null}
          </fieldset>
          <label>
            <input type="checkbox" checked={includeReview} onChange={(event) => setIncludeReview(event.target.checked)} />{" "}
            Attach a review
          </label>
          {includeReview ? (
            <div>
              <label>
                Display name
                <input
                  value={review.reviewerName}
                  placeholder="Megan T."
                  onChange={(event) => setReview({ ...review, reviewerName: event.target.value })}
                />
              </label>
              <div className="split">
                <label>
                  Rating
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={review.rating}
                    onChange={(event) => setReview({ ...review, rating: Number(event.target.value) })}
                  />
                </label>
                <label>
                  Source
                  <select
                    value={review.source}
                    onChange={(event) => setReview({ ...review, source: event.target.value })}
                  >
                    <option value="google">Google</option>
                    <option value="facebook">Facebook</option>
                    <option value="other">Other</option>
                  </select>
                </label>
              </div>
              <label>
                Review
                <textarea value={review.text} onChange={(event) => setReview({ ...review, text: event.target.value })} />
              </label>
              <label>
                Owner response
                <textarea
                  value={review.ownerResponse}
                  onChange={(event) => setReview({ ...review, ownerResponse: event.target.value })}
                />
              </label>
            </div>
          ) : null}
          {error ? <p className="error">{error}</p> : null}
          <div className="actions">
            <button type="button" className="ghost" disabled={busy} onClick={() => save(job.status)}>
              Save
            </button>
            <button type="button" className="primary" disabled={busy} onClick={() => save("published")}>
              Approve & publish
            </button>
            <button type="button" className="danger" disabled={busy} onClick={() => save("hidden")}>
              Hide
            </button>
          </div>
          {job.status === "published" ? (
            <p>
              <a href={job.href}>View public page</a>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
