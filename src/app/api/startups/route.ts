import { NextResponse } from "next/server";
import { filterDirectory, getDatasetStats } from "@/lib/data-loader";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sector = searchParams.get("sector") ?? undefined;
    const stage = searchParams.get("stage") ?? undefined;
    const city = searchParams.get("city") ?? undefined;
    const q = searchParams.get("q") ?? undefined;

    const { startups, founders } = filterDirectory({
      sector,
      stage,
      city,
      q,
    });
    const stats = getDatasetStats();

    return NextResponse.json({
      ok: true,
      startups,
      founders,
      stats,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load startups directory.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
