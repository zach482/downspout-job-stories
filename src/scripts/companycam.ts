import { pullCompanyCamPhotos } from "../lib/companycam";

async function main(): Promise<void> {
  if (!process.env.COMPANYCAM_API_TOKEN) {
    console.error("COMPANYCAM_API_TOKEN is not set.");
    process.exit(1);
  }
  const result = await pullCompanyCamPhotos();
  console.log(
    `CompanyCam: ${result.projectsSeen} projects seen, ${result.matchedProjects} matched, ${result.photosSaved} photos saved.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
