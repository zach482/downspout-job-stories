import { runBackfill } from "../lib/sync";

async function main(): Promise<void> {
  if (!process.env.HOUSECALL_PRO_API_KEY) {
    console.error("HOUSECALL_PRO_API_KEY is not set. Add it to the environment before running a sync.");
    process.exit(1);
  }
  const run = await runBackfill("cli");
  console.log(
    `Sync ${run.status}: ${run.jobsSeen} jobs seen, ${run.jobsUpserted} upserted, ${run.photosSaved} photos saved.`,
  );
  if (run.error) console.error(run.error);
  process.exit(run.status === "success" ? 0 : 1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
