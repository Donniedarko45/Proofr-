import { NextResponse } from "next/server";
import { z } from "zod";
import { LlmConfigSchema } from "@/lib/cv-parser";
import { generateGroundedEmail } from "@/lib/email-generator";
import { scoreFounderMatch } from "@/lib/matcher";
import {
  EmailToneSchema,
  FounderSchema,
  MatchResultSchema,
  StartupSchema,
  UserProfileSchema,
} from "@/lib/types";
import { type ApiContext, apiRoute, DAY, MINUTE } from "@/server/api";
import { resolveUserLlmConfig } from "@/server/user-settings";

export const runtime = "nodejs";

const GenerateEmailRequestSchema = z.object({
  profile: UserProfileSchema,
  startup: StartupSchema,
  founder: FounderSchema,
  match: MatchResultSchema.optional(),
  tone: EmailToneSchema.default("builder"),
  customNote: z.string().trim().max(500).optional(),
  llmConfig: LlmConfigSchema.optional(),
});

async function handle({ request, user }: ApiContext) {
  try {
    const body = await request.json();
    const parsed = GenerateEmailRequestSchema.safeParse(body);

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

    const { profile, startup, founder, tone, customNote } = parsed.data;
    // Signed-in users' LLM settings (and decrypted key) come from their account,
    // never from the request.
    const llmConfig = user ? await resolveUserLlmConfig(user.id) : parsed.data.llmConfig;
    const match =
      parsed.data.match ?? scoreFounderMatch(profile, startup, founder);

    const draft = await generateGroundedEmail({
      profile,
      startup,
      founder,
      match,
      tone,
      customNote,
      llmConfig,
    });

    return NextResponse.json({
      ok: true,
      draft,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to generate email draft.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 422 }
    );
  }
}

export const POST = apiRoute(
  {
    name: "generate-email",
    auth: "optional",
    rateLimit: [
      // Batch drafting sends up to 25 requests in a burst.
      { limit: 60, windowMs: MINUTE },
      { limit: 600, windowMs: DAY },
    ],
  },
  handle
);
