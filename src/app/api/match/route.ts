import { NextResponse } from "next/server";
import { z } from "zod";
import { rankFounders } from "@/lib/matcher";
import { UserProfileSchema } from "@/lib/types";
import { type ApiContext, apiRoute, MINUTE, readJson } from "@/server/api";
import { getDirectory } from "@/server/directory";

export const runtime = "nodejs";

const MatchFiltersSchema = z.object({
  sector: z.string().trim().max(120).optional(),
  stage: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  search: z.string().trim().max(200).optional(),
});

const MatchRequestSchema = z.object({
  profile: UserProfileSchema,
  filters: MatchFiltersSchema.optional(),
});

async function handle({ request }: ApiContext) {
  const { profile, filters } = await readJson(request, MatchRequestSchema, 256 * 1024);
  const directory = await getDirectory();
  const matches = rankFounders(profile, directory.startups, directory.founders, filters);
  const { stats } = directory;

  return NextResponse.json({
    ok: true,
    matches,
    totalCount: matches.length,
    stats,
  });
}

export const POST = apiRoute(
  { name: "match", rateLimit: [{ limit: 60, windowMs: MINUTE }] },
  handle
);
