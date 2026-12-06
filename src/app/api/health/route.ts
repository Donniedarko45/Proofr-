import { NextResponse } from "next/server";
import { pingDb } from "@/server/db/client";
import { directorySource, getDirectory } from "@/server/directory";
import { getServerEnv } from "@/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness and readiness for uptime checks. Never includes configuration values. */
export async function GET() {
  const env = getServerEnv();
  const database = await pingDb();
  // Load (or reuse the cached) directory so "directory" reports where it really comes from.
  await getDirectory().catch(() => undefined);
  const healthy = env.mode === "zero-key" || database === "ok";
  return NextResponse.json(
    {
      ok: healthy,
      mode: env.mode,
      database,
      directory: directorySource(),
      version: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
      time: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503, headers: { "cache-control": "no-store" } }
  );
}
