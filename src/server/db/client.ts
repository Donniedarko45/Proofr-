import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getServerEnv } from "@/server/env";
import { schema } from "./schema";

export type Database = NodePgDatabase<typeof schema>;

interface DbHandle {
  pool: Pool;
  db: Database;
}

// Survive Next.js dev hot reloads without opening a new pool each time.
const globalForDb = globalThis as unknown as { __reachDb?: DbHandle };

function createHandle(url: string, poolMax: number): DbHandle {
  const pool = new Pool({
    connectionString: url,
    // Serverless: keep the pool small and use your provider's pooled URL.
    max: poolMax,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    // Stop runaway queries from holding connections.
    statement_timeout: 10_000,
    application_name: "reach",
  });
  pool.on("error", (error) => {
    console.error(
      JSON.stringify({ level: "error", msg: "postgres pool error", error: error.message })
    );
  });
  return { pool, db: drizzle(pool, { schema, casing: "snake_case" }) };
}

/** The database, or null in zero-key mode. */
export function getDb(): Database | null {
  const env = getServerEnv();
  if (!env.DATABASE_URL) return null;
  if (!globalForDb.__reachDb) {
    globalForDb.__reachDb = createHandle(env.DATABASE_URL, env.DB_POOL_MAX);
  }
  return globalForDb.__reachDb.db;
}

/** The database; throws when called in zero-key mode. */
export function requireDb(): Database {
  const db = getDb();
  if (!db) throw new Error("Database is not configured (DATABASE_URL is unset).");
  return db;
}

export async function pingDb(timeoutMs = 2_000): Promise<"ok" | "down" | "disabled"> {
  const env = getServerEnv();
  if (!env.DATABASE_URL) return "disabled";
  getDb();
  const handle = globalForDb.__reachDb;
  if (!handle) return "disabled";
  try {
    await Promise.race([
      handle.pool.query("select 1"),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    return "ok";
  } catch {
    return "down";
  }
}

/** Close the pool (scripts and tests). */
export async function closeDb(): Promise<void> {
  const handle = globalForDb.__reachDb;
  globalForDb.__reachDb = undefined;
  if (handle) await handle.pool.end();
}
