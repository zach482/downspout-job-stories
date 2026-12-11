export const SERVICE_CATALOG = [
  "Roof Wash",
  "House Wash",
  "Siding Wash",
  "Pressure Washing",
  "Gutter Cleaning",
  "Gutter Installation",
  "Gutter Guard Installation",
  "Window Cleaning",
  "Paver Cleaning",
  "Paver Sealing",
  "Patio Cleaning",
  "Christmas Light Installation",
  "Christmas Light Takedown",
  "Christmas Lights",
  "Commercial",
  "Residential",
] as const;

const JOB_TYPES: Record<string, string> = {
  washing: "Pressure Washing",
  "gutter clean": "Gutter Cleaning",
  "gutter install": "Gutter Installation",
  "gutter guard install": "Gutter Guard Installation",
  "christmas light install": "Christmas Light Installation",
  "christmas light takedown": "Christmas Light Takedown",
  "window cleaning": "Window Cleaning",
  "paver clean and sand": "Paver Cleaning",
  "paver clean sand and seal": "Paver Sealing",
};

const TAGS: Record<string, string | null> = {
  "roof wash": "Roof Wash",
  "house wash": "House Wash",
  "siding wash": "Siding Wash",
  "gutter cleaning": "Gutter Cleaning",
  "christmas lights": "Christmas Lights",
  "patio cleaning": "Patio Cleaning",
  commercial: "Commercial",
  residential: "Residential",
  "5 star review": null,
};

const SPECIFIC = new Set(["Roof Wash", "House Wash", "Siding Wash", "Patio Cleaning"]);

export function mapServiceLabels(jobType: string | null | undefined, tags: string[] | null | undefined): string[] {
  const labels: string[] = [];
  const typeKey = (jobType || "").trim().toLowerCase();
  const typeLabel = JOB_TYPES[typeKey];
  if (typeLabel) labels.push(typeLabel);
  for (const tag of tags || []) {
    const mapped = TAGS[tag.trim().toLowerCase()];
    if (mapped === undefined) {
      const clean = tag.trim();
      if (clean && clean.toLowerCase() !== "5 star review") labels.push(clean);
      continue;
    }
    if (mapped) labels.push(mapped);
  }
  const seen = new Set<string>();
  const unique = labels.filter((label) => {
    const key = label.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rank = (label: string) => {
    if (SPECIFIC.has(label)) return 0;
    if (label === "Commercial" || label === "Residential") return 2;
    return 1;
  };
  return unique.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export function primaryService(labels: string[]): string {
  const specific = labels.find((label) => SPECIFIC.has(label));
  if (specific) return specific;
  const core = labels.find((label) => label !== "Commercial" && label !== "Residential" && label !== "Christmas Lights");
  return core || labels[0] || "Exterior service";
}

export function serviceSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function completedStatus(workStatus: string | null | undefined): boolean {
  const status = (workStatus || "").toLowerCase().replace(/[_-]+/g, " ").trim();
  return status === "completed" || status === "complete" || status.startsWith("complete ");
}
