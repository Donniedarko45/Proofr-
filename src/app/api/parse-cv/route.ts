import { NextResponse } from "next/server";
import { z } from "zod";
import {
  enhanceProfileWithLLM,
  extractProfileFromText,
  extractTextFromPdfBuffer,
  LlmConfigSchema,
} from "@/lib/cv-parser";
import { UserProfileSchema } from "@/lib/types";
import {
  type ApiContext,
  ApiError,
  apiRoute,
  DAY,
  MINUTE,
  readJson,
} from "@/server/api";
import { resolveUserLlmConfig } from "@/server/user-settings";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_MULTIPART_BYTES = MAX_UPLOAD_BYTES + 256 * 1024;
const MAX_JSON_BYTES = 256 * 1024;

const PartialUserProfileSchema = UserProfileSchema.partial();

const JsonParseRequestSchema = z.object({
  rawText: z.string().max(100_000).optional().default(""),
  overrides: PartialUserProfileSchema.optional(),
  answers: PartialUserProfileSchema.optional(),
  llmConfig: LlmConfigSchema.optional(),
});

async function readBoundedBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declaredBytes = Number(request.headers.get("content-length") ?? "0");
  if (declaredBytes > maxBytes) {
    throw new ApiError(413, "Uploaded file exceeds the 5 MB size limit.");
  }

  if (!request.body) {
    const buf = new Uint8Array(await request.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw new ApiError(413, "Uploaded file exceeds the 5 MB size limit.");
    }
    return buf;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new ApiError(413, "Uploaded file exceeds the 5 MB size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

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
  const contentType = request.headers.get("content-type") ?? "";
  let rawText = "";
  let overrides: z.infer<typeof PartialUserProfileSchema> | undefined;
  let llmConfig: z.infer<typeof LlmConfigSchema> | undefined;
  let source: "pdf" | "text" | "manual" = "text";

  if (contentType.includes("multipart/form-data")) {
    const bodyBytes = await readBoundedBytes(request, MAX_MULTIPART_BYTES);
    let formData: FormData;
    try {
      formData = await new Response(Buffer.from(bodyBytes), {
        headers: { "content-type": contentType },
      }).formData();
    } catch {
      throw new ApiError(400, "Invalid multipart form data.");
    }

    const fileEntry = formData.get("file");
    const rawTextEntry = formData.get("rawText");
    const overridesField = formData.get("overrides") ?? formData.get("answers");
    const llmConfigField = formData.get("llmConfig");

    const parsedOverrides = parseOptionalJson(
      overridesField,
      PartialUserProfileSchema
    );
    if (!parsedOverrides.ok) {
      throw new ApiError(400, `Invalid overrides: ${parsedOverrides.error}`);
    }
    overrides = parsedOverrides.data;

    const parsedLlm = parseOptionalJson(llmConfigField, LlmConfigSchema);
    if (!parsedLlm.ok) {
      throw new ApiError(400, `Invalid llmConfig: ${parsedLlm.error}`);
    }
    llmConfig = parsedLlm.data;

    if (fileEntry && fileEntry instanceof File && fileEntry.size > 0) {
      if (fileEntry.size > MAX_UPLOAD_BYTES) {
        throw new ApiError(413, "Uploaded file exceeds the 5 MB size limit.");
      }

      const fileName = fileEntry.name.toLowerCase();
      const mime = fileEntry.type.toLowerCase();
      const isPdf = mime === "application/pdf" || fileName.endsWith(".pdf");
      const isText =
        mime.startsWith("text/") ||
        fileName.endsWith(".txt") ||
        fileName.endsWith(".md");

      if (!isPdf && !isText) {
        throw new ApiError(
          400,
          "Unsupported file format. Please upload a PDF (.pdf), plain text (.txt), or Markdown (.md) CV."
        );
      }

      const arrayBuffer = await fileEntry.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);

      if (isPdf) {
        source = "pdf";
        try {
          rawText = await extractTextFromPdfBuffer(bytes);
        } catch (error) {
          throw new ApiError(
            422,
            error instanceof Error
              ? error.message
              : "Failed to extract text from PDF."
          );
        }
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

    if (rawText.length > 100_000) {
      rawText = rawText.slice(0, 100_000);
    }

    if (!rawText.trim() && overrides) {
      source = "manual";
    }
  } else if (contentType.includes("application/json")) {
    const parsed = await readJson(request, JsonParseRequestSchema, MAX_JSON_BYTES);
    rawText = parsed.rawText ?? "";
    overrides = parsed.overrides ?? parsed.answers;
    llmConfig = parsed.llmConfig;
    source = rawText.trim() ? "text" : "manual";
  } else {
    throw new ApiError(
      415,
      "Unsupported Content-Type. Use multipart/form-data or application/json."
    );
  }

  if (!rawText.trim() && !overrides?.name) {
    throw new ApiError(
      400,
      "Please upload a CV file, paste resume text, or provide your background details."
    );
  }

  // Signed-in users' LLM settings come from their account, not the request.
  if (user) llmConfig = await resolveUserLlmConfig(user.id);

  const baseProfile = extractProfileFromText(rawText, overrides);
  const llmAttempted = Boolean(llmConfig && llmConfig.provider !== "none");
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
