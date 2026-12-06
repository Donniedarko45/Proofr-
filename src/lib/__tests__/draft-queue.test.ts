import { describe, expect, it } from "vitest";
import { loadBundledDataset } from "../data-loader";
import {
  inRankOrder,
  pendingReviewIds,
  pickInitialTone,
  runWithConcurrency,
} from "../draft-queue";
import { rankFounders } from "../matcher";
import { SAMPLE_PROFILES } from "../sample-profiles";
import type { EmailDraft, MatchResult, OutreachRecord } from "../types";

const { startups, founders } = loadBundledDataset();
const ranked = rankFounders(SAMPLE_PROFILES[0].profile, startups, founders);
const ids = ranked.map((r) => r.founder.id);

function draftFor(founderId: string): EmailDraft {
  const item = ranked.find((r) => r.founder.id === founderId)!;
  const now = new Date().toISOString();
  return {
    id: `draft-${founderId}`,
    founderId,
    startupId: item.startup.id,
    subject: "Hello",
    body: "Hi there",
    tone: "builder",
    wordCount: 2,
    groundedFacts: [],
    qualityChecks: { hasSharedHook: false, concise: false, noBuzzwords: true, clearCta: false },
    generatedBy: "local-engine",
    createdAt: now,
    updatedAt: now,
  };
}

function matchWith(sharedFacts: string[]): MatchResult {
  return { ...ranked[0].match, sharedFacts };
}

describe("pickInitialTone", () => {
  it("uses the alumni tone only for a real shared school or employer", () => {
    expect(pickInitialTone(matchWith(["Shared alma mater: IIT Delhi"]))).toBe("alumni");
    expect(pickInitialTone(matchWith(["Both worked at Razorpay"]))).toBe("alumni");
    expect(pickInitialTone(matchWith(["Stage fit: Seed"]))).toBe("builder");
    expect(pickInitialTone(matchWith([]))).toBe("builder");
  });
});

describe("inRankOrder", () => {
  it("returns the wanted ids best match first and drops unknown ones", () => {
    const wanted = [ids[5], "not-a-founder", ids[1], ids[3]];
    expect(inRankOrder(wanted, ranked)).toEqual([ids[1], ids[3], ids[5]]);
  });
});

describe("pendingReviewIds", () => {
  it("lists drafted founders that are not in Outreach yet, in rank order", () => {
    const drafts = {
      [ids[4]]: draftFor(ids[4]),
      [ids[0]]: draftFor(ids[0]),
      [ids[2]]: draftFor(ids[2]),
    };
    const outreach = new Map<string, OutreachRecord>([
      [ids[2], { id: "o1", founderId: ids[2] } as OutreachRecord],
    ]);
    expect(pendingReviewIds(ranked, drafts, outreach)).toEqual([ids[0], ids[4]]);
  });
});

describe("runWithConcurrency", () => {
  it("never runs more than the limit at once and visits every item", async () => {
    let running = 0;
    let peak = 0;
    const seen: number[] = [];
    await runWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      seen.push(n);
      running -= 1;
    });
    expect(peak).toBe(3);
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("stops starting new items once asked to stop", async () => {
    const seen: number[] = [];
    await runWithConcurrency(
      [1, 2, 3, 4, 5, 6],
      1,
      async (n) => {
        seen.push(n);
      },
      () => seen.length >= 2
    );
    expect(seen).toEqual([1, 2]);
  });
});
