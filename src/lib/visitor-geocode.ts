const PLACES = "https://places.googleapis.com/v1";

export type AddressSuggestion = { placeId: string; label: string };
export type LatLng = { lat: number; lng: number };

function apiKey(): string {
  return process.env.GOOGLE_PLACES_API_KEY?.trim() || "";
}

function placesHeaders(key: string, fieldMask?: string): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Goog-Api-Key": key,
  };
  if (fieldMask) headers["X-Goog-FieldMask"] = fieldMask;
  return headers;
}

/** Log Google's status and message. Never the key or the address that was searched. */
export async function logPlacesError(response: Response): Promise<void> {
  let status = String(response.status);
  let message = "";
  try {
    const data = (await response.json()) as { error?: { status?: string; message?: string } };
    if (data.error?.status) status = data.error.status;
    if (typeof data.error?.message === "string") message = data.error.message;
  } catch {
    message = "";
  }
  console.error(`Google Places ${status}${message ? `: ${message}` : ""}`.slice(0, 400));
}

function pointFromLocation(location: { latitude?: unknown; longitude?: unknown } | undefined): LatLng | null {
  const lat = Number(location?.latitude);
  const lng = Number(location?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01) return null;
  return { lat, lng };
}

/**
 * Server-side Places API (New) lookup. The typed address is not stored, logged, or sent to Housecall Pro.
 */
export async function suggestAddresses(query: string, fetcher: typeof fetch = fetch): Promise<AddressSuggestion[]> {
  const key = apiKey();
  const input = query.trim().slice(0, 120);
  if (!key || input.length < 3) return [];
  let response: Response;
  try {
    response = await fetcher(`${PLACES}/places:autocomplete`, {
      method: "POST",
      headers: placesHeaders(key),
      body: JSON.stringify({
        input,
        includedRegionCodes: ["us"],
        includedPrimaryTypes: ["street_address", "premise", "subpremise"],
      }),
    });
  } catch {
    console.error("Google Places request failed");
    return [];
  }
  if (!response.ok) {
    await logPlacesError(response);
    return [];
  }
  const data = (await response.json()) as {
    suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string } } }[];
  };
  return (data.suggestions || [])
    .map((item) => ({
      placeId: item.placePrediction?.placeId || "",
      label: item.placePrediction?.text?.text || "",
    }))
    .filter((item) => item.placeId && item.label)
    .slice(0, 5);
}

export async function locateVisitor(
  input: { query?: string; placeId?: string },
  fetcher: typeof fetch = fetch,
): Promise<LatLng | null> {
  const key = apiKey();
  if (!key) return null;
  const placeId = (input.placeId || "").trim();
  const query = (input.query || "").trim().slice(0, 120);
  if (placeId) return placeLocation(placeId, key, fetcher);
  if (!query) return null;
  return searchTextLocation(query, key, fetcher);
}

async function placeLocation(placeId: string, key: string, fetcher: typeof fetch): Promise<LatLng | null> {
  let response: Response;
  try {
    response = await fetcher(`${PLACES}/places/${encodeURIComponent(placeId)}`, {
      method: "GET",
      headers: placesHeaders(key, "location"),
    });
  } catch {
    console.error("Google Places request failed");
    return null;
  }
  if (!response.ok) {
    await logPlacesError(response);
    return null;
  }
  const data = (await response.json()) as { location?: { latitude?: unknown; longitude?: unknown } };
  return pointFromLocation(data.location);
}

type AddressComponent = { shortText?: string; longText?: string; types?: string[] };

export type HouseHit = LatLng & { state: string | null };

/** House and free-text lookup. Field mask is location only. */
export async function searchTextLocation(query: string, key = apiKey(), fetcher: typeof fetch = fetch): Promise<LatLng | null> {
  const hit = await searchText(query, "places.location", key, fetcher);
  return hit ? { lat: hit.lat, lng: hit.lng } : null;
}

/** House lookup that also reads the state, so a hit in another state can be rejected. */
export async function searchTextHouse(query: string, key = apiKey(), fetcher: typeof fetch = fetch): Promise<HouseHit | null> {
  return searchText(query, "places.location,places.addressComponents", key, fetcher);
}

async function searchText(query: string, fieldMask: string, key: string, fetcher: typeof fetch): Promise<HouseHit | null> {
  const textQuery = query.trim().slice(0, 200);
  if (!key || !textQuery) return null;
  let response: Response;
  try {
    response = await fetcher(`${PLACES}/places:searchText`, {
      method: "POST",
      headers: placesHeaders(key, fieldMask),
      body: JSON.stringify({ textQuery, regionCode: "US" }),
    });
  } catch {
    console.error("Google Places request failed");
    return null;
  }
  if (!response.ok) {
    await logPlacesError(response);
    return null;
  }
  const data = (await response.json()) as {
    places?: { location?: { latitude?: unknown; longitude?: unknown }; addressComponents?: AddressComponent[] }[];
  };
  const place = data.places?.[0];
  const point = pointFromLocation(place?.location);
  if (!point) return null;
  return { ...point, state: stateFromComponents(place?.addressComponents) };
}

function stateFromComponents(components: AddressComponent[] | undefined): string | null {
  if (!Array.isArray(components)) return null;
  for (const component of components) {
    if (!(component.types || []).includes("administrative_area_level_1")) continue;
    const code = (component.shortText || component.longText || "").trim();
    if (code) return code;
  }
  return null;
}
