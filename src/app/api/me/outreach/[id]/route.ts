import { NextResponse } from "next/server";
import { OutreachRecordSchema } from "@/lib/types";
import { ApiError, apiRoute, MINUTE, readJson } from "@/server/api";
import { deleteOutreach, saveOutreach } from "@/server/workspace";

export const runtime = "nodejs";

type Params = { id: string };

export const PUT = apiRoute<Params>(
  { name: "me.outreach.put", auth: "required", rateLimit: [{ limit: 120, windowMs: MINUTE }] },
  async ({ request, user }, { params }) => {
    const { id } = await params;
    const record = await readJson(request, OutreachRecordSchema, 256 * 1024);
    if (record.id !== id) {
      throw new ApiError(400, "Record id does not match the URL.");
    }
    await saveOutreach(user.id, record);
    return NextResponse.json({ ok: true });
  }
);

export const DELETE = apiRoute<Params>(
  { name: "me.outreach.delete", auth: "required", rateLimit: [{ limit: 120, windowMs: MINUTE }] },
  async ({ user }, { params }) => {
    const { id } = await params;
    await deleteOutreach(user.id, id);
    return NextResponse.json({ ok: true });
  }
);
