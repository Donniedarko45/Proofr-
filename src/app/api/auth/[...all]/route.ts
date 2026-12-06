import { NextResponse } from "next/server";
import { getAuth } from "@/server/auth";

export const runtime = "nodejs";

/** Better Auth endpoints (sign-up, sign-in, sessions, password reset, account deletion). */
async function handle(request: Request): Promise<Response> {
  const auth = getAuth();
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: "Accounts are not enabled on this server." },
      { status: 404 }
    );
  }
  return auth.handler(request);
}

export { handle as GET, handle as POST };
