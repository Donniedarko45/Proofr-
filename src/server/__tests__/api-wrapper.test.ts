import { NextResponse } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError, apiRoute } from "../api";
import { resetMemoryRateLimitsForTests } from "../rate-limit";

afterEach(() => resetMemoryRateLimitsForTests());

const ok = async () => NextResponse.json({ ok: true });

function post(headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: { "x-forwarded-for": "198.51.100.7", ...headers },
    body: "{}",
  });
}

describe("apiRoute", () => {
  it("rate limits per client and sets Retry-After", async () => {
    const handler = apiRoute({ name: "t.limit", rateLimit: [{ limit: 2, windowMs: 60_000 }] }, ok);
    expect((await handler(post())).status).toBe(200);
    expect((await handler(post())).status).toBe(200);
    const limited = await handler(post());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    // A different client has its own budget.
    expect((await handler(post({ "x-forwarded-for": "198.51.100.8" }))).status).toBe(200);
  });

  it("blocks cross-site requests to session-aware routes", async () => {
    const handler = apiRoute({ name: "t.csrf", auth: "optional" }, ok);
    expect((await handler(post({ origin: "https://evil.example" }))).status).toBe(403);
    expect((await handler(post({ "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await handler(post({ origin: "http://localhost:3000" }))).status).toBe(200);
  });

  it("answers 404 for account routes in zero-key mode", async () => {
    const handler = apiRoute({ name: "t.auth", auth: "required" }, ok);
    const res = await handler(post());
    expect(res.status).toBe(404);
  });

  it("maps ApiError to its status and hides unexpected errors", async () => {
    const expected = apiRoute({ name: "t.err" }, async () => {
      throw new ApiError(409, "Conflict here.");
    });
    const res = await expected(post());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Conflict here.");

    const unexpected = apiRoute({ name: "t.boom" }, async () => {
      throw new Error("db password is hunter2");
    });
    const boom = await unexpected(post());
    expect(boom.status).toBe(500);
    const body = await boom.json();
    expect(body.error).not.toContain("hunter2");
    expect(body.requestId).toBeTruthy();
    expect(boom.headers.get("x-request-id")).toBe(body.requestId);
  });
});
