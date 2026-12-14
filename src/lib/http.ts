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

export function unauthorized(): Response {
  return json({ error: "Sign in required." }, 401);
}
