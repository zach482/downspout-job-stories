import { PhotoPairing } from "@/components/admin/photo-pairing";
import { VisionActions } from "@/components/admin/vision-actions";
import { canonicalBase } from "@/lib/http";
import { listAdminJobs, statusCounts, type JobStatus } from "@/lib/jobs";
import { latestVisionRun } from "@/lib/pairing";
import { ensureReady } from "@/lib/ready";

export const dynamic = "force-dynamic";

const TABS: { id: JobStatus; label: string }[] = [
  { id: "draft", label: "Needs review" },
  { id: "published", label: "Published" },
  { id: "hidden", label: "Hidden" },
];

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  await ensureReady();
  const params = await searchParams;
  const status: JobStatus = params.status === "published" || params.status === "hidden" ? params.status : "draft";
  const page = Math.max(1, Number(params.page || 1));
  const counts = statusCounts();
  const all = listAdminJobs(status, canonicalBase());
  const pageSize = 40;
  const jobs = all.slice((page - 1) * pageSize, page * pageSize);
  const pages = Math.max(1, Math.ceil(all.length / pageSize));

  return (
    <>
      <div className="admin-top">
        <div>
          <p className="kicker">Moderation</p>
          <h1 className="display" style={{ margin: 0, fontSize: "2.4rem" }}>
            Job stories
          </h1>
        </div>
        <a className="cta" href="/admin/settings">
          Sync & settings
        </a>
      </div>
      {status === "draft" ? <VisionActions initial={latestVisionRun()} /> : null}
      <div className="tabs">
        {TABS.map((tab) => (
          <a key={tab.id} className={tab.id === status ? "active" : ""} href={`/admin?status=${tab.id}`}>
            {tab.label} ({counts[tab.id]})
          </a>
        ))}
      </div>
      <div className="queue">
        {jobs.map((job) => (
          <article className="queue-item" key={job.id}>
            {job.photos[0] ? <img src={job.photos.find((photo) => photo.isCover)?.url || job.photos[0].url} alt="" /> : <div />}
            <div>
              <div className={`status ${job.status}`}>{job.status}</div>
              <h3>{job.title}</h3>
              <div className="meta">
                {job.locationLabel}
                {job.completedLabel ? ` · ${job.completedLabel}` : ""}
              </div>
              <div className="label-row" style={{ marginTop: 6 }}>
                {job.source === "seed" ? <span className="chip">Example</span> : null}
                {job.serviceLabels.slice(0, 3).map((label) => (
                  <span className="chip" key={label}>
                    {label}
                  </span>
                ))}
              </div>
              {job.photos.length ? (
                <div style={{ marginTop: 10 }}>
                  <PhotoPairing
                    compact
                    jobId={job.id}
                    photos={job.photos}
                    confidence={job.pairConfidence}
                    reason={job.pairReason}
                    beforeAfterUrl={job.beforeAfterUrl}
                    socialUrl={job.socialUrl}
                  />
                </div>
              ) : null}
            </div>
            <a className="button ghost" href={`/admin/jobs/${job.id}`}>
              Edit
            </a>
          </article>
        ))}
        {jobs.length === 0 ? <p>Nothing in this list.</p> : null}
      </div>
      {pages > 1 ? (
        <p>
          Page {page} of {pages}{" "}
          {page > 1 ? <a href={`/admin?status=${status}&page=${page - 1}`}>Previous</a> : null}{" "}
          {page < pages ? <a href={`/admin?status=${status}&page=${page + 1}`}>Next</a> : null}
        </p>
      ) : null}
    </>
  );
}
