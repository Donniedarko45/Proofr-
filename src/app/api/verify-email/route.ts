import { NextResponse } from "next/server";
import { z } from "zod";
import {
  detectMailProvider,
  type EmailCandidate,
  generateEmailCandidates,
  normalizeDomain,
  verifyDomainAndEmail,
} from "@/lib/email-verifier";
import { type ApiContext, apiRoute, DAY, MINUTE } from "@/server/api";

export const runtime = "nodejs";

const VerifyEmailRequestSchema = z
  .object({
    email: z.string().trim().optional(),
    founderName: z.string().trim().optional(),
    domain: z.string().trim().optional(),
  })
  .refine(
    (data) =>
      Boolean(data.email && data.email.length > 0) ||
      Boolean(
        data.founderName &&
          data.founderName.length > 0 &&
          data.domain &&
          data.domain.length > 0
      ),
    {
      message: "Provide either 'email' or both 'founderName' and 'domain'.",
    }
  );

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

    const parsed = VerifyEmailRequestSchema.safeParse(body);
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

    const { email, founderName, domain } = parsed.data;

    const derivedDomain =
      domain ||
      (email && email.includes("@")
        ? normalizeDomain(email.slice(email.lastIndexOf("@") + 1))
        : "");

    const candidates: EmailCandidate[] =
      founderName && derivedDomain
        ? generateEmailCandidates(founderName, derivedDomain)
        : [];

    const targetEmail = (email || candidates[0]?.email || "").trim().toLowerCase();
    if (!targetEmail) {
      return NextResponse.json(
        {
          ok: false,
          error: "Could not derive a valid target email address from the input.",
        },
        { status: 400 }
      );
    }

    const matchedCandidate = candidates.find(
      (c) => c.email.toLowerCase() === targetEmail
    );
    const pattern = matchedCandidate?.pattern ?? "custom";

    const verification = await verifyDomainAndEmail(targetEmail, pattern);
    const provider = detectMailProvider(verification.mxRecords);

    return NextResponse.json({
      ok: true,
      verification,
      provider,
      candidates,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to verify founder email domain.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export const POST = apiRoute(
  {
    name: "verify-email",
    rateLimit: [
      { limit: 20, windowMs: MINUTE },
      { limit: 400, windowMs: DAY },
    ],
  },
  handle
);
