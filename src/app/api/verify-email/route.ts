import { NextResponse } from "next/server";
import { z } from "zod";
import {
  detectMailProvider,
  type EmailCandidate,
  generateEmailCandidates,
  isDisallowedVerificationDomain,
  normalizeDomain,
  verifyDomainAndEmail,
} from "@/lib/email-verifier";
import {
  type ApiContext,
  ApiError,
  apiRoute,
  DAY,
  MINUTE,
  readJson,
} from "@/server/api";

export const runtime = "nodejs";

const VerifyEmailRequestSchema = z
  .object({
    email: z.string().trim().max(320).optional(),
    founderName: z.string().trim().max(200).optional(),
    domain: z.string().trim().max(255).optional(),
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
  const { email, founderName, domain } = await readJson(
    request,
    VerifyEmailRequestSchema,
    256 * 1024
  );

  const derivedDomain =
    domain ||
    (email && email.includes("@")
      ? normalizeDomain(email.slice(email.lastIndexOf("@") + 1))
      : "");

  if (derivedDomain && isDisallowedVerificationDomain(derivedDomain)) {
    throw new ApiError(
      400,
      "Internal, local, single-label, or IP-literal domains cannot be verified."
    );
  }

  const candidates: EmailCandidate[] =
    founderName && derivedDomain
      ? generateEmailCandidates(founderName, derivedDomain)
      : [];

  const targetEmail = (email || candidates[0]?.email || "").trim().toLowerCase();
  if (!targetEmail) {
    throw new ApiError(
      400,
      "Could not derive a valid target email address from the input."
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
