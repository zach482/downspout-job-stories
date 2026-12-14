export function configuredPublicBase(): string {
  const value = process.env.PUBLIC_BASE_URL?.trim() || process.env.APP_URL?.trim() || "";
  return value.replace(/\/$/, "");
}

export function publicBase(req?: Request): string {
  if (req) {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    if (host) {
      const forwarded = req.headers.get("x-forwarded-proto");
      const proto = forwarded || (host.includes("localhost") || host.startsWith("127.") ? "http" : "https");
      return `${proto}://${host}`;
    }
  }
  return configuredPublicBase() || "http://localhost:3000";
}

export function canonicalBase(): string {
  return configuredPublicBase() || publicBase();
}

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "Content-Type",
  "cache-control": "public, max-age=30",
};

export function json(data: unknown, status = 200, cors = false): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
  };
  if (cors) Object.assign(headers, CORS);
  return new Response(JSON.stringify(data), { status, headers });
}

export function corsPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

/** Origins that may call the projects hub JSON from the marketing site. */
export const PROJECT_HUB_ORIGINS = [
  "https://www.downspoutservices.com",
  "https://downspoutservices.com",
  "https://downspout-website-preview.onrender.com",
];

export function projectHubHeaders(req?: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "cache-control": "public, max-age=60",
    vary: "Origin",
  };
  const origin = req?.headers.get("origin") || "";
  if (PROJECT_HUB_ORIGINS.includes(origin)) headers["access-control-allow-origin"] = origin;
  return headers;
}

export function projectHubJson(data: unknown, req?: Request, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...projectHubHeaders(req),
    },
  });
}

export function projectHubPreflight(req?: Request): Response {
  return new Response(null, { status: 204, headers: projectHubHeaders(req) });
}

export function unauthorized(): Response {
  return json({ error: "Sign in required." }, 401);
}
