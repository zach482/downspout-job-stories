import { runVisionBackfill } from "../lib/pairing";

async function main(): Promise<void> {
  const once = process.argv.includes("--once");
  let remaining = 1;
  let totalCost = 0;
  let batches = 0;
  while (remaining > 0) {
    const run = await runVisionBackfill();
    totalCost += run.estimatedCostUsd;
    remaining = run.remaining;
    batches += 1;
    console.log(
      `Batch ${batches}: paired ${run.jobsPaired} of ${run.jobsSeen}, photos ${run.photosSeen}, estimate $${run.estimatedCostUsd.toFixed(4)}, remaining ${remaining}, model ${run.model}.`,
    );
    if (once || run.jobsSeen === 0) break;
  }
  console.log(`Vision backfill finished. Estimated cost $${totalCost.toFixed(4)}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
