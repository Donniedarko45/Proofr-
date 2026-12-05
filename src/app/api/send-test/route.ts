import { NextResponse } from "next/server";
import { getFounders, getStartups } from "@/lib/data-loader";
import {
  normalizeDomain,
  sendSafeTestEmail,
  SendSafeTestEmailInputSchema,
} from "@/lib/mailer";

export const runtime = "nodejs";

export async function POST(request: Request) {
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
    const curatedStartups = getStartups();
    const curatedFounders = getFounders();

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

    const result = await sendSafeTestEmail({
      ...parsed.data,
      knownFounderEmails: mergedKnownFounderEmails,
    });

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
