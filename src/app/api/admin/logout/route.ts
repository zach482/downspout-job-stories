import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { publicBase } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const response = NextResponse.redirect(`${publicBase(req)}/admin/login`, 303);
  response.headers.append("set-cookie", clearSessionCookie());
  return response;
}
