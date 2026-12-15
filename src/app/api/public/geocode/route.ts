import { corsPreflight, json } from "@/lib/http";
import { locateVisitor, suggestAddresses } from "@/lib/visitor-geocode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const placeId = url.searchParams.get("placeId") || "";
  const query = url.searchParams.get("q") || "";
  if (!process.env.GOOGLE_PLACES_API_KEY?.trim()) return json({ error: "Address search is not configured." }, 503, true);
  if (url.searchParams.get("suggest") === "1") {
    const suggestions = await suggestAddresses(query);
    return json({ suggestions }, 200, true);
  }
  const point = await locateVisitor({ query, placeId });
  if (!point) return json({ error: "That address could not be found." }, 404, true);
  return json(point, 200, true);
}
