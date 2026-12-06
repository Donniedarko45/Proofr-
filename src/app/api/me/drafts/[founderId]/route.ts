import { NextResponse } from "next/server";
import { EmailDraftSchema } from "@/lib/types";
import { ApiError, apiRoute, MINUTE, readJson } from "@/server/api";
import { deleteDraft, saveDraft } from "@/server/workspace";

export const runtime = "nodejs";

type Params = { founderId: string };

export const PUT = apiRoute<Params>(
  { name: "me.draft.put", auth: "required", rateLimit: [{ limit: 120, windowMs: MINUTE }] },
  async ({ request, user }, { params }) => {
    const { founderId } = await params;
    const draft = await readJson(request, EmailDraftSchema, 128 * 1024);
    if (draft.founderId !== founderId) {
      throw new ApiError(400, "Draft founderId does not match the URL.");
    }
    await saveDraft(user.id, draft);
    return NextResponse.json({ ok: true });
  }
);

export const DELETE = apiRoute<Params>(
  { name: "me.draft.delete", auth: "required", rateLimit: [{ limit: 120, windowMs: MINUTE }] },
  async ({ user }, { params }) => {
    const { founderId } = await params;
    await deleteDraft(user.id, founderId);
    return NextResponse.json({ ok: true });
  }
);
