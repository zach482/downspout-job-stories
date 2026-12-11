export type TownCenter = {
  name: string;
  state: string;
  lat: number;
  lng: number;
  zips: string[];
};

/** Centroids for Rhode Island municipalities, plus nearby Connecticut towns. */
export const TOWN_CENTERS: TownCenter[] = [
  { name: "Barrington", state: "RI", lat: 41.7406, lng: -71.3087, zips: ["02806"] },
  { name: "Bristol", state: "RI", lat: 41.6771, lng: -71.2662, zips: ["02809"] },
  { name: "Burrillville", state: "RI", lat: 41.968, lng: -71.699, zips: ["02830", "02839", "02859"] },
  { name: "Central Falls", state: "RI", lat: 41.8901, lng: -71.3923, zips: ["02863"] },
  { name: "Charlestown", state: "RI", lat: 41.383, lng: -71.642, zips: ["02813"] },
  { name: "Coventry", state: "RI", lat: 41.7001, lng: -71.596, zips: ["02816"] },
  { name: "Cranston", state: "RI", lat: 41.7798, lng: -71.4373, zips: ["02905", "02907", "02910", "02920", "02921"] },
  { name: "Cumberland", state: "RI", lat: 41.9668, lng: -71.4328, zips: ["02864"] },
  { name: "East Greenwich", state: "RI", lat: 41.6604, lng: -71.4559, zips: ["02818"] },
  { name: "East Providence", state: "RI", lat: 41.8137, lng: -71.3701, zips: ["02914", "02915", "02916"] },
  { name: "Exeter", state: "RI", lat: 41.577, lng: -71.537, zips: ["02822"] },
  { name: "Foster", state: "RI", lat: 41.8537, lng: -71.758, zips: ["02825"] },
  { name: "Glocester", state: "RI", lat: 41.893, lng: -71.666, zips: ["02814", "02857"] },
  { name: "Hopkinton", state: "RI", lat: 41.461, lng: -71.778, zips: ["02804", "02808", "02832", "02833"] },
  { name: "Jamestown", state: "RI", lat: 41.497, lng: -71.367, zips: ["02835"] },
  { name: "Johnston", state: "RI", lat: 41.8208, lng: -71.507, zips: ["02919"] },
  { name: "Lincoln", state: "RI", lat: 41.921, lng: -71.435, zips: ["02865"] },
  { name: "Little Compton", state: "RI", lat: 41.51, lng: -71.171, zips: ["02837"] },
  { name: "Middletown", state: "RI", lat: 41.5457, lng: -71.2917, zips: ["02842"] },
  { name: "Narragansett", state: "RI", lat: 41.4501, lng: -71.4495, zips: ["02882"] },
  { name: "New Shoreham", state: "RI", lat: 41.172, lng: -71.558, zips: ["02807"] },
  { name: "Newport", state: "RI", lat: 41.4901, lng: -71.3128, zips: ["02840"] },
  { name: "North Kingstown", state: "RI", lat: 41.5501, lng: -71.4662, zips: ["02852"] },
  { name: "North Providence", state: "RI", lat: 41.865, lng: -71.46, zips: ["02904", "02908", "02911"] },
  { name: "North Smithfield", state: "RI", lat: 41.972, lng: -71.551, zips: ["02896"] },
  { name: "Pawtucket", state: "RI", lat: 41.8787, lng: -71.3826, zips: ["02860", "02861", "02862"] },
  { name: "Portsmouth", state: "RI", lat: 41.6023, lng: -71.2503, zips: ["02871"] },
  { name: "Providence", state: "RI", lat: 41.824, lng: -71.4128, zips: ["02903", "02904", "02905", "02906", "02907", "02908", "02909"] },
  { name: "Richmond", state: "RI", lat: 41.5, lng: -71.667, zips: ["02812", "02832", "02836", "02875", "02892", "02894", "02898"] },
  { name: "Scituate", state: "RI", lat: 41.78, lng: -71.62, zips: ["02815", "02823", "02825", "02831", "02857"] },
  { name: "Smithfield", state: "RI", lat: 41.922, lng: -71.549, zips: ["02828", "02917"] },
  { name: "South Kingstown", state: "RI", lat: 41.4478, lng: -71.5254, zips: ["02879", "02881", "02883", "02892"] },
  { name: "Tiverton", state: "RI", lat: 41.6259, lng: -71.2134, zips: ["02878"] },
  { name: "Warren", state: "RI", lat: 41.7304, lng: -71.2823, zips: ["02885"] },
  { name: "Warwick", state: "RI", lat: 41.7001, lng: -71.4162, zips: ["02886", "02888", "02889"] },
  { name: "West Greenwich", state: "RI", lat: 41.629, lng: -71.66, zips: ["02817"] },
  { name: "West Warwick", state: "RI", lat: 41.698, lng: -71.522, zips: ["02893"] },
  { name: "Westerly", state: "RI", lat: 41.3776, lng: -71.8273, zips: ["02891"] },
  { name: "Woonsocket", state: "RI", lat: 42.0029, lng: -71.5148, zips: ["02895"] },
  { name: "Stonington", state: "CT", lat: 41.362, lng: -71.906, zips: ["06378", "06379", "06355"] },
  { name: "North Stonington", state: "CT", lat: 41.44, lng: -71.88, zips: ["06359"] },
  { name: "Groton", state: "CT", lat: 41.35, lng: -72.078, zips: ["06340"] },
  { name: "New London", state: "CT", lat: 41.3557, lng: -72.0995, zips: ["06320"] },
];

export function normalizePlace(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/\s+/g, " ");
}

export function townCenter(town: string, state?: string | null): { lat: number; lng: number } | null {
  const key = normalizePlace(town);
  const wanted = state?.trim().toUpperCase();
  const hit =
    TOWN_CENTERS.find((townRow) => normalizePlace(townRow.name) === key && (!wanted || townRow.state === wanted)) ||
    TOWN_CENTERS.find((townRow) => normalizePlace(townRow.name) === key);
  if (!hit) return null;
  return { lat: hit.lat, lng: hit.lng };
}

export function townByZip(zip: string): TownCenter | null {
  const five = zip.slice(0, 5);
  return TOWN_CENTERS.find((town) => town.zips.includes(five)) || null;
}
