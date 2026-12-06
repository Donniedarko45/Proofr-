import { NextResponse } from "next/server";
import { AccountSettingsUpdateSchema } from "@/lib/account-types";
import { apiRoute, MINUTE, readJson } from "@/server/api";
import { getAccountSettings, saveAccountSettings } from "@/server/user-settings";

export const runtime = "nodejs";

export const GET = apiRoute(
  { name: "me.settings.get", auth: "required", rateLimit: [{ limit: 60, windowMs: MINUTE }] },
  async ({ user }) => {
    return NextResponse.json({ ok: true, settings: await getAccountSettings(user.id) });
  }
);

/** Secrets are write-only: the response says whether one is stored, never what it is. */
export const PUT = apiRoute(
  { name: "me.settings.put", auth: "required", rateLimit: [{ limit: 20, windowMs: MINUTE }] },
  async ({ request, user }) => {
    const update = await readJson(request, AccountSettingsUpdateSchema, 16 * 1024);
    const settings = await saveAccountSettings(user.id, update);
    return NextResponse.json({ ok: true, settings });
  }
);
