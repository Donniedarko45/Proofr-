import { NextResponse } from "next/server";
import { filterDirectory } from "@/lib/data-loader";
import { apiRoute, MINUTE } from "@/server/api";
import { getDirectory } from "@/server/directory";

export const runtime = "nodejs";

export const GET = apiRoute(
  { name: "startups", rateLimit: [{ limit: 120, windowMs: MINUTE }] },
  async ({ request }) => {
    const { searchParams } = new URL(request.url);
    const param = (key: string) => searchParams.get(key)?.slice(0, 100) ?? undefined;

    const directory = await getDirectory();
    const { startups, founders } = filterDirectory(
      { sector: param("sector"), stage: param("stage"), city: param("city"), q: param("q") },
      directory
    );

    return NextResponse.json(
      { ok: true, startups, founders, stats: directory.stats },
      { headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" } }
    );
  }
);
