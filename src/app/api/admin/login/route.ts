import { NextResponse } from "next/server";
import { createSessionToken, passwordsMatch, sessionCookie } from "@/lib/auth";
import { publicBase } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const attempts = new Map<string, { count: number; reset: number }>();

export async function POST(req: Request) {
  const base = publicBase(req);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const bucket = attempts.get(ip);
  if (bucket && bucket.reset > now && bucket.count >= 12) {
    return NextResponse.redirect(`${base}/admin/login?error=rate`, 303);
  }
  const form = await req.formData();
  const password = String(form.get("password") || "");
  if (!passwordsMatch(password)) {
    const current = attempts.get(ip);
    if (!current || current.reset < now) attempts.set(ip, { count: 1, reset: now + 10 * 60 * 1000 });
    else current.count += 1;
    return NextResponse.redirect(`${base}/admin/login?error=1`, 303);
  }
  attempts.delete(ip);
  const response = NextResponse.redirect(`${base}/admin`, 303);
  response.headers.append("set-cookie", sessionCookie(createSessionToken()));
  return response;
}
