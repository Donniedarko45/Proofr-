import { NextResponse } from "next/server";
import {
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

    const result = await sendSafeTestEmail(parsed.data);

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
