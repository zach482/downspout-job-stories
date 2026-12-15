export type AddressSuggestion = { placeId: string; label: string };

/**
 * Server-side Places lookup for the map search box.
 * The typed address is not written to the database, logged, or sent to Housecall Pro.
 */
export async function suggestAddresses(query: string, fetcher: typeof fetch = fetch): Promise<AddressSuggestion[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  const input = query.trim().slice(0, 120);
  if (!key || input.length < 3) return [];
  const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(input)}&types=address&components=${encodeURIComponent("country:us")}&key=${encodeURIComponent(key)}`;
  const response = await fetcher(url).catch(() => null);
  if (!response?.ok) return [];
  const data = (await response.json()) as { predictions?: { place_id?: string; description?: string }[] };
  return (data.predictions || [])
    .map((item) => ({ placeId: item.place_id || "", label: item.description || "" }))
    .filter((item) => item.placeId && item.label)
    .slice(0, 5);
}

export async function locateVisitor(
  input: { query?: string; placeId?: string },
  fetcher: typeof fetch = fetch,
): Promise<{ lat: number; lng: number } | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) return null;
  const placeId = (input.placeId || "").trim();
  const query = (input.query || "").trim().slice(0, 120);
  const url = placeId
    ? `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=geometry&key=${encodeURIComponent(key)}`
    : query
      ? `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&components=${encodeURIComponent("country:US")}&key=${encodeURIComponent(key)}`
      : "";
  if (!url) return null;
  const response = await fetcher(url).catch(() => null);
  if (!response?.ok) return null;
  const data = (await response.json()) as {
    result?: { geometry?: { location?: { lat?: number; lng?: number } } };
    results?: { geometry?: { location?: { lat?: number; lng?: number } } }[];
  };
  const location = data.result?.geometry?.location || data.results?.[0]?.geometry?.location;
  const lat = Number(location?.lat);
  const lng = Number(location?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}
