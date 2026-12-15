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
  { name: "Ledyard", state: "CT", lat: 41.4398, lng: -72.014, zips: ["06339"] },
  { name: "Mystic", state: "CT", lat: 41.3543, lng: -71.9662, zips: [] },
  { name: "Pawcatuck", state: "CT", lat: 41.3773, lng: -71.8337, zips: [] },
  { name: "Norwich", state: "CT", lat: 41.5243, lng: -72.0759, zips: ["06360"] },
  { name: "Waterford", state: "CT", lat: 41.3557, lng: -72.1648, zips: ["06385"] },
  { name: "Montville", state: "CT", lat: 41.4634, lng: -72.1565, zips: ["06353", "06370", "06382"] },
  { name: "Preston", state: "CT", lat: 41.5234, lng: -71.9726, zips: ["06365"] },
  { name: "Griswold", state: "CT", lat: 41.6034, lng: -71.9087, zips: ["06351"] },
  { name: "Voluntown", state: "CT", lat: 41.5726, lng: -71.8634, zips: ["06384"] },
  { name: "Sterling", state: "CT", lat: 41.7001, lng: -71.7487, zips: ["06377"] },
  { name: "Killingly", state: "CT", lat: 41.8312, lng: -71.8495, zips: ["06239"] },
  { name: "Putnam", state: "CT", lat: 41.9154, lng: -71.9087, zips: ["06260"] },
  { name: "Thompson", state: "CT", lat: 41.9587, lng: -71.8626, zips: ["06277"] },
  { name: "Brooklyn", state: "CT", lat: 41.7884, lng: -71.9501, zips: ["06234"] },
  { name: "Plainfield", state: "CT", lat: 41.6765, lng: -71.9151, zips: ["06374"] },
  { name: "East Lyme", state: "CT", lat: 41.3709, lng: -72.2295, zips: ["06333"] },
  { name: "Old Lyme", state: "CT", lat: 41.3154, lng: -72.3245, zips: ["06371"] },
  { name: "Attleboro", state: "MA", lat: 41.9445, lng: -71.2856, zips: ["02703"] },
  { name: "North Attleborough", state: "MA", lat: 41.974, lng: -71.333, zips: ["02760"] },
  { name: "Seekonk", state: "MA", lat: 41.8084, lng: -71.337, zips: ["02771"] },
  { name: "Rehoboth", state: "MA", lat: 41.8404, lng: -71.2498, zips: ["02769"] },
  { name: "Swansea", state: "MA", lat: 41.7482, lng: -71.19, zips: ["02777"] },
  { name: "Somerset", state: "MA", lat: 41.7695, lng: -71.1287, zips: ["02725", "02726"] },
  { name: "Fall River", state: "MA", lat: 41.7015, lng: -71.155, zips: ["02720", "02721", "02723", "02724"] },
  { name: "Westport", state: "MA", lat: 41.622, lng: -71.087, zips: ["02790"] },
  { name: "Dartmouth", state: "MA", lat: 41.6143, lng: -70.97, zips: ["02747", "02748"] },
  { name: "New Bedford", state: "MA", lat: 41.6362, lng: -70.9342, zips: ["02740", "02744", "02745", "02746"] },
  { name: "Fairhaven", state: "MA", lat: 41.6376, lng: -70.9036, zips: ["02719"] },
  { name: "Acushnet", state: "MA", lat: 41.6807, lng: -70.9106, zips: ["02743"] },
  { name: "Freetown", state: "MA", lat: 41.767, lng: -71.032, zips: ["02717"] },
  { name: "Berkley", state: "MA", lat: 41.8459, lng: -71.0831, zips: ["02779"] },
  { name: "Dighton", state: "MA", lat: 41.814, lng: -71.1203, zips: ["02715"] },
  { name: "Taunton", state: "MA", lat: 41.9001, lng: -71.0898, zips: ["02780"] },
  { name: "Raynham", state: "MA", lat: 41.9487, lng: -71.0734, zips: ["02767"] },
  { name: "Norton", state: "MA", lat: 41.9668, lng: -71.1867, zips: ["02766"] },
  { name: "Mansfield", state: "MA", lat: 42.0334, lng: -71.2189, zips: ["02048"] },
  { name: "Plainville", state: "MA", lat: 42.0051, lng: -71.3328, zips: ["02762"] },
  { name: "Wrentham", state: "MA", lat: 42.0668, lng: -71.3284, zips: ["02093"] },
  { name: "Foxborough", state: "MA", lat: 42.0654, lng: -71.2478, zips: ["02035"] },
  { name: "Bellingham", state: "MA", lat: 42.0868, lng: -71.4745, zips: ["02019"] },
  { name: "Franklin", state: "MA", lat: 42.0834, lng: -71.3967, zips: ["02038"] },
  { name: "Milford", state: "MA", lat: 42.1398, lng: -71.5162, zips: ["01757"] },
  { name: "Mendon", state: "MA", lat: 42.1057, lng: -71.5523, zips: ["01756"] },
  { name: "Blackstone", state: "MA", lat: 42.0176, lng: -71.5331, zips: ["01504"] },
  { name: "Uxbridge", state: "MA", lat: 42.0773, lng: -71.6295, zips: ["01569"] },
  { name: "Norfolk", state: "MA", lat: 42.1195, lng: -71.3251, zips: ["02056"] },
  { name: "Wakefield", state: "RI", lat: 41.4375, lng: -71.5003, zips: [] },
  { name: "Saunderstown", state: "RI", lat: 41.5104, lng: -71.4248, zips: ["02874"] },
  { name: "Greenville", state: "RI", lat: 41.8715, lng: -71.5528, zips: [] },
  { name: "Boston", state: "MA", lat: 42.3601, lng: -71.0589, zips: ["02108", "02109", "02110", "02111", "02113", "02114", "02115", "02116", "02118", "02119", "02120", "02121", "02122", "02124", "02125", "02127", "02128", "02129", "02130", "02131", "02132", "02134", "02135", "02136", "02210", "02215"] },
  { name: "Sutton", state: "MA", lat: 42.1501, lng: -71.7634, zips: ["01590"] },
  { name: "Worcester", state: "MA", lat: 42.2626, lng: -71.8023, zips: ["01602", "01603", "01604", "01605", "01606", "01607", "01608", "01609", "01610"] },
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
