import { NextResponse } from "next/server";
import { z } from "zod";
import {
  enhanceProfileWithLLM,
  extractProfileFromText,
  extractTextFromPdfBuffer,
  LlmConfigSchema,
} from "@/lib/cv-parser";
import { UserProfileSchema } from "@/lib/types";
import { type ApiContext, apiRoute, DAY, MINUTE } from "@/server/api";
import { resolveUserLlmConfig } from "@/server/user-settings";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const PartialUserProfileSchema = UserProfileSchema.partial();

const JsonParseRequestSchema = z.object({
  rawText: z.string().optional().default(""),
  overrides: PartialUserProfileSchema.optional(),
  answers: PartialUserProfileSchema.optional(),
  llmConfig: LlmConfigSchema.optional(),
});

function parseOptionalJson<T>(
  raw: FormDataEntryValue | null,
  schema: z.ZodType<T>
): { ok: true; data: T | undefined } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, data: undefined };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Expected JSON string field." };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, data: undefined };
  }
  try {
    const parsed = JSON.parse(trimmed);
    const validated = schema.safeParse(parsed);
    if (!validated.success) {
      return {
        ok: false,
        error: validated.error.issues.map((i) => i.message).join("; "),
      };
    }
    return { ok: true, data: validated.data };
  } catch {
    return { ok: false, error: "Malformed JSON payload in form field." };
  }
}

async function handle({ request, user }: ApiContext) {
  try {
    // Refuse oversized uploads before reading the body.
    const declaredBytes = Number(request.headers.get("content-length") ?? "0");
    if (declaredBytes > MAX_UPLOAD_BYTES + 256 * 1024) {
      return NextResponse.json(
        { ok: false, error: "Uploaded file exceeds the 5 MB size limit." },
        { status: 413 }
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    let rawText = "";
    let overrides: z.infer<typeof PartialUserProfileSchema> | undefined;
    let llmConfig: z.infer<typeof LlmConfigSchema> | undefined;
    let source: "pdf" | "text" | "manual" = "text";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const fileEntry = formData.get("file");
      const rawTextEntry = formData.get("rawText");
      const overridesField = formData.get("overrides") ?? formData.get("answers");
      const llmConfigField = formData.get("llmConfig");

      const parsedOverrides = parseOptionalJson(
        overridesField,
        PartialUserProfileSchema
      );
      if (!parsedOverrides.ok) {
        return NextResponse.json(
          { ok: false, error: `Invalid overrides: ${parsedOverrides.error}` },
          { status: 400 }
        );
      }
      overrides = parsedOverrides.data;

      const parsedLlm = parseOptionalJson(llmConfigField, LlmConfigSchema);
      if (!parsedLlm.ok) {
        return NextResponse.json(
          { ok: false, error: `Invalid llmConfig: ${parsedLlm.error}` },
          { status: 400 }
        );
      }
      llmConfig = parsedLlm.data;

      if (fileEntry && fileEntry instanceof File && fileEntry.size > 0) {
        if (fileEntry.size > MAX_UPLOAD_BYTES) {
          return NextResponse.json(
            {
              ok: false,
              error: "Uploaded file exceeds the 5 MB size limit.",
            },
            { status: 413 }
          );
        }

        const fileName = fileEntry.name.toLowerCase();
        const mime = fileEntry.type.toLowerCase();
        const isPdf =
          mime === "application/pdf" || fileName.endsWith(".pdf");
        const isText =
          mime.startsWith("text/") ||
          fileName.endsWith(".txt") ||
          fileName.endsWith(".md");

        if (!isPdf && !isText) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "Unsupported file format. Please upload a PDF (.pdf), plain text (.txt), or Markdown (.md) CV.",
            },
            { status: 400 }
          );
        }

        const arrayBuffer = await fileEntry.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);

        if (isPdf) {
          source = "pdf";
          rawText = await extractTextFromPdfBuffer(bytes);
        } else {
          source = "text";
          rawText = new TextDecoder("utf-8").decode(bytes);
        }
      }

      if (typeof rawTextEntry === "string" && rawTextEntry.trim()) {
        rawText = rawText
          ? `${rawText}\n\n${rawTextEntry.trim()}`
          : rawTextEntry.trim();
      }

      if (!rawText.trim() && overrides) {
        source = "manual";
      }
    } else if (contentType.includes("application/json")) {
      const json = await request.json();
      const parsed = JsonParseRequestSchema.safeParse(json);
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
      rawText = parsed.data.rawText ?? "";
      overrides = parsed.data.overrides ?? parsed.data.answers;
      llmConfig = parsed.data.llmConfig;
      source = rawText.trim() ? "text" : "manual";
    } else {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Unsupported Content-Type. Use multipart/form-data or application/json.",
        },
        { status: 415 }
      );
    }

    if (!rawText.trim() && !overrides?.name) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Please upload a CV file, paste resume text, or provide your background details.",
        },
        { status: 400 }
      );
    }

    // Signed-in users' LLM settings come from their account, not the request.
    if (user) llmConfig = await resolveUserLlmConfig(user.id);

    const baseProfile = extractProfileFromText(rawText, overrides);
    const llmAttempted = Boolean(
      llmConfig && llmConfig.provider !== "none"
    );
    const finalProfile = llmAttempted
      ? await enhanceProfileWithLLM(rawText, baseProfile, llmConfig)
      : baseProfile;

    return NextResponse.json({
      ok: true,
      profile: finalProfile,
      meta: {
        source,
        charCount: rawText.length,
        llmAttempted,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to parse CV.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 422 }
    );
  }
}

export const POST = apiRoute(
  {
    name: "parse-cv",
    auth: "optional",
    rateLimit: [
      { limit: 10, windowMs: MINUTE },
      { limit: 100, windowMs: DAY },
    ],
  },
  handle
);
