import "server-only";
import { buildDataset, type CachedDataset, loadBundledDataset } from "@/lib/data-loader";
import { type Founder, FounderSchema, type Startup, StartupSchema } from "@/lib/types";
import { getDb } from "./db/client";
import { founders as foundersTable, startups as startupsTable } from "./db/schema";
import { log } from "./log";

/**
 * The founder directory. In backend mode it is read from Postgres (seeded with
 * `npm run db:seed`) and cached in memory for a minute; in zero-key mode, or if
 * the database is empty or unreachable, the bundled JSON is used.
 */

const TTL_MS = 60_000;
let cache: { dataset: CachedDataset; source: "database" | "bundled"; loadedAt: number } | null =
  null;
let inflight: Promise<CachedDataset> | null = null;

async function loadFromDatabase(): Promise<CachedDataset | null> {
  const db = getDb();
  if (!db) return null;

  const [startupRows, founderRows] = await Promise.all([
    db.select({ data: startupsTable.data }).from(startupsTable),
    db.select({ data: foundersTable.data }).from(foundersTable),
  ]);
  if (startupRows.length === 0) return null;

  const startups: Startup[] = [];
  for (const row of startupRows) {
    const parsed = StartupSchema.safeParse(row.data);
    if (parsed.success) startups.push(parsed.data);
    else log.warn("skipping invalid startup row", { id: (row.data as { id?: string })?.id });
  }
  const founders: Founder[] = [];
  for (const row of founderRows) {
    const parsed = FounderSchema.safeParse(row.data);
    if (parsed.success) founders.push(parsed.data);
    else log.warn("skipping invalid founder row", { id: (row.data as { id?: string })?.id });
  }

  startups.sort((a, b) => a.name.localeCompare(b.name));
  return buildDataset({ startups, founders });
}

export async function getDirectory(): Promise<CachedDataset> {
  if (cache && Date.now() - cache.loadedAt < TTL_MS) return cache.dataset;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const fromDb = await loadFromDatabase();
      if (fromDb) {
        cache = { dataset: fromDb, source: "database", loadedAt: Date.now() };
        return fromDb;
      }
    } catch (error) {
      log.error("directory load from database failed, using bundled data", { error });
      // Serve the last good copy if we have one.
      if (cache) return cache.dataset;
    }
    const bundled = loadBundledDataset();
    cache = { dataset: bundled, source: "bundled", loadedAt: Date.now() };
    return bundled;
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

export function directorySource(): "database" | "bundled" | "unloaded" {
  return cache?.source ?? "unloaded";
}

/** For tests and the seed script. */
export function clearDirectoryCache(): void {
  cache = null;
}
