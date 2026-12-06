import { NextResponse } from "next/server";
import { apiRoute, MINUTE } from "@/server/api";
import { getWorkspace } from "@/server/workspace";

export const runtime = "nodejs";

/** Everything the signed-in user has saved: profile, drafts, outreach and settings (no secrets). */
export const GET = apiRoute(
  { name: "me.workspace", auth: "required", rateLimit: [{ limit: 60, windowMs: MINUTE }] },
  async ({ user }) => {
    const workspace = await getWorkspace(user.id);
    return NextResponse.json({ ok: true, user, workspace });
  }
);
