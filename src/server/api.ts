import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError, type z } from "zod";
import { getSessionUser, type SessionUser } from "./auth";
import { getServerEnv, isBackendEnabled } from "./env";
import { type Logger, log } from "./log";
import { checkRateLimit, clientIp, type RateLimitRule } from "./rate-limit";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiContext {
  request: Request;
  requestId: string;
  ip: string;
  /** Signed-in user, or null (always null in zero-key mode). */
  user: SessionUser | null;
  log: Logger;
}

export interface AuthedApiContext extends ApiContext {
  user: SessionUser;
}

interface RouteOptions {
  /** Stable route name for logs and rate-limit keys. */
  name: string;
  /** One or more windows, e.g. 5 per 10 minutes and 30 per day. */
  rateLimit?: RateLimitRule[];
  auth?: "optional" | "required";
}

type Handler<TParams, TCtx> = (ctx: TCtx, route: { params: Promise<TParams> }) => Promise<Response>;
type RouteHandler<TParams> = (
  request: Request,
  route?: { params: Promise<TParams> }
) => Promise<Response>;

function withHeaders(response: Response, requestId: string): Response {
  response.headers.set("x-request-id", requestId);
  if (!response.headers.has("cache-control")) {
    response.headers.set("cache-control", "no-store");
  }
  return response;
}

export function apiError(status: number, error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, error, ...extra }, { status });
}

/** Reject cross-site browser requests to cookie-authenticated mutating routes (CSRF). */
function assertSameOrigin(request: Request): void {
  if (request.method === "GET" || request.method === "HEAD") return;
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    throw new ApiError(403, "Cross-site requests are not allowed.");
  }
  const origin = request.headers.get("origin");
  if (!origin) return; // Non-browser clients do not carry the session cookie implicitly.
  const allowed = new Set([new URL(request.url).origin]);
  const base = getServerEnv().baseUrl;
  if (base) allowed.add(new URL(base).origin);
  if (!allowed.has(origin)) {
    throw new ApiError(403, "Cross-origin requests are not allowed.");
  }
}

export function apiRoute<TParams = Record<string, never>>(
  options: RouteOptions & { auth: "required" },
  handler: Handler<TParams, AuthedApiContext>
): RouteHandler<TParams>;
export function apiRoute<TParams = Record<string, never>>(
  options: RouteOptions,
  handler: Handler<TParams, ApiContext>
): RouteHandler<TParams>;
export function apiRoute<TParams>(
  options: RouteOptions,
  handler: Handler<TParams, ApiContext> | Handler<TParams, AuthedApiContext>
) {
  return async (
    request: Request,
    route: { params: Promise<TParams> } = { params: Promise.resolve({} as TParams) }
  ) => {
    const requestId = request.headers.get("x-request-id") || randomUUID();
    const started = Date.now();
    const ip = clientIp(request.headers);
    const routeLog = log.child({ route: options.name, requestId, method: request.method });

    let status = 500;
    try {
      if (options.auth === "required" && !isBackendEnabled()) {
        throw new ApiError(404, "Accounts are not enabled on this server.");
      }

      let user: SessionUser | null = null;
      if (options.auth) {
        assertSameOrigin(request);
        try {
          user = await getSessionUser(request.headers);
        } catch (error) {
          routeLog.error("session lookup failed", { error });
          if (options.auth === "required") {
            throw new ApiError(503, "Account service is temporarily unavailable.");
          }
        }
        if (options.auth === "required" && !user) {
          throw new ApiError(401, "Sign in to continue.");
        }
      }

      for (const rule of options.rateLimit ?? []) {
        const who = user ? `user:${user.id}` : `ip:${ip}`;
        const result = await checkRateLimit(`${options.name}:${rule.windowMs}:${who}`, rule);
        if (!result.allowed) {
          routeLog.warn("rate limited", { who: user ? "user" : "ip", windowMs: rule.windowMs });
          const response = apiError(429, "Too many requests. Please wait and try again.", {
            retryAfterSeconds: result.retryAfterSeconds,
          });
          response.headers.set("retry-after", String(result.retryAfterSeconds));
          status = 429;
          return withHeaders(response, requestId);
        }
      }

      const ctx: ApiContext = {
        request,
        requestId,
        ip,
        user,
        log: routeLog.child(user ? { userId: user.id } : {}),
      };
      // `auth: "required"` guarantees ctx.user is set before an AuthedApiContext handler runs.
      const response = await (handler as Handler<TParams, ApiContext>)(ctx, route);
      status = response.status;
      return withHeaders(response, requestId);
    } catch (error) {
      if (error instanceof ApiError) {
        status = error.status;
        return withHeaders(apiError(error.status, error.message, error.extra), requestId);
      }
      if (error instanceof ZodError) {
        status = 400;
        return withHeaders(apiError(400, formatZodError(error)), requestId);
      }
      status = 500;
      routeLog.error("unhandled route error", { error });
      return withHeaders(
        apiError(500, "Something went wrong on our side. Please try again.", { requestId }),
        requestId
      );
    } finally {
      routeLog.info("request", { status, durationMs: Date.now() - started });
    }
  };
}

export function formatZodError(error: ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}

/** Read and validate a JSON body with a size cap. */
export async function readJson<T extends z.ZodType>(
  request: Request,
  schema: T,
  maxBytes = 256 * 1024
): Promise<z.infer<T>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new ApiError(413, "Request body is too large.");
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    throw new ApiError(413, "Request body is too large.");
  }
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : undefined;
  } catch {
    throw new ApiError(400, "Invalid JSON request body.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, formatZodError(parsed.error));
  return parsed.data;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
