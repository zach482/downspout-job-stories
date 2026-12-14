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

export type JobTypeFilter = {
  slug: string;
  label: string;
  icon: string;
  matches: string[];
};

/** Filter chips for the real Downspout Housecall Pro job types. */
export const JOB_TYPE_FILTERS: JobTypeFilter[] = [
  { slug: "washing", label: "Washing", icon: "wash", matches: ["pressure-washing", "roof-wash", "house-wash", "siding-wash"] },
  { slug: "gutter-clean", label: "Gutter Clean", icon: "gutter", matches: ["gutter-cleaning"] },
  { slug: "gutter-install", label: "Gutter Install", icon: "gutter", matches: ["gutter-installation"] },
  { slug: "gutter-guard", label: "Gutter Guards", icon: "guard", matches: ["gutter-guard-installation"] },
  { slug: "christmas-light-install", label: "Light Install", icon: "lights", matches: ["christmas-light-installation"] },
  { slug: "christmas-light-takedown", label: "Light Takedown", icon: "takedown", matches: ["christmas-light-takedown"] },
  { slug: "window-cleaning", label: "Windows", icon: "window", matches: ["window-cleaning"] },
  { slug: "paver-clean", label: "Paver Clean", icon: "paver", matches: ["paver-cleaning", "patio-cleaning"] },
  { slug: "paver-seal", label: "Paver Seal", icon: "seal", matches: ["paver-sealing"] },
];

/**
 * Stable kebab-case slugs for /projects/<service> and data-service.
 * `matches` are the label slugs already stored on jobs. Filter chips in
 * JOB_TYPE_FILTERS (washing, gutter-guard, paver-seal, and the rest) still match too.
 */
export const PROJECT_SERVICES: { slug: string; label: string; matches: string[] }[] = [
  { slug: "roof-wash", label: "Roof Wash", matches: ["roof-wash"] },
  { slug: "house-wash", label: "House Wash", matches: ["house-wash"] },
  { slug: "siding-wash", label: "Siding Wash", matches: ["siding-wash"] },
  { slug: "pressure-washing", label: "Pressure Washing", matches: ["pressure-washing"] },
  { slug: "gutter-cleaning", label: "Gutter Cleaning", matches: ["gutter-cleaning"] },
  { slug: "gutter-installation", label: "Gutter Installation", matches: ["gutter-installation"] },
  { slug: "gutter-guards", label: "Gutter Guards", matches: ["gutter-guard-installation"] },
  { slug: "window-cleaning", label: "Window Cleaning", matches: ["window-cleaning"] },
  { slug: "paver-cleaning", label: "Paver Cleaning", matches: ["paver-cleaning"] },
  { slug: "paver-sealing", label: "Paver Sealing", matches: ["paver-sealing"] },
  { slug: "patio-cleaning", label: "Patio Cleaning", matches: ["patio-cleaning"] },
  { slug: "christmas-light-installation", label: "Christmas Light Installation", matches: ["christmas-light-installation"] },
  { slug: "christmas-light-takedown", label: "Christmas Light Takedown", matches: ["christmas-light-takedown"] },
  { slug: "christmas-lights", label: "Christmas Lights", matches: ["christmas-lights"] },
  { slug: "commercial", label: "Commercial", matches: ["commercial"] },
];

export function serviceSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function serviceMatches(labels: string[], service: string | undefined): boolean {
  if (!service) return true;
  const want = serviceSlug(service);
  const slugs = labels.map((label) => serviceSlug(label));
  if (slugs.includes(want)) return true;
  const project = PROJECT_SERVICES.find((item) => item.slug === want);
  if (project && project.matches.some((slug) => slugs.includes(slug))) return true;
  const group = JOB_TYPE_FILTERS.find((item) => item.slug === want);
  return Boolean(group && group.matches.some((slug) => slugs.includes(slug)));
}

export function completedStatus(workStatus: string | null | undefined): boolean {
  const status = (workStatus || "").toLowerCase().replace(/[_-]+/g, " ").trim();
  return status === "completed" || status === "complete" || status.startsWith("complete ");
}
