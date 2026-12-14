import crypto from "crypto";
import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { appSecret } from "@/lib/constants";
import { publicBase } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isAdminRequest(req)) return NextResponse.redirect(`${publicBase(req)}/admin/login`, 303);
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  if (!clientId || !process.env.GOOGLE_OAUTH_CLIENT_SECRET) {
    return NextResponse.redirect(`${publicBase(req)}/admin/settings?google=missing`, 303);
  }
  const state = crypto.createHmac("sha256", appSecret("SESSION_SECRET")).update(`gbp.${Date.now()}`).digest("hex");
  const redirectUri = `${publicBase(req)}/api/admin/google/callback`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("scope", "https://www.googleapis.com/auth/business.manage");
  url.searchParams.set("state", state);
  url.searchParams.set("login_hint", "zach@downspoutservices.com");
  const response = NextResponse.redirect(url, 303);
  response.headers.append("set-cookie", `ds_gbp_state=${state}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`);
  return response;
}
