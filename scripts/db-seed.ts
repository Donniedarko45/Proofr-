/**
 * Load the founder directory (src/data/startups.json) into Postgres. Idempotent:
 * rows are upserted by id. Pass --prune to delete startups and founders that are
 * no longer in the file.
 *   DATABASE_URL=... npm run db:seed [-- --prune]
 */
import { inArray, not, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import rawDataset from "../src/data/startups.json";
import { founders, startups } from "../src/server/db/schema";
import { FounderSchema, StartupSchema } from "../src/lib/types";

const DatasetSchema = z.object({
  startups: z.array(StartupSchema),
  founders: z.array(FounderSchema),
});

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }
  const prune = process.argv.includes("--prune");
  const dataset = DatasetSchema.parse(rawDataset);

  const startupIds = new Set(dataset.startups.map((s) => s.id));
  const orphans = dataset.founders.filter((f) => !startupIds.has(f.startupId));
  if (orphans.length > 0) {
    throw new Error(`Founders reference unknown startups: ${orphans.map((f) => f.id).join(", ")}`);
  }

  const pool = new Pool({ connectionString: url, max: 1 });
  const db = drizzle(pool);
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(startups)
        .values(
          dataset.startups.map((s) => ({
            id: s.id,
            name: s.name,
            domain: s.domain.toLowerCase(),
            sector: s.sector,
            stage: s.stage,
            city: s.city,
            data: s,
          }))
        )
        .onConflictDoUpdate({
          target: startups.id,
          set: {
            name: sql`excluded.name`,
            domain: sql`excluded.domain`,
            sector: sql`excluded.sector`,
            stage: sql`excluded.stage`,
            city: sql`excluded.city`,
            data: sql`excluded.data`,
            updatedAt: sql`now()`,
          },
        });

      await tx
        .insert(founders)
        .values(
          dataset.founders.map((f) => ({ id: f.id, startupId: f.startupId, name: f.name, data: f }))
        )
        .onConflictDoUpdate({
          target: founders.id,
          set: {
            startupId: sql`excluded.startup_id`,
            name: sql`excluded.name`,
            data: sql`excluded.data`,
            updatedAt: sql`now()`,
          },
        });

      if (prune) {
        await tx.delete(founders).where(not(inArray(founders.id, dataset.founders.map((f) => f.id))));
        await tx.delete(startups).where(not(inArray(startups.id, [...startupIds])));
      }
    });
    console.log(
      `Seeded ${dataset.startups.length} startups and ${dataset.founders.length} founders${prune ? " (pruned)" : ""}.`
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
