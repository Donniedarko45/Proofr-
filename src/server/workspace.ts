import "server-only";
import { and, count, eq, ne } from "drizzle-orm";
import {
  WORKSPACE_LIMITS,
  type WorkspaceImport,
  type WorkspaceSnapshot,
} from "@/lib/account-types";
import type { EmailDraft, OutreachRecord, UserProfile } from "@/lib/types";
import { ApiError } from "./api";
import { requireDb } from "./db/client";
import { drafts, outreachRecords, profiles } from "./db/schema";
import { getAccountSettings } from "./user-settings";

export async function getWorkspace(userId: string): Promise<WorkspaceSnapshot> {
  const db = requireDb();
  const [profileRows, draftRows, outreachRows, settings] = await Promise.all([
    db.select({ data: profiles.data }).from(profiles).where(eq(profiles.userId, userId)).limit(1),
    db.select({ data: drafts.data }).from(drafts).where(eq(drafts.userId, userId)),
    db
      .select({ data: outreachRecords.data })
      .from(outreachRecords)
      .where(eq(outreachRecords.userId, userId))
      .orderBy(outreachRecords.createdAt),
    getAccountSettings(userId),
  ]);

  return {
    profile: profileRows[0]?.data ?? null,
    drafts: Object.fromEntries(draftRows.map((r) => [r.data.founderId, r.data])),
    // Newest first, matching the client's ordering.
    outreach: outreachRows.map((r) => r.data).reverse(),
    settings,
  };
}

export async function saveProfile(userId: string, profile: UserProfile): Promise<void> {
  const db = requireDb();
  await db
    .insert(profiles)
    .values({ userId, data: profile, updatedAt: new Date() })
    .onConflictDoUpdate({ target: profiles.userId, set: { data: profile, updatedAt: new Date() } });
}

export async function saveDraft(userId: string, draft: EmailDraft): Promise<void> {
  const db = requireDb();
  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ founderId: drafts.founderId })
      .from(drafts)
      .where(and(eq(drafts.userId, userId), eq(drafts.founderId, draft.founderId)))
      .limit(1);
    if (existing.length === 0) {
      const [{ total }] = await tx
        .select({ total: count() })
        .from(drafts)
        .where(eq(drafts.userId, userId));
      if (total >= WORKSPACE_LIMITS.drafts) {
        throw new ApiError(409, `You can keep up to ${WORKSPACE_LIMITS.drafts} drafts.`);
      }
    }
    await tx
      .insert(drafts)
      .values({ userId, founderId: draft.founderId, data: draft, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [drafts.userId, drafts.founderId],
        set: { data: draft, updatedAt: new Date() },
      });
  });
}

export async function deleteDraft(userId: string, founderId: string): Promise<void> {
  const db = requireDb();
  await db.delete(drafts).where(and(eq(drafts.userId, userId), eq(drafts.founderId, founderId)));
}

export async function saveOutreach(userId: string, record: OutreachRecord): Promise<void> {
  const db = requireDb();
  await db.transaction(async (tx) => {
    // One record per founder: a different record for the same founder is a conflict.
    const clash = await tx
      .select({ id: outreachRecords.id })
      .from(outreachRecords)
      .where(
        and(
          eq(outreachRecords.userId, userId),
          eq(outreachRecords.founderId, record.founderId),
          ne(outreachRecords.id, record.id)
        )
      )
      .limit(1);
    if (clash.length > 0) {
      throw new ApiError(409, "This founder already has an outreach record.", {
        existingId: clash[0].id,
      });
    }

    const existing = await tx
      .select({ id: outreachRecords.id })
      .from(outreachRecords)
      .where(and(eq(outreachRecords.userId, userId), eq(outreachRecords.id, record.id)))
      .limit(1);
    if (existing.length === 0) {
      const [{ total }] = await tx
        .select({ total: count() })
        .from(outreachRecords)
        .where(eq(outreachRecords.userId, userId));
      if (total >= WORKSPACE_LIMITS.outreach) {
        throw new ApiError(409, `You can track up to ${WORKSPACE_LIMITS.outreach} founders.`);
      }
    }

    const columns = {
      founderId: record.founderId,
      status: record.status,
      followUpDate: record.followUpDate ?? null,
      data: record,
      updatedAt: new Date(),
    };
    await tx
      .insert(outreachRecords)
      .values({ userId, id: record.id, ...columns })
      .onConflictDoUpdate({ target: [outreachRecords.userId, outreachRecords.id], set: columns });
  });
}

export async function deleteOutreach(userId: string, id: string): Promise<void> {
  const db = requireDb();
  await db
    .delete(outreachRecords)
    .where(and(eq(outreachRecords.userId, userId), eq(outreachRecords.id, id)));
}

/**
 * Move a guest's browser data into their account. Existing account data wins:
 * the profile is only set if the account has none, and drafts or outreach for
 * founders the account already has are skipped.
 */
export async function importWorkspace(
  userId: string,
  input: WorkspaceImport
): Promise<{ profile: boolean; drafts: number; outreach: number }> {
  const db = requireDb();
  return db.transaction(async (tx) => {
    let profileImported = false;
    if (input.profile) {
      const inserted = await tx
        .insert(profiles)
        .values({ userId, data: input.profile })
        .onConflictDoNothing()
        .returning({ userId: profiles.userId });
      profileImported = inserted.length > 0;
    }

    let draftCount = 0;
    const draftList = Object.values(input.drafts ?? {});
    if (draftList.length > 0) {
      const inserted = await tx
        .insert(drafts)
        .values(draftList.map((d) => ({ userId, founderId: d.founderId, data: d })))
        .onConflictDoNothing()
        .returning({ founderId: drafts.founderId });
      draftCount = inserted.length;
    }

    let outreachCount = 0;
    const outreachList = input.outreach ?? [];
    if (outreachList.length > 0) {
      // Skip founders the account already tracks, and duplicates within the import.
      const existing = await tx
        .select({ founderId: outreachRecords.founderId })
        .from(outreachRecords)
        .where(eq(outreachRecords.userId, userId));
      const seen = new Set(existing.map((r) => r.founderId));
      const fresh = outreachList.filter((r) => {
        if (seen.has(r.founderId)) return false;
        seen.add(r.founderId);
        return true;
      });
      if (fresh.length > 0) {
        const inserted = await tx
          .insert(outreachRecords)
          .values(
            fresh.map((r) => ({
              userId,
              id: r.id,
              founderId: r.founderId,
              status: r.status,
              followUpDate: r.followUpDate ?? null,
              data: r,
            }))
          )
          .onConflictDoNothing()
          .returning({ id: outreachRecords.id });
        outreachCount = inserted.length;
      }
    }

    const [{ totalDrafts }] = await tx
      .select({ totalDrafts: count() })
      .from(drafts)
      .where(eq(drafts.userId, userId));
    const [{ totalOutreach }] = await tx
      .select({ totalOutreach: count() })
      .from(outreachRecords)
      .where(eq(outreachRecords.userId, userId));
    if (totalDrafts > WORKSPACE_LIMITS.drafts || totalOutreach > WORKSPACE_LIMITS.outreach) {
      throw new ApiError(409, "Import would exceed your workspace limits.");
    }

    return { profile: profileImported, drafts: draftCount, outreach: outreachCount };
  });
}
