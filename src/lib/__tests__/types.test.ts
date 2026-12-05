import { extractText } from "unpdf";
import { describe, expect, it } from "vitest";
import {
  EmailDraftSchema,
  EmailToneSchema,
  EmailVerificationResultSchema,
  FounderSchema,
  MatchReasonSchema,
  MatchResultSchema,
  OutreachRecordSchema,
  OutreachStatusSchema,
  StartupSchema,
  UserProfileSchema,
} from "../types";
import {
  cn,
  countWords,
  formatMatchScore,
  getInitials,
  normalizeToken,
  uniqueStrings,
} from "../utils";

/**
 * Build a minimal valid single-page PDF 1.4 buffer in memory with exact xref offsets
 * so we can verify `unpdf` parses PDFs cleanly in the Node runtime without canvas/DOMMatrix errors.
 */
function createSamplePdfBytes(text: string): Uint8Array {
  const escaped = text.replace(/([()\\])/g, "\\$1");
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new Uint8Array(Buffer.from(pdf, "utf8"));
}

describe("Core Domain Zod Schemas", () => {
  it("validates UserProfile with full and minimal inputs", () => {
    const valid = UserProfileSchema.parse({
      name: "Kartikey Pandey",
      email: "kartik@example.com",
      headline: "Full-Stack Founding Engineer",
      location: "Bengaluru",
      education: ["IIT Delhi (B.Tech CS)"],
      pastCompanies: ["Razorpay"],
      skills: ["TypeScript", "Next.js", "PostgreSQL", "Node.js"],
      interests: ["Developer Tools", "Applied AI"],
      projects: ["Built local-first cold email workspace"],
      targetRoles: ["Founding Engineer", "Full-Stack Engineer"],
      targetStages: ["Seed", "Series A"],
      summary: "Builder focused on high-craft web systems.",
      extractedFacts: ["Shipped low-latency TypeScript pipelines"],
    });
    expect(valid.name).toBe("Kartikey Pandey");
    expect(valid.targetStages).toEqual(["Seed", "Series A"]);

    const minimal = UserProfileSchema.parse({ name: "Aarav" });
    expect(minimal.email).toBe("");
    expect(minimal.skills).toEqual([]);

    expect(() => UserProfileSchema.parse({ name: "" })).toThrow();
    expect(() =>
      UserProfileSchema.parse({ name: "Test", email: "not-an-email" })
    ).toThrow();
  });

  it("validates Startup and Founder records", () => {
    const startup = StartupSchema.parse({
      id: "sarvam-ai",
      name: "Sarvam AI",
      domain: "sarvam.ai",
      website: "https://www.sarvam.ai",
      tagline: "Full-stack generative AI for India",
      description: "Building sovereign voice and language models for India.",
      sector: "AI / Consumer AI",
      stage: "Series A",
      city: "Bengaluru",
      teamSize: "51-200",
      foundedYear: 2023,
      fundingSummary: "$41M Series A led by Lightspeed",
      techStack: ["Python", "PyTorch", "TypeScript", "Next.js"],
      hiringFocus: ["Founding Full-Stack Engineer", "ML Systems Engineer"],
      whyWorkHere: "High-density engineering team shipping India-scale voice AI.",
      recentNewsHook: "Launched Sarvam Agents for multilingual voice workflows.",
      careersUrl: "https://www.sarvam.ai/careers",
    });
    expect(startup.stage).toBe("Series A");

    const founder = FounderSchema.parse({
      id: "vivek-raghavan",
      startupId: startup.id,
      name: "Vivek Raghavan",
      role: "Co-founder",
      location: "Bengaluru",
      education: ["IIT Delhi", "Carnegie Mellon University"],
      pastCompanies: ["AI4Bharat", "UIDAI (Aadhaar)"],
      skillsAndDomains: ["Voice AI", "LLMs", "Digital Public Infrastructure"],
      publicInterests: ["Indian language models", "Open-source AI"],
      bioSummary:
        "Co-founder of Sarvam AI and formerly chief AI evangelist at AI4Bharat.",
      linkedinUrl: "https://www.linkedin.com/in/example",
      twitterHandle: "@example",
      emailPattern: "first@domain",
      inferredEmail: "vivek@sarvam.ai",
      recentHook: "Spoke about open Indian-language voice models.",
    });
    expect(founder.inferredEmail).toBe("vivek@sarvam.ai");
  });

  it("validates MatchReason, MatchResult, EmailDraft, OutreachRecord, and EmailVerificationResult", () => {
    const reason = MatchReasonSchema.parse({
      category: "education",
      label: "Shared Alma Mater",
      detail: "Both studied at IIT Delhi",
      scoreContribution: 22,
    });
    expect(reason.category).toBe("education");

    const match = MatchResultSchema.parse({
      founderId: "vivek-raghavan",
      startupId: "sarvam-ai",
      score: 86,
      breakdown: {
        education: 90,
        company: 60,
        skills: 88,
        interests: 85,
        roleFit: 92,
      },
      reasons: [reason],
      sharedFacts: ["IIT Delhi alumnus", "TypeScript & AI stack overlap"],
    });
    expect(match.score).toBe(86);

    expect(EmailToneSchema.parse("builder")).toBe("builder");
    expect(OutreachStatusSchema.parse("test_sent")).toBe("test_sent");

    const draft = EmailDraftSchema.parse({
      id: "draft-1",
      founderId: "vivek-raghavan",
      startupId: "sarvam-ai",
      subject: "IIT Delhi eng — Sarvam voice workflows",
      body: "Hi Vivek, saw your work on Sarvam Agents. Would love to help ship product.",
      tone: "alumni",
      wordCount: 14,
      groundedFacts: [
        { source: "user", fact: "IIT Delhi CS graduate" },
        { source: "founder", fact: "Launched Sarvam Agents" },
      ],
      qualityChecks: {
        hasSharedHook: true,
        concise: true,
        noBuzzwords: true,
        clearCta: true,
      },
      generatedBy: "local-engine",
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    });
    expect(draft.qualityChecks.concise).toBe(true);

    const outreach = OutreachRecordSchema.parse({
      id: "outreach-1",
      founderId: "vivek-raghavan",
      startupId: "sarvam-ai",
      draftId: draft.id,
      subject: draft.subject,
      body: draft.body,
      status: "test_sent",
      testRecipientEmail: "test@ethereal.email",
      previewUrl: "https://ethereal.email/message/example",
      sentAt: "2026-12-05T12:05:00.000Z",
      notes: "Sent via zero-config Ethereal inbox.",
      history: [
        {
          status: "drafted",
          timestamp: "2026-12-05T12:00:00.000Z",
          note: "Initial draft created",
        },
        {
          status: "test_sent",
          timestamp: "2026-12-05T12:05:00.000Z",
          note: "Test send verified",
        },
      ],
    });
    expect(outreach.history).toHaveLength(2);

    const verification = EmailVerificationResultSchema.parse({
      email: "vivek@sarvam.ai",
      domain: "sarvam.ai",
      pattern: "first@domain",
      syntaxValid: true,
      hasMx: true,
      mxRecords: ["aspmx.l.google.com"],
      hasSpf: true,
      hasDmarc: true,
      isCatchAllLikely: false,
      confidence: "high",
      status: "verified_mx",
      checkedAt: "2026-12-05T12:00:00.000Z",
      notes: "Google Workspace MX + SPF + DMARC present.",
    });
    expect(verification.status).toBe("verified_mx");
  });
});

describe("Utility helpers", () => {
  it("merges classes and formats values cleanly", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
    expect(countWords("Hello   world from Proofr")).toBe(4);
    expect(countWords("   ")).toBe(0);
    expect(formatMatchScore(87.6)).toBe("88%");
    expect(formatMatchScore(140)).toBe("100%");
    expect(getInitials("Kartikey Pandey")).toBe("KP");
    expect(normalizeToken("Next.js / TypeScript!")).toBe("next.js typescript");
    expect(uniqueStrings(["React", "react", " Node.js ", ""])).toEqual([
      "React",
      "Node.js",
    ]);
  });
});

describe("Local PDF parsing runtime check (unpdf)", () => {
  it("extracts text cleanly from a PDF buffer without canvas/DOMMatrix errors", async () => {
    const pdfBytes = createSamplePdfBytes(
      "Kartik IIT Delhi TypeScript Next.js Engineer"
    );
    const result = await extractText(pdfBytes, { mergePages: true });
    expect(result.totalPages).toBe(1);
    expect(result.text).toContain("Kartik");
    expect(result.text).toContain("IIT Delhi");
    expect(result.text).toContain("TypeScript");
  });
});
