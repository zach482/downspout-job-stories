import type { PublicCard } from "@/lib/jobs";

export function JobCard({ job }: { job: PublicCard }) {
  return (
    <a className="job-card" href={`/jobs/${job.townSlug}/${job.slug}`}>
      <div className="media">
        {job.coverUrl ? <img src={job.coverUrl} alt={job.coverAlt} /> : null}
        {job.serviceLabels[0] ? <span className="chip">{job.serviceLabels[0]}</span> : null}
      </div>
      <div className="body">
        <h3>{job.title}</h3>
        <div className="meta">{job.locationLabel}</div>
        <div className="meta">
          {job.rating ? <span className="stars">{"★".repeat(Math.round(job.rating))}</span> : null}{" "}
          {job.completedLabel}
        </div>
      </div>
    </a>
  );
}
