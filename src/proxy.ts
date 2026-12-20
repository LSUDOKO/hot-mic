import { NextResponse, type NextRequest } from "next/server";
import { allow } from "@/lib/rate-limit";

/** Cross-origin browser access is limited to the Meet content script. */
const ORIGINS = new Set(["https://meet.google.com"]);
const METHODS = new Set(["POST", "OPTIONS"]);
const HEADERS = new Set(["content-type", "accept"]);

/** CORS for the Meet extension, and the unchanged rate limit on /api/burn. */
export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin");
  const allowed = origin === null || origin === new URL(request.url).origin || ORIGINS.has(origin);
  const cors: Record<string, string> = {
    Vary: request.method === "OPTIONS"
      ? "Origin, Access-Control-Request-Method, Access-Control-Request-Headers"
      : "Origin",
  };
  if (!allowed) {
    return NextResponse.json({ error: "Origin not allowed", type: "forbidden_origin" }, { status: 403, headers: cors });
  }
  if (origin !== null) {
    Object.assign(cors, {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept",
      "Access-Control-Expose-Headers": "X-Hotmic-Mode, X-Hotmic-Source, Retry-After",
      "Access-Control-Max-Age": "86400",
    });
  }

  if (request.method === "OPTIONS") {
    const method = request.headers.get("access-control-request-method");
    const headers = request.headers.get("access-control-request-headers");
    const validMethod = method === null ? origin === null : METHODS.has(method);
    const validHeaders = headers === null || headers.split(",").every((h) => HEADERS.has(h.trim().toLowerCase()));
    if (!validMethod || !validHeaders) {
      return NextResponse.json({ error: "Invalid CORS preflight", type: "invalid_preflight" }, { status: 403, headers: cors });
    }
    return new NextResponse(null, { status: 204, headers: cors });
  }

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
