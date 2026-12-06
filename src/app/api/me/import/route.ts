import { NextResponse } from "next/server";
import { WorkspaceImportSchema } from "@/lib/account-types";
import { apiRoute, HOUR, readJson } from "@/server/api";
import { importWorkspace } from "@/server/workspace";

export const runtime = "nodejs";

/** Move a guest's browser workspace into the account (existing account data wins). */
export const POST = apiRoute(
  { name: "me.import", auth: "required", rateLimit: [{ limit: 10, windowMs: HOUR }] },
  async ({ request, user, log }) => {
    const input = await readJson(request, WorkspaceImportSchema, 4 * 1024 * 1024);
    const imported = await importWorkspace(user.id, input);
    log.info("workspace imported", imported);
    return NextResponse.json({ ok: true, imported });
  }
);
