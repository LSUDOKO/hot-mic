// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { allow } = vi.hoisted(() => ({ allow: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ allow }));
const { proxy } = await import("@/proxy");

function request(method = "POST", headers: Record<string, string> = {}, path = "/api/burn") {
  return new NextRequest(`https://hotmic.example${path}`, { method, headers });
}

beforeEach(() => {
  allow.mockReset();
  allow.mockReturnValue({ ok: true });
});

describe("API proxy CORS", () => {
  it.each([undefined, "https://hotmic.example", "https://meet.google.com"])("allows origin %s", (origin) => {
    const res = proxy(request("POST", origin ? { origin } : {}));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("vary")).toContain("Origin");
    expect(res.headers.get("access-control-allow-origin")).toBe(origin ?? null);
    if (origin) {
      expect(res.headers.get("access-control-expose-headers")).toBe("X-Hotmic-Mode, X-Hotmic-Source, Retry-After");
      expect(res.headers.get("access-control-allow-headers")).toBe("Content-Type, Accept");
    }
    expect(allow).toHaveBeenCalledExactlyOnceWith("local");
  });

  it.each(["https://evil.example", "null", "", "https://meet.google.com.evil.example", "http://hotmic.example", "https://hotmic.example:8443"])("rejects unexpected browser origin %s before charging the limit", async (origin) => {
    const res = proxy(request("POST", { origin }));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ type: "forbidden_origin" });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("vary")).toContain("Origin");
    expect(allow).not.toHaveBeenCalled();
  });

  it("accepts a Meet NDJSON preflight without charging rate limits", () => {
    const res = proxy(request("OPTIONS", {
      origin: "https://meet.google.com",
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type, ACCEPT",
    }));
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://meet.google.com");
    expect(res.headers.get("access-control-allow-methods")).toBe("POST, OPTIONS");
    expect(res.headers.get("access-control-max-age")).toBe("86400");
    expect(res.headers.get("vary")).toBe("Origin, Access-Control-Request-Method, Access-Control-Request-Headers");
    expect(allow).not.toHaveBeenCalled();
  });

  it("keeps CLI OPTIONS working without an Origin", () => {
    expect(proxy(request("OPTIONS")).status).toBe(204);
    expect(allow).not.toHaveBeenCalled();
  });

  it.each([
    { origin: "https://evil.example", "access-control-request-method": "POST" },
    { origin: "https://meet.google.com", "access-control-request-method": "DELETE" },
    { origin: "https://meet.google.com", "access-control-request-method": "post" },
    { origin: "https://meet.google.com" },
    { origin: "https://meet.google.com", "access-control-request-method": "POST", "access-control-request-headers": "Authorization" },
    { origin: "https://meet.google.com", "access-control-request-method": "POST", "access-control-request-headers": "Content-Type, X-Api-Key" },
  ] as Record<string, string>[])("rejects invalid preflight %j", (headers) => {
    const res = proxy(request("OPTIONS", headers));
    expect(res.status).toBe(403);
    expect(res.headers.get("vary")).toContain("Origin");
    expect(allow).not.toHaveBeenCalled();
  });

  it("preserves the rate-limit error and exposes response headers to Meet", async () => {
    allow.mockReturnValue({ ok: false, error: "Slow down: 40 cards per 10 minutes." });
    const res = proxy(request("POST", { origin: "https://meet.google.com", "x-forwarded-for": " 203.0.113.1, 203.0.113.2" }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "Slow down: 40 cards per 10 minutes.", type: "rate_limited" });
    expect(allow).toHaveBeenCalledExactlyOnceWith("203.0.113.1");
    expect(res.headers.get("access-control-allow-origin")).toBe("https://meet.google.com");
    expect(res.headers.get("access-control-expose-headers")).toContain("Retry-After");
    expect(res.headers.get("vary")).toContain("Origin");
    // The limiter has no reset timestamp; do not fabricate a Retry-After value.
    expect(res.headers.get("retry-after")).toBeNull();
  });

  it.each([{ method: "GET", path: "/api/burn" }, { method: "POST", path: "/api/other" }])("does not change rate-limit scope for $method $path", ({ method, path }) => {
    expect(proxy(request(method, {}, path)).status).toBe(200);
    expect(allow).not.toHaveBeenCalled();
  });
});
