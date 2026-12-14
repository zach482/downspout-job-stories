import { notFound } from "next/navigation";
import { JobEditor } from "@/components/admin/editor";
import { canonicalBase } from "@/lib/http";
import { getAdminJob } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function EditJobPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureReady();
  const { id } = await params;
  const job = getAdminJob(id, canonicalBase());
  if (!job) notFound();
  const settings = getSettings();
  return (
    <>
      <p className="crumbs">
        <a href="/admin">Queue</a>
        <span>/</span>
        <span>{job.title}</span>
      </p>
      <h1 className="display" style={{ marginTop: 0 }}>
        {job.title}
      </h1>
      <JobEditor job={job} offsetFeet={settings.privacyOffsetFeet} />
    </>
  );
}
