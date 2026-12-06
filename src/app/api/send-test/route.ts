import { NextResponse } from "next/server";
import {
  normalizeDomain,
  sendSafeTestEmail,
  SendSafeTestEmailInputSchema,
} from "@/lib/mailer";
import { type ApiContext, apiRoute, DAY, MINUTE } from "@/server/api";
import { getDirectory } from "@/server/directory";
import { resolveUserSmtpConfig } from "@/server/user-settings";

export const runtime = "nodejs";

async function handle({ request, user }: ApiContext) {
  try {
    const body = await request.json();

    // Pre-check schema shape (note: testMode is checked by the guardrail for explicit 403)
    const parsed = SendSafeTestEmailInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          blocked: false,
          error: parsed.error.issues
            .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
            .join("; "),
        },
        { status: 400 }
      );
    }

    // Server-side cross-startup safety hardening: unconditionally block ANY recipient
    // on ANY curated startup domain or matching ANY curated founder email.
    const directory = await getDirectory();
    const curatedStartups = directory.startups;
    const curatedFounders = directory.founders;

    const recipient = parsed.data.to.trim().toLowerCase();
    const recipientDomain = recipient.split("@")[1]?.toLowerCase() ?? "";

    const matchedCuratedStartup = curatedStartups.find((startup) => {
      const domain = normalizeDomain(startup.domain);
      return (
        Boolean(domain) &&
        (recipientDomain === domain || recipientDomain.endsWith(`.${domain}`))
      );
    });

    if (matchedCuratedStartup) {
      return NextResponse.json(
        {
          ok: false,
          blocked: true,
          error: `Safety guardrail blocked send: recipient (${recipient}) belongs to curated startup domain (${matchedCuratedStartup.domain} · ${matchedCuratedStartup.name}). Proofr only delivers test emails to your own inbox.`,
        },
        { status: 403 }
      );
    }

    const mergedKnownFounderEmails = Array.from(
      new Set([
        ...(parsed.data.knownFounderEmails ?? []),
        ...curatedFounders.map((f) => f.inferredEmail.toLowerCase()),
      ])
    );

    // Signed-in users send through the SMTP account stored (encrypted) on their
    // profile, never through credentials in the request.
    const smtpConfig = user ? await resolveUserSmtpConfig(user.id) : parsed.data.smtpConfig;

    const result = await sendSafeTestEmail(
      {
        ...parsed.data,
        smtpConfig,
        knownFounderEmails: mergedKnownFounderEmails,
      },
      { accountEmail: user?.emailVerified ? user.email : undefined }
    );

    if (!result.ok) {
      return NextResponse.json(result, {
        status: result.blocked ? 403 : 502,
      });
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Invalid request payload.";
    return NextResponse.json(
      { ok: false, blocked: false, error: message },
      { status: 400 }
    );
  }
}

export const POST = apiRoute(
  {
    name: "send-test",
    auth: "optional",
    rateLimit: [
      { limit: 5, windowMs: 10 * MINUTE },
      { limit: 30, windowMs: DAY },
    ],
  },
  handle
);
