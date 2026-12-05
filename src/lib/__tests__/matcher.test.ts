import { describe, expect, it } from "vitest";
import {
  MATCH_MAX_WEIGHTS,
  rankFounders,
  scoreFounderMatch,
} from "../matcher";
import { SAMPLE_PROFILES } from "../sample-profiles";
import type { Founder, Startup, UserProfile } from "../types";

const STARTUPS: Startup[] = [
  {
    id: "sarvam-ai",
    name: "Sarvam AI",
    domain: "sarvam.ai",
    website: "https://www.sarvam.ai",
    tagline: "Full-stack sovereign generative AI and voice models for India",
    description:
      "Building Indic voice models, multilingual agents, and enterprise AI infrastructure.",
    sector: "AI / Consumer AI",
    stage: "Series A",
    city: "Bengaluru",
    teamSize: "51-200",
    foundedYear: 2023,
    fundingSummary: "$41M Series A led by Lightspeed",
    techStack: ["Python", "PyTorch", "TypeScript", "Next.js", "Voice AI", "WebRTC"],
    hiringFocus: ["Founding Full-Stack Engineer", "AI / ML Engineer"],
    whyWorkHere: "High-density engineering team shipping India-scale voice AI.",
    recentNewsHook: "Launched Sarvam Agents for sub-300ms multilingual voice workflows.",
    careersUrl: "https://www.sarvam.ai/careers",
  },
  {
    id: "razorpay",
    name: "Razorpay",
    domain: "razorpay.com",
    website: "https://razorpay.com",
    tagline: "Full-stack payments and banking infrastructure for Indian businesses",
    description:
      "Powers UPI, payment gateways, payouts, and payroll across millions of Indian businesses.",
    sector: "Fintech",
    stage: "Growth",
    city: "Bengaluru",
    teamSize: "1000+",
    foundedYear: 2014,
    fundingSummary: "$741M raised, valued at $7.5B",
    techStack: ["Go", "Node.js", "PostgreSQL", "Kafka", "Redis", "Kubernetes"],
    hiringFocus: ["Backend Engineer", "Distributed Systems Engineer"],
    whyWorkHere: "Massive UPI throughput and mission-critical payments reliability.",
    recentNewsHook: "Expanded instant UPI settlement and merchant risk engine.",
    careersUrl: "https://razorpay.com/jobs",
  },
  {
    id: "last9",
    name: "Last9",
    domain: "last9.io",
    website: "https://last9.io",
    tagline: "High-cardinality telemetry and observability platform",
    description:
      "Built for engineering teams scaling OpenTelemetry, Prometheus, and streaming logs.",
    sector: "DevTools / Infrastructure",
    stage: "Seed",
    city: "Pune",
    teamSize: "11-50",
    foundedYear: 2020,
    fundingSummary: "Backed by Peak XV Surge",
    techStack: ["Go", "Rust", "TypeScript", "React", "Observability", "ClickHouse"],
    hiringFocus: ["Founding Full-Stack Engineer", "Systems Engineer"],
    whyWorkHere: "Deep systems craft and direct founder mentorship.",
    recentNewsHook: "Launched OpenTelemetry-native streaming control plane.",
    careersUrl: "https://last9.io/careers",
  },
  {
    id: "ultrahuman",
    name: "Ultrahuman",
    domain: "ultrahuman.com",
    website: "https://www.ultrahuman.com",
    tagline: "Metabolic health wearables and Ring AIR hardware platform",
    description:
      "Consumer wearable hardware and continuous biomarker tracking platform.",
    sector: "HealthTech / Consumer",
    stage: "Series B",
    city: "Bengaluru",
    teamSize: "201-500",
    foundedYear: 2019,
    fundingSummary: "$35M Series B",
    techStack: ["Swift", "Kotlin", "C++", "Embedded", "iOS", "Android"],
    hiringFocus: ["Firmware Engineer", "iOS Engineer"],
    whyWorkHere: "Rare India-built global consumer hardware & health product.",
    recentNewsHook: "Rolled out Ultrahuman Home and global Ring AIR expansion.",
    careersUrl: "https://www.ultrahuman.com/careers",
  },
];

const FOUNDERS: Founder[] = [
  {
    id: "vivek-raghavan",
    startupId: "sarvam-ai",
    name: "Vivek Raghavan",
    role: "Co-founder",
    location: "Bengaluru",
    education: ["IIT Delhi", "Carnegie Mellon University"],
    pastCompanies: ["AI4Bharat", "UIDAI"],
    skillsAndDomains: ["Voice AI", "LLMs", "PyTorch", "Digital Public Infrastructure"],
    publicInterests: ["Indian language models", "Open Source", "Voice AI"],
    bioSummary:
      "Co-founder of Sarvam AI building sovereign Indian language and voice models.",
    emailPattern: "first@domain",
    inferredEmail: "vivek@sarvam.ai",
    recentHook: "Spoke about open Indian-language voice models.",
  },
  {
    id: "shashank-kumar",
    startupId: "razorpay",
    name: "Shashank Kumar",
    role: "Co-founder & MD",
    location: "Bengaluru",
    education: ["IIT Roorkee"],
    pastCompanies: ["Microsoft", "Razorpay"],
    skillsAndDomains: ["Payments", "UPI", "Distributed Systems", "Go", "Fintech"],
    publicInterests: ["Fintech", "Payments Infrastructure", "Developer Experience"],
    bioSummary:
      "Co-founder of Razorpay and former Microsoft engineer focused on Indian payments rails.",
    emailPattern: "first@domain",
    inferredEmail: "shashank@razorpay.com",
    recentHook: "Shared architecture lessons from scaling UPI throughput.",
  },
  {
    id: "nishant-modak",
    startupId: "last9",
    name: "Nishant Modak",
    role: "Co-founder & CEO",
    location: "Pune",
    education: ["BITS Pilani"],
    pastCompanies: ["Postman", "Helpshift"],
    skillsAndDomains: ["Observability", "Developer Tools", "Distributed Systems", "Rust", "TypeScript"],
    publicInterests: ["Developer Tools", "Observability", "Open Source", "Reliability"],
    bioSummary:
      "Co-founder of Last9 building high-cardinality observability for engineering teams.",
    emailPattern: "first@domain",
    inferredEmail: "nishant@last9.io",
    recentHook: "Published post on OpenTelemetry cardinality pitfalls.",
  },
  {
    id: "mohit-kumar",
    startupId: "ultrahuman",
    name: "Mohit Kumar",
    role: "Founder & CEO",
    location: "Bengaluru",
    education: ["NIT Trichy"],
    pastCompanies: ["Runnr", "Zomato"],
    skillsAndDomains: ["Consumer Hardware", "Wearables", "Metabolic Health"],
    publicInterests: ["HealthTech", "Wearables", "Longevity"],
    bioSummary:
      "Founder of Ultrahuman building metabolic health wearables from India for the world.",
    emailPattern: "first@domain",
    inferredEmail: "mohit@ultrahuman.com",
    recentHook: "Shared Ring AIR supply chain and sensor accuracy updates.",
  },
];

describe("scoreFounderMatch", () => {
  it("awards full education boost on exact alma mater and distinguishes IIT peer network", () => {
    const aarav = SAMPLE_PROFILES[0].profile; // IIT Delhi, Voice AI, Next.js, PyTorch

    const exactMatch = scoreFounderMatch(aarav, STARTUPS[0], FOUNDERS[0]); // Vivek: IIT Delhi
    expect(exactMatch.breakdown.education).toBe(MATCH_MAX_WEIGHTS.education);
    expect(exactMatch.sharedFacts).toContain("Shared alma mater: IIT Delhi");
    expect(exactMatch.reasons.some((r) => r.label === "Shared Alma Mater")).toBe(
      true
    );

    const peerMatch = scoreFounderMatch(aarav, STARTUPS[1], FOUNDERS[1]); // Shashank: IIT Roorkee
    expect(peerMatch.breakdown.education).toBeLessThan(
      MATCH_MAX_WEIGHTS.education
    );
    expect(peerMatch.breakdown.education).toBeGreaterThan(0);
    expect(
      peerMatch.sharedFacts.some((f) => f.includes("Shared alma mater"))
    ).toBe(false);
    expect(
      peerMatch.reasons.some((r) => r.label === "IIT Alumni Network")
    ).toBe(true);
  });

  it("awards full company boost on exact shared past company and verifies sharedFacts", () => {
    const rohan = SAMPLE_PROFILES[2].profile; // BITS Pilani, Ex-Postman, DevTools, Rust, TS

    const match = scoreFounderMatch(rohan, STARTUPS[2], FOUNDERS[2]); // Nishant: BITS Pilani, Ex-Postman
    expect(match.breakdown.education).toBe(MATCH_MAX_WEIGHTS.education);
    expect(match.breakdown.company).toBe(MATCH_MAX_WEIGHTS.company);
    expect(match.sharedFacts).toContain("Shared alma mater: BITS Pilani");
    expect(match.sharedFacts).toContain("Both worked at Postman");
    expect(match.score).toBeGreaterThanOrEqual(80);
    expect(match.score).toBeLessThanOrEqual(100);
  });

  it("keeps score strictly within [0, 100] and breakdown equal to total score", () => {
    const blankProfile: UserProfile = {
      name: "New Builder",
      email: "",
      headline: "",
      location: "",
      education: [],
      pastCompanies: [],
      skills: [],
      interests: [],
      projects: [],
      targetRoles: [],
      targetStages: [],
      summary: "",
      extractedFacts: [],
    };

    for (const preset of [...SAMPLE_PROFILES.map((p) => p.profile), blankProfile]) {
      for (const founder of FOUNDERS) {
        const startup = STARTUPS.find((s) => s.id === founder.startupId)!;
        const result = scoreFounderMatch(preset, startup, founder);
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(100);
        const sum =
          result.breakdown.education +
          result.breakdown.company +
          result.breakdown.skills +
          result.breakdown.interests +
          result.breakdown.roleFit;
        expect(result.score).toBe(sum);

        // Reasons must be sorted descending by contribution
        for (let i = 1; i < result.reasons.length; i++) {
          expect(result.reasons[i - 1].scoreContribution).toBeGreaterThanOrEqual(
            result.reasons[i].scoreContribution
          );
        }
      }
    }
  });
});

describe("rankFounders", () => {
  it("ranks the strongest domain/alma-mater/company match #1 for each sample persona", () => {
    // Aarav (IIT Delhi, Voice AI / Next.js) -> Sarvam AI / Vivek Raghavan #1
    const aaravRanked = rankFounders(
      SAMPLE_PROFILES[0].profile,
      STARTUPS,
      FOUNDERS
    );
    expect(aaravRanked[0].founder.id).toBe("vivek-raghavan");
    expect(aaravRanked[aaravRanked.length - 1].founder.id).toBe("mohit-kumar");

    // Diya (Ex-Razorpay, Go/Kafka/UPI) -> Razorpay / Shashank Kumar #1
    const diyaRanked = rankFounders(
      SAMPLE_PROFILES[1].profile,
      STARTUPS,
      FOUNDERS
    );
    expect(diyaRanked[0].founder.id).toBe("shashank-kumar");
    expect(diyaRanked[0].match.sharedFacts).toContain("Both worked at Razorpay");

    // Rohan (BITS Pilani, Ex-Postman, Rust/Observability) -> Last9 / Nishant Modak #1
    const rohanRanked = rankFounders(
      SAMPLE_PROFILES[2].profile,
      STARTUPS,
      FOUNDERS
    );
    expect(rohanRanked[0].founder.id).toBe("nishant-modak");
  });

  it("supports sector, stage, city (including Bangalore/Bengaluru alias), and search filters", () => {
    const aarav = SAMPLE_PROFILES[0].profile;

    const fintechOnly = rankFounders(aarav, STARTUPS, FOUNDERS, {
      sector: "Fintech",
    });
    expect(fintechOnly).toHaveLength(1);
    expect(fintechOnly[0].startup.id).toBe("razorpay");

    const seedOnly = rankFounders(aarav, STARTUPS, FOUNDERS, {
      stage: "Seed",
    });
    expect(seedOnly).toHaveLength(1);
    expect(seedOnly[0].startup.id).toBe("last9");

    const bangaloreAlias = rankFounders(aarav, STARTUPS, FOUNDERS, {
      city: "Bangalore",
    });
    expect(bangaloreAlias).toHaveLength(3);
    expect(bangaloreAlias.every((r) => r.startup.city === "Bengaluru")).toBe(
      true
    );

    const searchQuery = rankFounders(aarav, STARTUPS, FOUNDERS, {
      search: "OpenTelemetry Rust",
    });
    expect(searchQuery).toHaveLength(1);
    expect(searchQuery[0].founder.id).toBe("nishant-modak");
  });

  it("is 100% deterministic across repeated invocations", () => {
    const first = rankFounders(SAMPLE_PROFILES[0].profile, STARTUPS, FOUNDERS);
    const second = rankFounders(SAMPLE_PROFILES[0].profile, STARTUPS, FOUNDERS);
    expect(first).toEqual(second);
  });
});
