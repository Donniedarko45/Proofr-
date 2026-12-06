import "server-only";
import { lt, sql } from "drizzle-orm";
import { getDb } from "./db/client";
import { apiRateLimits } from "./db/schema";
import { log } from "./log";

export interface RateLimitRule {
  /** Requests allowed per window. */
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Seconds until the window resets. */
  retryAfterSeconds: number;
}

// ---------------------------------------------------------------------------
// In-memory store: zero-key mode, and a fallback when the database is down.
// Per-instance only, so on serverless it is a soft limit.
// ---------------------------------------------------------------------------

const memory = new Map<string, { windowStart: number; count: number }>();
const MEMORY_MAX_KEYS = 10_000;

export function memoryRateLimit(key: string, rule: RateLimitRule, now = Date.now()): RateLimitResult {
  let entry = memory.get(key);
  if (!entry || now - entry.windowStart >= rule.windowMs) {
    if (memory.size >= MEMORY_MAX_KEYS) {
      for (const [k, v] of memory) {
        if (now - v.windowStart >= rule.windowMs) memory.delete(k);
      }
      if (memory.size >= MEMORY_MAX_KEYS) memory.clear();
    }
    entry = { windowStart: now, count: 0 };
    memory.set(key, entry);
  }
  entry.count += 1;
  const resetIn = entry.windowStart + rule.windowMs - now;
  return {
    allowed: entry.count <= rule.limit,
    remaining: Math.max(0, rule.limit - entry.count),
    retryAfterSeconds: Math.max(1, Math.ceil(resetIn / 1000)),
  };
}

export function resetMemoryRateLimitsForTests(): void {
  memory.clear();
}

// ---------------------------------------------------------------------------
// Postgres store: one atomic upsert per request, shared by all instances.
// ---------------------------------------------------------------------------

async function databaseRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  const db = getDb();
  if (!db) return memoryRateLimit(key, rule);

  const windowSeconds = rule.windowMs / 1000;
  const rows = await db
    .insert(apiRateLimits)
    .values({ key, windowStart: sql`now()`, count: 1 })
    .onConflictDoUpdate({
      target: apiRateLimits.key,
      set: {
        count: sql`case when ${apiRateLimits.windowStart} <= now() - make_interval(secs => ${windowSeconds}::double precision) then 1 else ${apiRateLimits.count} + 1 end`,
        windowStart: sql`case when ${apiRateLimits.windowStart} <= now() - make_interval(secs => ${windowSeconds}::double precision) then now() else ${apiRateLimits.windowStart} end`,
      },
    })
    .returning({
      count: apiRateLimits.count,
      resetIn: sql<number>`extract(epoch from (${apiRateLimits.windowStart} + make_interval(secs => ${windowSeconds}::double precision) - now()))`,
    });

  // Housekeeping: occasionally drop windows that ended long ago.
  if (Math.random() < 0.01) {
    db.delete(apiRateLimits)
      .where(lt(apiRateLimits.windowStart, sql`now() - interval '2 days'`))
      .catch((error) => log.warn("rate limit cleanup failed", { error }));
  }

  const { count, resetIn } = rows[0];
  return {
    allowed: count <= rule.limit,
    remaining: Math.max(0, rule.limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil(Number(resetIn))),
  };
}

export async function checkRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  try {
    return await databaseRateLimit(key, rule);
  } catch (error) {
    // Fail soft to the per-instance limiter rather than taking the API down.
    log.error("rate limit store unavailable, using memory", { error });
    return memoryRateLimit(key, rule);
  }
}

/** Client IP as set by the platform proxy (Vercel sets x-forwarded-for / x-real-ip). */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
