import { describe, expect, it } from "vitest";
import rawDataset from "@/data/startups.json";
import { GET as getStartupsRoute } from "@/app/api/startups/route";
import { POST as postMatchRoute } from "@/app/api/match/route";
import {
  filterDirectory,
  getDatasetStats,
  getFounderById,
  getFounders,
  getFoundersByStartupId,
  getStartupById,
  getStartups,
} from "@/lib/data-loader";
import { rankFounders } from "@/lib/matcher";
import { SAMPLE_PROFILES } from "@/lib/sample-profiles";
import { FounderSchema, StartupSchema } from "@/lib/types";

const PERSONAL_EMAIL_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "me.com",
  "protonmail.com",
  "proton.me",
  "rediffmail.com",
  "aol.com",
];

describe("curated Indian startups dataset", () => {
  it("contains 40 startups and 62 founders validated strictly against Zod schemas", () => {
    expect(rawDataset.startups).toHaveLength(40);
    expect(rawDataset.founders).toHaveLength(62);

    for (const startup of rawDataset.startups) {
      const result = StartupSchema.safeParse(startup);
      expect(result.success, `Invalid startup ${startup.id}`).toBe(true);
    }

    for (const founder of rawDataset.founders) {
      const result = FounderSchema.safeParse(founder);
      expect(result.success, `Invalid founder ${founder.id}`).toBe(true);
    }
  });

  it("enforces unique IDs and strict referential integrity across startups and founders", () => {
    const startups = getStartups();
    const founders = getFounders();

    const startupIds = new Set(startups.map((s) => s.id));
    const founderIds = new Set(founders.map((f) => f.id));

    expect(startupIds.size).toBe(startups.length);
    expect(founderIds.size).toBe(founders.length);

    for (const founder of founders) {
      expect(
        startupIds.has(founder.startupId),
        `Orphan founder ${founder.id} references missing startup ${founder.startupId}`
      ).toBe(true);
    }

    for (const startup of startups) {
      const linked = getFoundersByStartupId(startup.id);
      expect(
        linked.length,
        `Startup ${startup.id} should have at least one founder`
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it("contains zero private personal email domains and uses work-domain pattern emails", () => {
    const founders = getFounders();
    for (const founder of founders) {
      const startup = getStartupById(founder.startupId);
      expect(startup).toBeDefined();

      const emailLower = founder.inferredEmail.toLowerCase();
      const [, emailDomain] = emailLower.split("@");
      expect(emailDomain).toBeTruthy();

      for (const personalDomain of PERSONAL_EMAIL_DOMAINS) {
        expect(
          emailDomain,
          `Founder ${founder.id} leaked personal email ${founder.inferredEmail}`
        ).not.toBe(personalDomain);
      }

      expect(emailDomain).toBe(startup!.domain.toLowerCase());
    }
  });
});

describe("data-loader helpers", () => {
  it("supports lookup by startup ID, founder ID, and startup-to-founders mapping", () => {
    const startups = getStartups();
    const firstStartup = startups[0];
    expect(getStartupById(firstStartup.id)).toEqual(firstStartup);
    expect(getStartupById("non-existent-startup")).toBeUndefined();

    const foundersForFirst = getFoundersByStartupId(firstStartup.id);
    expect(foundersForFirst.length).toBeGreaterThan(0);
    expect(getFounderById(foundersForFirst[0].id)).toEqual(foundersForFirst[0]);
    expect(getFounderById("non-existent-founder")).toBeUndefined();
    expect(getFoundersByStartupId("non-existent-startup")).toEqual([]);
  });

  it("computes accurate dataset stats summing to 40 startups and 62 founders", () => {
    const stats = getDatasetStats();
    expect(stats.startupCount).toBe(40);
    expect(stats.founderCount).toBe(62);

    const sum = (record: Record<string, number>) =>
      Object.values(record).reduce((acc, n) => acc + n, 0);

    expect(sum(stats.sectors)).toBe(40);
    expect(sum(stats.stages)).toBe(40);
    expect(sum(stats.cities)).toBe(40);
    expect(Object.keys(stats.sectors).length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(stats.cities).length).toBeGreaterThanOrEqual(4);
  });

  it("filters startups and founders cleanly by sector, stage, city, and query", () => {
    const aiOnly = filterDirectory({ sector: "AI" });
    expect(aiOnly.startups.length).toBeGreaterThan(0);
    expect(
      aiOnly.startups.every((s) => s.sector.toLowerCase().includes("ai"))
    ).toBe(true);

    const bengaluru = filterDirectory({ city: "Bangalore" });
    expect(bengaluru.startups.length).toBeGreaterThan(10);

    const sarvamSearch = filterDirectory({ q: "Sarvam" });
    expect(sarvamSearch.startups.some((s) => s.id === "sarvam-ai")).toBe(true);
    expect(sarvamSearch.founders.every((f) => f.startupId === "sarvam-ai")).toBe(
      true
    );
  });
});

describe("rankFounders integration with real curated dataset", () => {
  const startups = getStartups();
  const founders = getFounders();

  it("produces high-signal, explainable top matches for all 3 SAMPLE_PROFILES", () => {
    for (const preset of SAMPLE_PROFILES) {
      const ranked = rankFounders(preset.profile, startups, founders);
      expect(ranked).toHaveLength(62);

      // Strictly descending by score
      for (let i = 1; i < ranked.length; i++) {
        expect(ranked[i - 1].match.score).toBeGreaterThanOrEqual(
          ranked[i].match.score
        );
      }

      const top5 = ranked.slice(0, 5);
      expect(
        top5[0].match.score,
        `Top match for ${preset.label} should score >= 55`
      ).toBeGreaterThanOrEqual(55);
      expect(top5[0].match.reasons.length).toBeGreaterThanOrEqual(2);
      expect(top5[0].match.sharedFacts.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("matches domain-aligned startups in the top 5 for each sample persona", () => {
    const aarav = SAMPLE_PROFILES.find((p) => p.id === "aarav-sharma")!;
    const diya = SAMPLE_PROFILES.find((p) => p.id === "diya-menon")!;
    const rohan = SAMPLE_PROFILES.find((p) => p.id === "rohan-kulkarni")!;

    const aaravTop5 = rankFounders(aarav.profile, startups, founders).slice(0, 5);
    expect(
      aaravTop5.some(
        (r) =>
          r.startup.sector.toLowerCase().includes("ai") ||
          r.startup.id === "sarvam-ai"
      )
    ).toBe(true);

    const diyaTop5 = rankFounders(diya.profile, startups, founders).slice(0, 5);
    expect(
      diyaTop5.some(
        (r) =>
          r.startup.sector.toLowerCase().includes("fintech") ||
          r.match.reasons.some((reason) => reason.category === "company")
      )
    ).toBe(true);

    const rohanTop5 = rankFounders(rohan.profile, startups, founders).slice(0, 5);
    expect(
      rohanTop5.some(
        (r) =>
          /devtools|saas|infra|developer/i.test(r.startup.sector) ||
          r.match.reasons.some((reason) => reason.category === "education")
      )
    ).toBe(true);
  });
});

describe("API routes: /api/startups and /api/match", () => {
  it("GET /api/startups returns full dataset and respects query params", async () => {
    const res = await getStartupsRoute(
      new Request("http://localhost:3000/api/startups")
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.startups).toHaveLength(40);
    expect(body.founders).toHaveLength(62);
    expect(body.stats.startupCount).toBe(40);
    expect(body.stats.founderCount).toBe(62);

    const filteredRes = await getStartupsRoute(
      new Request("http://localhost:3000/api/startups?stage=Seed&city=Bengaluru")
    );
    expect(filteredRes.status).toBe(200);
    const filteredBody = await filteredRes.json();
    expect(filteredBody.ok).toBe(true);
    expect(filteredBody.startups.length).toBeGreaterThan(0);
    expect(
      filteredBody.startups.every((s: { stage: string }) => s.stage === "Seed")
    ).toBe(true);
  });

  it("POST /api/match validates profile and returns ranked matches with filters", async () => {
    const preset = SAMPLE_PROFILES[0];
    const res = await postMatchRoute(
      new Request("http://localhost:3000/api/match", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          profile: preset.profile,
          filters: { sector: "AI" },
        }),
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.totalCount).toBe(body.matches.length);
    expect(body.totalCount).toBeGreaterThan(0);
    expect(body.stats.startupCount).toBe(40);
    expect(
      body.matches.every((m: { startup: { sector: string } }) =>
        m.startup.sector.toLowerCase().includes("ai")
      )
    ).toBe(true);
  });

  it("POST /api/match returns 400 on invalid profile payload", async () => {
    const res = await postMatchRoute(
      new Request("http://localhost:3000/api/match", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profile: { name: "" } }),
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error).toBeTruthy();
  });
});
