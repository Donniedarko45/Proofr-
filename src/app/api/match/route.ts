import { NextResponse } from "next/server";
import { z } from "zod";
import { getDatasetStats, getFounders, getStartups } from "@/lib/data-loader";
import { rankFounders } from "@/lib/matcher";
import { UserProfileSchema } from "@/lib/types";

export const runtime = "nodejs";

const MatchFiltersSchema = z.object({
  sector: z.string().trim().optional(),
  stage: z.string().trim().optional(),
  city: z.string().trim().optional(),
  search: z.string().trim().optional(),
});

const MatchRequestSchema = z.object({
  profile: UserProfileSchema,
  filters: MatchFiltersSchema.optional(),
});

export async function POST(request: Request) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = MatchRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues
            .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
            .join("; "),
        },
        { status: 400 }
      );
    }

    const { profile, filters } = parsed.data;
    const startups = getStartups();
    const founders = getFounders();
    const matches = rankFounders(profile, startups, founders, filters);
    const stats = getDatasetStats();

    return NextResponse.json({
      ok: true,
      matches,
      totalCount: matches.length,
      stats,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to match founders.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
