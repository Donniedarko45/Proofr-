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

export async function POST(request: Request) {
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

    const { profile, startup, founder, tone, customNote, llmConfig } =
      parsed.data;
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
