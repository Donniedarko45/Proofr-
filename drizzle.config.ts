import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Pick up DATABASE_URL from .env.local for `db:studio`; variables already set in the shell win.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  casing: "snake_case",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://localhost:5432/reach",
  },
  strict: true,
  verbose: true,
});
