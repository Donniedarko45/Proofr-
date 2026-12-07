import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as parseCvPost } from "@/app/api/parse-cv/route";
import { safePostJson } from "@/server/safe-http";
import {
  enhanceProfileWithLLM,
  extractProfileFromText,
  extractTextFromPdfBuffer,
} from "../cv-parser";
import { getSampleProfileById, SAMPLE_PROFILES } from "../sample-profiles";
import { UserProfileSchema } from "../types";

// LLM calls go through the SSRF-guarded client; tests stub its HTTP layer.
vi.mock("@/server/safe-http", () => ({ safePostJson: vi.fn() }));

/**
 * Build a minimal valid single-page PDF 1.4 buffer in memory with exact xref offsets.
 */
function createSyntheticPdf(lines: string[]): Uint8Array {
  const ops = lines
    .map((line, idx) => {
      const escaped = line.replace(/([()\\])/g, "\\$1");
      const y = 740 - idx * 16;
      return `BT /F1 11 Tf 54 ${y} Td (${escaped}) Tj ET`;
    })
    .join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(ops, "utf8")} >>\nstream\n${ops}\nendstream\nendobj\n`,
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

const RICH_INDIAN_RESUME = `
Priya Nair
Founding Full-Stack & AI Engineer | Bengaluru
priya.nair@iitb.ac.in | github.com/priyanair

SUMMARY
Full-stack product engineer shipping low-latency TypeScript apps, RAG workflows, and high-throughput payments systems. Looking for Seed or Series A Founding Engineer roles.

EDUCATION
Indian Institute of Technology Bombay (IIT Bombay) — B.Tech in Computer Science & Engineering, 2023

EXPERIENCE
Software Engineer at Razorpay
- Designed idempotent UPI webhook delivery pipelines in Go, Kafka, and PostgreSQL.
Backend Intern at Zepto
- Improved quick-commerce inventory API latency by 42% using Redis and Node.js.
Founding Engineer at NimbusFlow
- Shipped Next.js, TypeScript, and Tailwind CSS dashboard for 200+ developer teams.

PROJECTS
PulseDiff — Real-time PostgreSQL schema drift detector written in TypeScript and Go
VoiceMitra — Multilingual Voice AI assistant using Whisper, PyTorch, and WebRTC

SKILLS
TypeScript, JavaScript, Python, Go, React, Next.js, Node.js, PostgreSQL, Redis, Kafka, Docker, Kubernetes, PyTorch, RAG, LLMs, Tailwind CSS, AWS
`;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("extractTextFromPdfBuffer", () => {
  it("extracts readable text from a synthetic PDF buffer via unpdf", async () => {
    const bytes = createSyntheticPdf([
      "Kabir Verma",
      "kabir@example.com | Bengaluru",
      "BITS Pilani B.E. Computer Science",
      "Software Engineer at Swiggy",
      "Skills: TypeScript, Next.js, PostgreSQL, Redis",
    ]);

    const text = await extractTextFromPdfBuffer(bytes);
    expect(text).toContain("Kabir Verma");
    expect(text).toContain("BITS Pilani");
    expect(text).toContain("Swiggy");
    expect(text).toContain("TypeScript");
  });

  it("throws a clear error on empty or non-PDF buffers", async () => {
    await expect(extractTextFromPdfBuffer(new Uint8Array())).rejects.toThrow(
      /empty/i
    );
    await expect(
      extractTextFromPdfBuffer(new TextEncoder().encode("not a pdf file"))
    ).rejects.toThrow(/Invalid PDF/i);
  });
});

describe("extractProfileFromText", () => {
  it("extracts structured Indian builder profile with high accuracy", () => {
    const profile = extractProfileFromText(RICH_INDIAN_RESUME);

    expect(UserProfileSchema.safeParse(profile).success).toBe(true);
    expect(profile.name).toBe("Priya Nair");
    expect(profile.email).toBe("priya.nair@iitb.ac.in");
    expect(profile.location).toBe("Bengaluru");

    // Education with canonical IIT name + degree
    expect(profile.education.some((e) => e.includes("IIT Bombay"))).toBe(true);
    expect(profile.education.some((e) => e.includes("B.Tech CS"))).toBe(true);

    // Known + heuristic unlisted companies
    expect(profile.pastCompanies).toContain("Razorpay");
    expect(profile.pastCompanies).toContain("Zepto");
    expect(profile.pastCompanies).toContain("NimbusFlow");

    // Curated canonical skills without Java false positive from JavaScript
    expect(profile.skills).toEqual(
      expect.arrayContaining([
        "TypeScript",
        "JavaScript",
        "Python",
        "Go",
        "React",
        "Next.js",
        "Node.js",
        "PostgreSQL",
        "Redis",
        "Kafka",
        "PyTorch",
        "RAG",
        "LLMs",
        "Voice AI",
      ])
    );
    expect(profile.skills).not.toContain("Java");

    // Projects & interests & stages
    expect(profile.projects.length).toBeGreaterThanOrEqual(2);
    expect(profile.projects[0]).toContain("PulseDiff");
    expect(profile.interests).toEqual(
      expect.arrayContaining(["Fintech", "Applied AI", "Voice AI"])
    );
    expect(profile.targetStages).toEqual(
      expect.arrayContaining(["Seed", "Series A"])
    );
    expect(profile.targetRoles).toContain("Founding Engineer");
    expect(profile.extractedFacts.length).toBeGreaterThanOrEqual(4);
  });

  it("keeps wrapped bullet lines out of project titles and strips tech/link labels", () => {
    const resume = [
      "Kartik Test",
      "PROJECTS",
      "StreamLedger – Real-time event ledger for payments | Go, Kafka GitHub",
      "- Processes 50k events/sec with exactly-once delivery and",
      "sub-second latency.",
      "AegisStore – Self-Healing Distributed Object Storage | TypeScript, Fastify, PostgreSQL, Redis, React, Docker GitHub",
      "- Erasure-coded storage that repairs failed nodes automatically",
      "SKILLS",
      "TypeScript, React, Kubernetes",
    ].join("\n");

    const profile = extractProfileFromText(resume);

    expect(profile.projects).toContain("AegisStore — Self-Healing Distributed Object Storage");
    expect(profile.projects).toContain("StreamLedger — Real-time event ledger for payments");
    expect(profile.projects.some((p) => /^sub-second/i.test(p))).toBe(false);
    expect(profile.projects.some((p) => /GitHub$/.test(p))).toBe(false);
  });

  it("avoids false positives on Go and Java in ordinary English prose", () => {
    const profile = extractProfileFromText(`
      Ananya Joshi
      ananya@example.com
      I enjoy going to hackathons and building good JavaScript and React UIs.
      Owned Go-to-market launches and go-to-market analytics.
      IIIT Hyderabad B.Tech CSE.
    `);

    expect(profile.skills).toContain("JavaScript");
    expect(profile.skills).toContain("React");
    expect(profile.skills).not.toContain("Go");
    expect(profile.skills).not.toContain("Java");
    expect(profile.education.some((e) => e.includes("IIIT Hyderabad"))).toBe(
      true
    );
  });

  it("prevents false-positive companies, MIT License education, and non-stage keywords", () => {
    const resume = `
Karthik Subramanian
linkedin.com/in/karthiksub | github.com/karthiksub | karthik@example.org

OBJECTIVE
Seeking a Founding Engineer role at Razorpay, Zepto, or Sarvam AI (Series B focus).
Drove 3x revenue growth and managed database seed data migrations.

EDUCATION
B.Tech Computer Science, NIT Surathkal (2020 - 2024)

EXPERIENCE
Founding Engineer — Stealth AI Labs (2024 - Present)
- Built Next.js dashboards using Google Fonts on Apple Silicon.

PROJECTS
OpenTool — Contributed to MIT License CLI written in TypeScript
`;

    const profile = extractProfileFromText(resume);

    expect(profile.pastCompanies).toContain("Stealth AI Labs");
    expect(profile.pastCompanies).not.toContain("LinkedIn");
    expect(profile.pastCompanies).not.toContain("Razorpay");
    expect(profile.pastCompanies).not.toContain("Zepto");
    expect(profile.pastCompanies).not.toContain("Sarvam AI");
    expect(profile.pastCompanies).not.toContain("Google");
    expect(profile.pastCompanies).not.toContain("Apple");

    expect(profile.education.some((e) => e.includes("NIT Surathkal"))).toBe(true);
    expect(profile.education.some((e) => /\bMIT\b/.test(e))).toBe(false);

    expect(profile.targetStages).toEqual(["Series B"]);
  });

  it("extracts email from pipe-delimited PDF header and never sets headline to Education:", async () => {
    const pdfBytes = createSyntheticPdf([
      "Ananya Verma",
      "ananya.verma@example.org | Bengaluru, India | github.com/ananyav",
      "Education: B.Tech Computer Science, IIT Bombay (2022 - 2026)",
      "Experience: Backend Intern at Razorpay",
      "Skills: Python, TypeScript, PostgreSQL",
    ]);

    const extracted = await extractTextFromPdfBuffer(pdfBytes);
    const profile = extractProfileFromText(extracted, { email: "" });

    expect(profile.name).toBe("Ananya Verma");
    expect(profile.email).toBe("ananya.verma@example.org");
    expect(profile.headline).not.toMatch(/^Education:/i);
    expect(profile.education.some((e) => e.includes("IIT Bombay"))).toBe(true);
  });

  it("merges user overrides cleanly while preserving schema validity", () => {
    const profile = extractProfileFromText(RICH_INDIAN_RESUME, {
      location: "Mumbai",
      targetRoles: ["Product Engineer"],
      targetStages: ["Pre-seed", "Bootstrapped"],
      skills: ["Rust", "TypeScript"],
      interests: ["Local-First Software"],
    });

    expect(profile.location).toBe("Mumbai");
    expect(profile.targetRoles).toEqual(["Product Engineer"]);
    expect(profile.targetStages).toEqual(["Pre-seed", "Bootstrapped"]);
    expect(profile.skills[0]).toBe("Rust");
    expect(profile.skills).toContain("PostgreSQL");
    expect(profile.interests).toContain("Local-First Software");
    // No duplicates
    const lowerSkills = profile.skills.map((s) => s.toLowerCase());
    expect(new Set(lowerSkills).size).toBe(lowerSkills.length);
  });

  it("handles minimal or empty text safely without crashing", () => {
    const profile = extractProfileFromText("", { name: "Siddharth Rao" });
    expect(profile.name).toBe("Siddharth Rao");
    expect(profile.email).toBe("");
    expect(profile.targetStages.length).toBeGreaterThan(0);

    const fallback = extractProfileFromText("just some random notes");
    expect(fallback.name).toBe("Candidate");
  });
});

describe("enhanceProfileWithLLM", () => {
  it("returns baseProfile immediately when disabled or missing credentials", async () => {
    const base = extractProfileFromText(RICH_INDIAN_RESUME);
    const sameNone = await enhanceProfileWithLLM(RICH_INDIAN_RESUME, base, {
      provider: "none",
    });
    expect(sameNone).toEqual(base);

    const sameByokMissingKey = await enhanceProfileWithLLM(
      RICH_INDIAN_RESUME,
      base,
      {
        provider: "byok",
        baseUrl: "https://api.groq.com/openai/v1",
      }
    );
    expect(sameByokMissingKey).toEqual(base);
  });

  it("falls back seamlessly to baseProfile when Ollama/BYOK errors or times out", async () => {
    const base = extractProfileFromText(RICH_INDIAN_RESUME);
    vi.mocked(safePostJson).mockRejectedValueOnce(new Error("ECONNREFUSED"));

    const result = await enhanceProfileWithLLM(RICH_INDIAN_RESUME, base, {
      provider: "ollama",
      baseUrl: "http://localhost:11434",
      model: "llama3.2",
    });
    expect(result).toEqual(base);
  });

  it("merges valid grounded JSON returned by optional Ollama endpoint", async () => {
    const base = extractProfileFromText(RICH_INDIAN_RESUME);
    vi.mocked(safePostJson).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: {
        message: {
          content: JSON.stringify({
            headline: "Founding Full-Stack Engineer · IIT Bombay · Ex-Razorpay",
            skills: ["GraphQL"],
            extractedFacts: ["Cut Zepto inventory API latency by 42%"],
          }),
        },
      },
    });

    const enhanced = await enhanceProfileWithLLM(RICH_INDIAN_RESUME, base, {
      provider: "ollama",
      baseUrl: "http://localhost:11434",
      model: "llama3.2",
    });

    expect(enhanced.headline).toContain("Ex-Razorpay");
    expect(enhanced.skills).toContain("GraphQL");
    expect(enhanced.skills).toContain("TypeScript");
    expect(enhanced.extractedFacts).toContain(
      "Cut Zepto inventory API latency by 42%"
    );
  });
});

describe("Sample Indian Builder Personas", () => {
  it("provides 3 diverse, schema-valid sample personas", () => {
    expect(SAMPLE_PROFILES).toHaveLength(3);
    for (const preset of SAMPLE_PROFILES) {
      expect(UserProfileSchema.safeParse(preset.profile).success).toBe(true);
      expect(preset.profile.education.length).toBeGreaterThan(0);
      expect(preset.profile.pastCompanies.length).toBeGreaterThan(0);
      expect(preset.profile.skills.length).toBeGreaterThanOrEqual(8);
      expect(preset.profile.projects.length).toBeGreaterThanOrEqual(2);
      expect(getSampleProfileById(preset.id)?.name).toBe(preset.profile.name);
    }
  });
});

describe("POST /api/parse-cv", () => {
  it("parses JSON resume text with overrides", async () => {
    const req = new Request("http://localhost/api/parse-cv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawText: RICH_INDIAN_RESUME,
        overrides: { targetRoles: ["Founding Engineer"] },
      }),
    });

    const res = await parseCvPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.profile.name).toBe("Priya Nair");
    expect(data.profile.pastCompanies).toContain("Razorpay");
    expect(data.meta.source).toBe("text");
  });

  it("parses multipart/form-data PDF upload", async () => {
    const pdfBytes = createSyntheticPdf([
      "Vikram Mehta",
      "vikram@example.com | Pune",
      "NIT Trichy B.Tech Computer Science",
      "Backend Engineer at Postman",
      "Skills: TypeScript, Go, PostgreSQL, Docker",
    ]);

    const form = new FormData();
    const file = new File([new Uint8Array(pdfBytes)], "vikram-cv.pdf", {
      type: "application/pdf",
    });
    form.append("file", file);
    form.append(
      "answers",
      JSON.stringify({ targetStages: ["Seed", "Series A"] })
    );

    const req = new Request("http://localhost/api/parse-cv", {
      method: "POST",
      body: form,
    });

    const res = await parseCvPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.meta.source).toBe("pdf");
    expect(data.profile.name).toBe("Vikram Mehta");
    expect(data.profile.education.some((e: string) => e.includes("NIT Trichy"))).toBe(true);
    expect(data.profile.pastCompanies).toContain("Postman");
  });

  it("rejects unsupported file formats with 400", async () => {
    const form = new FormData();
    form.append(
      "file",
      new File(["binary"], "resume.exe", { type: "application/octet-stream" })
    );

    const req = new Request("http://localhost/api/parse-cv", {
      method: "POST",
      body: form,
    });

    const res = await parseCvPost(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.ok).toBe(false);
  });
});
