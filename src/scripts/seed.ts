import { clearAndSeed, seedDemo } from "../lib/seed";

async function main(): Promise<void> {
  const clear = process.argv.includes("--clear");
  const count = clear ? await clearAndSeed() : await seedDemo();
  if (count === 0) {
    console.log("Demo stories are already loaded. Run `npm run seed -- --clear` to replace them.");
    return;
  }
  console.log(`Loaded ${count} Rhode Island sample stories.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
