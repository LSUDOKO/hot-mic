import { NextResponse, type NextRequest } from "next/server";
import { allow } from "@/lib/rate-limit";

/** Origins allowed to call the API: the Meet extension's content script. */
const ORIGINS = new Set(["https://meet.google.com"]);

/** CORS for the Meet extension, and the rate limit on /api/burn. */
export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  const cors: Record<string, string> = ORIGINS.has(origin)
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : {};

  if (request.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: cors });

  if (request.method === "POST" && request.nextUrl.pathname === "/api/burn") {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const verdict = allow(ip);
    if (!verdict.ok) return NextResponse.json({ error: verdict.error, type: "rate_limited" }, { status: 429, headers: cors });
  }

  const res = NextResponse.next();
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
}

export const config = { matcher: "/api/:path*" };
