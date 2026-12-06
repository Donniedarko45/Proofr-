import { NextResponse } from "next/server";
import { z } from "zod";
import { rankFounders } from "@/lib/matcher";
import { UserProfileSchema } from "@/lib/types";
import { type ApiContext, apiRoute, MINUTE } from "@/server/api";
import { getDirectory } from "@/server/directory";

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

async function handle({ request }: ApiContext) {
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
    const directory = await getDirectory();
    const matches = rankFounders(profile, directory.startups, directory.founders, filters);
    const { stats } = directory;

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

export const POST = apiRoute(
  { name: "match", rateLimit: [{ limit: 60, windowMs: MINUTE }] },
  handle
);
