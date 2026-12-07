import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as generateEmailPost } from "@/app/api/generate-email/route";
import dataset from "@/data/startups.json";
import { safePostJson } from "@/server/safe-http";
import {
  evaluateEmailQuality,
  generateGroundedEmail,
  hasCorporateBuzzwords,
} from "../email-generator";
import { scoreFounderMatch } from "../matcher";
import { SAMPLE_PROFILES } from "../sample-profiles";
import { getInitials, shortSchoolName } from "../utils";
import {
  EMAIL_TONES,
  EmailDraftSchema,
  type Founder,
  type Startup,
  type UserProfile,
} from "../types";

// LLM calls go through the SSRF-guarded client; tests stub its HTTP layer.
vi.mock("@/server/safe-http", () => ({ safePostJson: vi.fn() }));

const SARVAM: Startup = {
  id: "sarvam-ai",
  name: "Sarvam AI",
  domain: "sarvam.ai",
  website: "https://www.sarvam.ai",
  tagline: "Full-stack sovereign generative AI and voice models for India",
  description: "Building Indic voice and language models at scale.",
  sector: "AI / Consumer AI",
  stage: "Series A",
  city: "Bengaluru",
  teamSize: "51-200",
  foundedYear: 2023,
  fundingSummary: "$41M Series A led by Lightspeed",
  techStack: ["Python", "PyTorch", "TypeScript", "Next.js", "Voice AI", "WebRTC"],
  hiringFocus: ["Founding Full-Stack Engineer", "AI / ML Engineer"],
  whyWorkHere: "High-density engineering team shipping India-scale voice AI.",
  recentNewsHook: "Launched Sarvam Agents for multilingual voice workflows.",
  careersUrl: "https://www.sarvam.ai/careers",
};

const VIVEK: Founder = {
  id: "vivek-raghavan",
  startupId: "sarvam-ai",
  name: "Vivek Raghavan",
  role: "Co-founder",
  location: "Bengaluru",
  education: ["IIT Delhi", "Carnegie Mellon University"],
  pastCompanies: ["AI4Bharat", "UIDAI"],
  skillsAndDomains: ["Voice AI", "LLMs", "PyTorch"],
  publicInterests: ["Indian language models", "Open Source", "Voice AI"],
  bioSummary: "Co-founder of Sarvam AI and former AI4Bharat evangelist.",
  emailPattern: "first@domain",
  inferredEmail: "vivek@sarvam.ai",
  recentHook: "Spoke about open Indian-language voice models and Sarvam Agents.",
};

const LAST9: Startup = {
  id: "last9",
  name: "Last9",
  domain: "last9.io",
  website: "https://last9.io",
  tagline: "High-cardinality telemetry and observability platform",
  description: "Built for scaling OpenTelemetry and streaming telemetry.",
  sector: "DevTools / Infrastructure",
  stage: "Seed",
  city: "Pune",
  teamSize: "11-50",
  foundedYear: 2020,
  fundingSummary: "Backed by Peak XV Surge",
  techStack: ["Go", "Rust", "TypeScript", "React", "Observability"],
  hiringFocus: ["Founding Full-Stack Engineer"],
  whyWorkHere: "Deep systems craft.",
  recentNewsHook: "Shipped OpenTelemetry-native streaming control plane.",
};

const NISHANT: Founder = {
  id: "nishant-modak",
  startupId: "last9",
  name: "Nishant Modak",
  role: "Co-founder & CEO",
  location: "Pune",
  education: ["BITS Pilani"],
  pastCompanies: ["Helpshift"],
  skillsAndDomains: ["Observability", "Distributed Systems"],
  publicInterests: ["Developer Tools", "Open Source"],
  bioSummary: "Co-founder of Last9 building telemetry infrastructure.",
  emailPattern: "first@domain",
  inferredEmail: "nishant@last9.io",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("generateGroundedEmail (zero-key local engine)", () => {
  it("generates sharp, buzzword-free, grounded drafts across all 4 tones", async () => {
    const aarav = SAMPLE_PROFILES[0].profile; // IIT Delhi, Voice AI, VaaniStream
    const match = scoreFounderMatch(aarav, SARVAM, VIVEK);

    for (const tone of EMAIL_TONES) {
      const draft = await generateGroundedEmail({
        profile: aarav,
        startup: SARVAM,
        founder: VIVEK,
        match,
        tone,
      });

      expect(EmailDraftSchema.safeParse(draft).success).toBe(true);
      expect(draft.generatedBy).toBe("local-engine");
      expect(draft.qualityChecks.noBuzzwords).toBe(true);
      expect(draft.qualityChecks.hasSharedHook).toBe(true);
      expect(draft.qualityChecks.clearCta).toBe(true);
      expect(draft.qualityChecks.concise).toBe(true);
      expect(draft.groundedFacts.some((f) => f.source === "user")).toBe(true);
      expect(draft.groundedFacts.some((f) => f.source === "founder")).toBe(true);
      expect(draft.body).toContain("Vivek");
      expect(draft.body).toContain("VaaniStream");

      if (tone === "concise") {
        expect(draft.wordCount).toBeLessThanOrEqual(90);
      } else {
        expect(draft.wordCount).toBeGreaterThanOrEqual(60);
        expect(draft.wordCount).toBeLessThanOrEqual(140);
      }
    }
  });

  it("keeps hook sentences grammatical for -ing hooks, honorifics and acronyms", async () => {
    const aarav = SAMPLE_PROFILES[0].profile; // IIT Delhi
    const drVivek: Founder = {
      ...VIVEK,
      name: "Dr. Vivek Raghavan",
      recentHook: "Spearheading Sarvam's open Indic voice model releases.",
    };
    const match = scoreFounderMatch(aarav, SARVAM, drVivek);

    for (const tone of EMAIL_TONES) {
      const draft = await generateGroundedEmail({
        profile: aarav,
        startup: SARVAM,
        founder: drVivek,
        match,
        tone,
      });

      expect(draft.body).toMatch(/^Hi Vivek,/);
      expect(draft.body).toContain("you're spearheading Sarvam's open Indic voice model releases");
      // No "since you spearheading", "saw Sarvam AI spearheading", "a IIT", or lowercase subject
      expect(draft.body).not.toMatch(/\byou (?!re\b)[a-z-]+ing\b/);
      expect(draft.body).not.toMatch(/Sarvam AI spearheading/i);
      expect(draft.body).not.toMatch(/\ba (?:IIT|NIT|IIIT|ex-)/);
      expect(draft.subject[0]).toBe(draft.subject[0].toUpperCase());
    }
  });

  it("shortens school names and computes clean initials without punctuation", () => {
    expect(shortSchoolName("IIT Delhi (B.Tech CS)")).toBe("IIT Delhi");
    expect(
      shortSchoolName("University of Petroleum and Energy Studies (UPES) Dehradun, India")
    ).toBe("UPES");
    expect(shortSchoolName("NIT Surathkal, India")).toBe("NIT Surathkal");
    expect(shortSchoolName(undefined)).toBe("");

    expect(getInitials("Vikram Nair (Edited)")).toBe("VN");
    expect(getInitials("Dr. Vivek Raghavan")).toBe("VR");
    expect(getInitials("(Test) Jane Doe")).toBe("JD");
    expect(getInitials("Aarav")).toBe("AA");
  });

  it("avoids sparse-profile stutters, nested parens, false Title Case, and aligns subject/body credentials", async () => {
    const sparseProfile: UserProfile = {
      name: "Kiran Patel",
      email: "",
      headline: "",
      location: "Bengaluru",
      education: [],
      pastCompanies: [],
      skills: ["TypeScript"],
      interests: [],
      projects: [],
      targetRoles: ["Full-Stack Engineer"],
      targetStages: ["Seed"],
      summary: "",
      extractedFacts: [],
    };
    const sparseMatch = scoreFounderMatch(sparseProfile, SARVAM, VIVEK);

    for (const tone of EMAIL_TONES) {
      const draft = await generateGroundedEmail({
        profile: sparseProfile,
        startup: SARVAM,
        founder: VIVEK,
        match: sparseMatch,
        tone,
      });
      expect(draft.body).not.toContain("(Engineer)");
      expect(draft.body).not.toContain("(Full-Stack Engineer)");
      expect(draft.body).toContain("\n\n");
      expect(draft.qualityChecks.concise).toBe(true);
    }

    // Subject & body credential alignment: Diya (Ex-Razorpay, Ex-Flipkart) -> Lalit Keshre (Ex-Flipkart)
    const startups = dataset.startups as Startup[];
    const founders = dataset.founders as Founder[];
    const groww = startups.find((s) => s.id === "groww")!;
    const lalit = founders.find((f) => f.id === "lalit-keshre")!;
    const diya = SAMPLE_PROFILES[1].profile;
    const growwMatch = scoreFounderMatch(diya, groww, lalit);
    const conciseDraft = await generateGroundedEmail({
      profile: diya,
      startup: groww,
      founder: lalit,
      match: growwMatch,
      tone: "concise",
    });
    expect(conciseDraft.subject).toContain("Ex-Flipkart");
    expect(conciseDraft.body).toContain("ex-Flipkart");

    // Nested parens & false Title Case cleanup on Rohan's SpecDiff project
    const rohan = SAMPLE_PROFILES[2].profile;
    const last9Match = scoreFounderMatch(rohan, LAST9, NISHANT);
    const rohanDraft = await generateGroundedEmail({
      profile: rohan,
      startup: LAST9,
      founder: NISHANT,
      match: last9Match,
      tone: "builder",
    });
    expect(rohanDraft.body).not.toMatch(/\([^)]*\(/); // no nested parens
    expect(rohanDraft.body).not.toContain("SpecDiff (Zero-config");

    // Prukalpa Sankar grammar check: no 3rd-person "writes ... in her" after "you"
    const atlan = startups.find((s) => s.id === "atlan")!;
    const prukalpa = founders.find((f) => f.id === "prukalpa-sankar")!;
    const prukalpaDraft = await generateGroundedEmail({
      profile: SAMPLE_PROFILES[0].profile,
      startup: atlan,
      founder: prukalpa,
      match: scoreFounderMatch(SAMPLE_PROFILES[0].profile, atlan, prukalpa),
      tone: "product-hook",
    });
    expect(prukalpaDraft.body).not.toMatch(/\bwrites\b.*\bher\b/i);
  });

  it("sweeps all 62 founders for clean product-hook subjects and zero phantom groundedFacts across all 4 tones", async () => {
    const startups = dataset.startups as Startup[];
    const founders = dataset.founders as Founder[];
    const startupById = new Map(startups.map((s) => [s.id, s]));
    const aarav = SAMPLE_PROFILES[0].profile;

    const danglingEndings = /\b(?:led|of|up|enabling|highlighting|closed|listing|series|for|from|with|into|across|as|the|an|and|or)$/i;

    for (const founder of founders) {
      const startup = startupById.get(founder.startupId)!;
      const match = scoreFounderMatch(aarav, startup, founder);

      for (const tone of EMAIL_TONES) {
        const draft = await generateGroundedEmail({
          profile: aarav,
          startup,
          founder,
          match,
          tone,
        });

        expect(draft.body, `${founder.id}/${tone}`).toContain("\n\n");

        if (tone === "product-hook") {
          const openParens = (draft.subject.match(/\(/g) ?? []).length;
          const closeParens = (draft.subject.match(/\)/g) ?? []).length;
          expect(openParens, `${founder.id}: ${draft.subject}`).toBe(closeParens);
          expect(draft.subject, `${founder.id}: ${draft.subject}`).not.toMatch(danglingEndings);
          expect(draft.subject, `${founder.id}: ${draft.subject}`).not.toMatch(
            new RegExp(`^${startup.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s+\\w+\\s+${startup.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}'s`, "i")
          );
        }

        // Verify ZERO phantom groundedFacts: every listed company/education/skill must appear in subject or body
        const fullLower = `${draft.subject}\n${draft.body}`.toLowerCase();
        for (const gf of draft.groundedFacts) {
          if (gf.fact.startsWith("Prior company: ")) {
            const company = gf.fact.slice("Prior company: ".length).trim().toLowerCase();
            expect(fullLower, `Phantom company fact on ${founder.id}/${tone}: ${gf.fact}`).toContain(company);
          }
          if (gf.fact.startsWith("Education: ")) {
            const school = shortSchoolName(gf.fact.slice("Education: ".length)).toLowerCase();
            expect(fullLower, `Phantom education fact on ${founder.id}/${tone}: ${gf.fact}`).toContain(school);
          }
          if (gf.fact.startsWith("Skills: ")) {
            for (const skill of gf.fact.slice("Skills: ".length).split(",").map((s) => s.trim())) {
              expect(fullLower, `Phantom skill fact on ${founder.id}/${tone}: ${skill}`).toContain(skill.toLowerCase());
            }
          }
        }
      }
    }
  });

  it("never hallucinates a shared alma mater in alumni tone when colleges differ", async () => {
    const diya = SAMPLE_PROFILES[1].profile; // NIT Surathkal, Ex-Razorpay
    const match = scoreFounderMatch(diya, LAST9, NISHANT); // BITS Pilani, Ex-Helpshift

    const draft = await generateGroundedEmail({
      profile: diya,
      startup: LAST9,
      founder: NISHANT,
      match,
      tone: "alumni",
      customNote: "Available to start in Bengaluru or remote next month",
    });

    expect(draft.body.toLowerCase()).not.toContain("fellow bits pilani");
    expect(draft.body.toLowerCase()).not.toContain("fellow nit surathkal");
    expect(draft.body).toContain("Available to start in Bengaluru or remote next month.");
    expect(draft.qualityChecks.noBuzzwords).toBe(true);
  });

  it("detects corporate buzzwords cleanly in quality evaluator", () => {
    expect(
      hasCorporateBuzzwords("I hope this email finds you well! Let's create synergy.")
    ).toBe(true);
    expect(
      hasCorporateBuzzwords("Hi Vivek, saw your work on Sarvam Agents. Open to a 15-min chat?")
    ).toBe(false);

    const aarav = SAMPLE_PROFILES[0].profile;
    const match = scoreFounderMatch(aarav, SARVAM, VIVEK);
    const checks = evaluateEmailQuality(
      "Re: Sarvam",
      "I hope this email finds you well. I am a passionate rockstar ninja.",
      match,
      "builder",
      VIVEK,
      SARVAM
    );
    expect(checks.noBuzzwords).toBe(false);
    expect(checks.clearCta).toBe(false);

    // Merely mentioning startup.name with zero shared facts or hook tokens must NOT pass hasSharedHook
    const emptyMatch = { ...match, sharedFacts: [] };
    const genericChecks = evaluateEmailQuality(
      "Hello Sarvam AI",
      "Hi Vivek, I really admire Sarvam AI and would love to join your team. Can we chat?",
      emptyMatch,
      "builder",
      VIVEK,
      SARVAM
    );
    expect(genericChecks.hasSharedHook).toBe(false);
  });

  it("supports optional Ollama/BYOK upgrade and rejects hallucinated buzzword outputs", async () => {
    const aarav = SAMPLE_PROFILES[0].profile;
    const match = scoreFounderMatch(aarav, SARVAM, VIVEK);

    // 1. Clean Ollama draft accepted
    vi.mocked(safePostJson).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: {
          message: {
            content: JSON.stringify({
              subject: "IIT Delhi · VaaniStream -> Sarvam AI",
              body: "Hi Vivek,\n\nFellow IIT Delhi builder here — followed your recent talk on Indian-language voice models and Sarvam Agents. I recently built VaaniStream, a sub-300ms Hindi/English WebRTC voice agent in Next.js, Python, and Whisper, after interning at Microsoft Research. Would love to contribute as a Founding Full-Stack Engineer on Sarvam's voice product stack. Open to a quick 15-min chat this week?\n\nBest,\nAarav",
            }),
          },
      },
    });

    const ollamaDraft = await generateGroundedEmail({
      profile: aarav,
      startup: SARVAM,
      founder: VIVEK,
      match,
      tone: "alumni",
      llmConfig: { provider: "ollama", model: "llama3.2" },
    });
    expect(ollamaDraft.generatedBy).toBe("ollama");
    expect(ollamaDraft.subject).toBe("IIT Delhi · VaaniStream -> Sarvam AI");

    // 2. Buzzword-filled or placeholder LLM draft rejected -> falls back to local-engine
    vi.mocked(safePostJson).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: {
          message: {
            content: JSON.stringify({
              subject: "Synergy at Sarvam",
              body: "Dear Sir, I hope this email finds you well! I am a passionate rockstar looking to hit the ground running at [Company Name].",
            }),
          },
      },
    });

    const fallbackDraft = await generateGroundedEmail({
      profile: aarav,
      startup: SARVAM,
      founder: VIVEK,
      match,
      tone: "builder",
      llmConfig: { provider: "ollama", model: "llama3.2" },
    });
    expect(fallbackDraft.generatedBy).toBe("local-engine");
    expect(fallbackDraft.qualityChecks.noBuzzwords).toBe(true);
  });
});

describe("POST /api/generate-email", () => {
  it("auto-computes match when omitted and returns a validated EmailDraft", async () => {
    const req = new Request("http://localhost/api/generate-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profile: SAMPLE_PROFILES[0].profile,
        startup: SARVAM,
        founder: VIVEK,
        tone: "product-hook",
      }),
    });

    const res = await generateEmailPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(EmailDraftSchema.safeParse(data.draft).success).toBe(true);
    expect(data.draft.tone).toBe("product-hook");
    expect(data.draft.qualityChecks.noBuzzwords).toBe(true);
  });

  it("returns 400 for invalid payloads", async () => {
    const req = new Request("http://localhost/api/generate-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tone: "invalid-tone" }),
    });

    const res = await generateEmailPost(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.ok).toBe(false);
  });
});
