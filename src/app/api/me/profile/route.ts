import { NextResponse } from "next/server";
import { UserProfileSchema } from "@/lib/types";
import { apiRoute, MINUTE, readJson } from "@/server/api";
import { saveProfile } from "@/server/workspace";

export const runtime = "nodejs";

export const PUT = apiRoute(
  { name: "me.profile.put", auth: "required", rateLimit: [{ limit: 60, windowMs: MINUTE }] },
  async ({ request, user }) => {
    const profile = await readJson(request, UserProfileSchema, 512 * 1024);
    await saveProfile(user.id, profile);
    return NextResponse.json({ ok: true });
  }
);
