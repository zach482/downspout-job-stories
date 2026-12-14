import { NextResponse } from "next/server";
import { readCookie } from "@/lib/auth";
import { publicBase } from "@/lib/http";
import { storeGoogleRefreshToken } from "@/lib/google-reviews";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = readCookie(req.headers.get("cookie"), "ds_gbp_state");
  const base = publicBase(req);
  if (!code || !state || !expected || state !== expected) {
    return NextResponse.redirect(`${base}/admin/settings?google=denied`, 303);
  }
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID || "",
    client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET || "",
    redirect_uri: `${base}/api/admin/google/callback`,
    grant_type: "authorization_code",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) return NextResponse.redirect(`${base}/admin/settings?google=token`, 303);
  const data = (await response.json()) as { refresh_token?: string };
  if (data.refresh_token) storeGoogleRefreshToken(data.refresh_token);
  const done = NextResponse.redirect(`${base}/admin/settings?google=connected`, 303);
  done.headers.append("set-cookie", "ds_gbp_state=; HttpOnly; Path=/; Max-Age=0");
  return done;
}
