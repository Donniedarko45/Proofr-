import type {
  EmailDraft,
  EmailTone,
  MatchResult,
  OutreachRecord,
  RankedFounder,
} from "@/lib/types";

/**
 * Batch drafting and the review queue: pick several founders, draft them in one go,
 * then approve, skip or discard each draft in turn. Nothing here sends email.
 */

/** Most founders drafted in one batch, so every draft still gets a real read. */
export const MAX_BATCH_SIZE = 25;

/** How many founders "Select top" picks. */
export const QUICK_SELECT_COUNT = 10;

/** A first draft starts in the alumni tone only when there is a real shared school or employer. */
export function pickInitialTone(match: MatchResult): EmailTone {
  const hasAlumniHook = match.sharedFacts.some((fact) => {
    const lower = fact.toLowerCase();
    return lower.startsWith("shared alma mater:") || lower.startsWith("both worked at");
  });
  return hasAlumniHook ? "alumni" : "builder";
}

/** Founder ids in ranking order (best match first), keeping only the wanted ones. */
export function inRankOrder(ids: Iterable<string>, ranked: RankedFounder[]): string[] {
  const wanted = new Set(ids);
  return ranked.filter((r) => wanted.has(r.founder.id)).map((r) => r.founder.id);
}

/**
 * Drafts waiting for review: a draft exists but the founder is not in Outreach yet
 * (approving a draft adds it there). Best match first.
 */
export function pendingReviewIds(
  ranked: RankedFounder[],
  drafts: Record<string, EmailDraft>,
  outreachByFounderId: Map<string, OutreachRecord>
): string[] {
  return ranked
    .filter((r) => drafts[r.founder.id] && !outreachByFounderId.has(r.founder.id))
    .map((r) => r.founder.id);
}

/** Run `worker` over `items` with at most `limit` running at once; stop starting new ones once `shouldStop()` is true. */
export async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  shouldStop: () => boolean = () => false
): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.max(0, Math.min(limit, items.length)) }, async () => {
    while (next < items.length && !shouldStop()) {
      const item = items[next];
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(lanes);
}
