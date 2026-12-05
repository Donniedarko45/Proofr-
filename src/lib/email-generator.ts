import crypto from "node:crypto";
import { z } from "zod";
import { type LlmConfig, LlmConfigSchema } from "./cv-parser";
import {
  type EmailDraft,
  EmailDraftSchema,
  type EmailGenerator,
  type EmailQualityChecks,
  type EmailTone,
  type Founder,
  type GroundedFact,
  type MatchResult,
  type Startup,
  type UserProfile,
} from "./types";
import { countWords, normalizeToken, uniqueStrings } from "./utils";

// ---------------------------------------------------------------------------
// Input Types & Anti-Fluff Quality Rules
// ---------------------------------------------------------------------------

export interface GenerateEmailInput {
  profile: UserProfile;
  startup: Startup;
  founder: Founder;
  match: MatchResult;
  tone: EmailTone;
  customNote?: string;
  llmConfig?: LlmConfig;
}

const BUZZWORD_REGEXES: RegExp[] = [
  /hope this (?:email|message|note) finds you well/i,
  /\bsynergy\b/i,
  /\bpassionate\b/i,
  /\brockstar\b/i,
  /\bninja\b/i,
  /\bguru\b/i,
  /\bhit the ground running\b/i,
  /\bthought leader\b/i,
  /\bcircle back\b/i,
  /\bleverage my (?:skills|experience)\b/i,
  /\besteemed (?:organization|company)\b/i,
  /\bto whom it may concern\b/i,
  /\bdear sir\b/i,
  /\bdynamic team\b/i,
  /\bvalue[- ]add\b/i,
  /\bgame[- ]changer\b/i,
  /\bdisruptive\b/i,
  /\bplease find attached\b/i,
  /\bi am writing to express my interest\b/i,
];

const PLACEHOLDER_REGEX = /\[(?:your|insert|company|founder|name|project)[^\]]*\]/i;

const CTA_REGEX =
  /(?:\?|\b(?:10|15)[- ]min\b|\bchat\b|\bcall\b|\bdemo\b|\bcoffee\b|\bconnect\b|\bshare a quick\b|\bsend over\b)/i;

export function hasCorporateBuzzwords(text: string): boolean {
  return BUZZWORD_REGEXES.some((re) => re.test(text));
}

export function evaluateEmailQuality(
  subject: string,
  body: string,
  match: MatchResult,
  tone: EmailTone,
  founder?: Founder,
  startup?: Startup
): EmailQualityChecks {
  const combined = `${subject}\n${body}`;
  const lower = combined.toLowerCase();
  const words = countWords(body);

  // Check whether the draft references at least one shared fact or founder/startup hook
  let hasSharedHook = false;

  for (const fact of match.sharedFacts) {
    const tokens = normalizeToken(fact)
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !["both", "shared", "worked", "alma", "mater", "stack", "domain", "interest", "stage", "role", "same"].includes(t));
    if (tokens.some((t) => lower.includes(t))) {
      hasSharedHook = true;
      break;
    }
  }

  if (!hasSharedHook && (founder?.recentHook || startup?.recentNewsHook)) {
    const hookText = `${founder?.recentHook ?? ""} ${startup?.recentNewsHook ?? ""}`;
    const hookTokens = normalizeToken(hookText)
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    const hitCount = hookTokens.filter((t) => lower.includes(t)).length;
    if (hitCount >= 2) hasSharedHook = true;
  }

  if (!hasSharedHook && startup) {
    hasSharedHook = lower.includes(startup.name.toLowerCase());
  }

  const concise =
    tone === "concise" ? words >= 40 && words <= 95 : words >= 55 && words <= 145;

  const noBuzzwords = !hasCorporateBuzzwords(combined);
  const clearCta = CTA_REGEX.test(body);

  return {
    hasSharedHook,
    concise,
    noBuzzwords,
    clearCta,
  };
}

// ---------------------------------------------------------------------------
// Fact Selection Helpers (Zero Hallucination)
// ---------------------------------------------------------------------------

function firstName(fullName: string): string {
  const part = fullName.trim().split(/\s+/)[0];
  return part || "there";
}

function stripTrailingPeriod(text: string): string {
  return text.trim().replace(/[.!?]+$/, "");
}

function lowerFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  // Preserve acronyms (e.g., "AI", "UPI", "IIT", "LLM", "OpenTelemetry")
  if (/^[A-Z]{2,}/.test(trimmed) || /^[A-Z][a-z]+[A-Z]/.test(trimmed)) {
    return trimmed;
  }
  return trimmed[0].toLowerCase() + trimmed.slice(1);
}

function extractSharedAlmaMater(match: MatchResult): string | null {
  const hit = match.sharedFacts.find((f) =>
    f.toLowerCase().startsWith("shared alma mater:")
  );
  return hit ? hit.replace(/^shared alma mater:\s*/i, "").trim() : null;
}

function extractSharedCompany(match: MatchResult): string | null {
  const hit = match.sharedFacts.find((f) =>
    f.toLowerCase().startsWith("both worked at ")
  );
  return hit ? hit.replace(/^both worked at\s+/i, "").trim() : null;
}

function extractSharedStack(match: MatchResult): string[] {
  const hit = match.sharedFacts.find((f) =>
    f.toLowerCase().startsWith("shared stack & domain:")
  );
  if (!hit) return [];
  return hit
    .replace(/^shared stack & domain:\s*/i, "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function selectBestProject(
  profile: UserProfile,
  startup: Startup,
  founder: Founder
): string | null {
  if (profile.projects.length === 0) return null;

  const targetContext = normalizeToken(
    [
      ...startup.techStack,
      ...founder.skillsAndDomains,
      startup.sector,
      startup.tagline,
      startup.recentNewsHook,
      founder.recentHook ?? "",
    ].join(" ")
  );

  let best = profile.projects[0];
  let bestScore = -1;

  for (const project of profile.projects) {
    const tokens = normalizeToken(project)
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const overlap = tokens.filter((t) => targetContext.includes(t)).length;
    if (overlap > bestScore) {
      bestScore = overlap;
      best = project;
    }
  }

  return best;
}

function formatProjectPhrase(rawProject: string): string {
  const cleaned = stripTrailingPeriod(rawProject);
  // Turn "Title — description" into natural prose: "Title (description)"
  const dashSplit = cleaned.split(/\s*[—–]\s*/);
  if (dashSplit.length >= 2 && dashSplit[0].length <= 40) {
    const title = dashSplit[0].trim();
    const desc = dashSplit.slice(1).join(" — ").trim();
    return `${title} (${lowerFirst(truncateWords(desc, 14))})`;
  }
  return lowerFirst(truncateWords(cleaned, 18));
}

function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return words.slice(0, maxWords).join(" ").replace(/[,;:-]+$/, "");
}

function pickShortCredential(profile: UserProfile): string {
  const company = profile.pastCompanies[0];
  const edu = profile.education[0]?.replace(/\s*\([^)]+\)$/, "").trim();
  if (company && edu) return `ex-${company} / ${edu}`;
  if (company) return `ex-${company}`;
  if (edu) return edu;
  if (profile.targetRoles[0]) return profile.targetRoles[0];
  return "Engineer";
}

function pickTargetRole(profile: UserProfile, startup: Startup): string {
  if (profile.targetRoles[0]) return profile.targetRoles[0];
  if (startup.hiringFocus[0]) return startup.hiringFocus[0];
  return "Founding Engineer";
}

function pickConcreteHook(founder: Founder, startup: Startup): string {
  if (founder.recentHook && founder.recentHook.trim().length >= 12) {
    return stripTrailingPeriod(founder.recentHook);
  }
  return stripTrailingPeriod(startup.recentNewsHook);
}

// ---------------------------------------------------------------------------
// Deterministic Zero-Key Grounded Email Composer
// ---------------------------------------------------------------------------

function composeLocalEmail(input: GenerateEmailInput): {
  subject: string;
  body: string;
  groundedFacts: GroundedFact[];
} {
  const { profile, startup, founder, match, tone, customNote } = input;

  const founderFirst = firstName(founder.name);
  const userFirst = firstName(profile.name);
  const sharedCollege = extractSharedAlmaMater(match);
  const sharedCompany = extractSharedCompany(match);
  const sharedStack = extractSharedStack(match);
  const bestProject = selectBestProject(profile, startup, founder);
  const shortCred = pickShortCredential(profile);
  const targetRole = pickTargetRole(profile, startup);
  const hook = pickConcreteHook(founder, startup);
  const cleanCustomNote = customNote?.trim()
    ? `${stripTrailingPeriod(customNote.trim())}.`
    : "";

  const stackList =
    sharedStack.length > 0
      ? sharedStack.slice(0, 3)
      : profile.skills.slice(0, 3);
  const stackText = stackList.join(", ");

  const userEduShort = profile.education[0]
    ?.replace(/\s*\([^)]+\)$/, "")
    .trim();
  const userCompany = profile.pastCompanies[0];

  const groundedFacts: GroundedFact[] = [];
  const addFact = (source: "user" | "founder", fact: string) => {
    const cleaned = fact.trim();
    if (!cleaned) return;
    if (
      !groundedFacts.some(
        (f) => f.source === source && f.fact.toLowerCase() === cleaned.toLowerCase()
      )
    ) {
      groundedFacts.push({ source, fact: cleaned });
    }
  };

  if (sharedCollege) {
    addFact("user", `Education: ${profile.education[0] ?? sharedCollege}`);
    addFact("founder", `Founder alma mater: ${sharedCollege}`);
  } else if (userEduShort) {
    addFact("user", `Education: ${profile.education[0]}`);
  }

  if (sharedCompany) {
    addFact("user", `Prior company: ${sharedCompany}`);
    addFact("founder", `Founder prior company: ${sharedCompany}`);
  } else if (userCompany) {
    addFact("user", `Prior company: ${userCompany}`);
  }

  if (bestProject) {
    addFact("user", `Project: ${bestProject}`);
  }
  if (stackList.length > 0) {
    addFact("user", `Skills: ${stackList.join(", ")}`);
  }

  addFact("founder", `${startup.name} hook: ${hook}`);
  if (startup.hiringFocus[0]) {
    addFact("founder", `Hiring focus: ${startup.hiringFocus.slice(0, 2).join(", ")}`);
  }

  let subject = "";
  const paragraphs: string[] = [];

  if (tone === "alumni") {
    if (sharedCollege && sharedCompany) {
      subject = `${sharedCollege} + ex-${sharedCompany} -> ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, fellow ${sharedCollege} alum (and ex-${sharedCompany}) here — have been following ${startup.name} closely, especially since you ${lowerFirst(hook)}.`
      );
    } else if (sharedCollege) {
      subject = `Fellow ${sharedCollege} builder -> ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, fellow ${sharedCollege} alum here — been following ${startup.name}'s work (${lowerFirst(stripTrailingPeriod(startup.tagline))}) and saw that you ${lowerFirst(hook)}.`
      );
    } else if (sharedCompany) {
      subject = `Ex-${sharedCompany} engineer -> ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, fellow ex-${sharedCompany} builder here — been tracking ${startup.name} closely and noticed you ${lowerFirst(hook)}.`
      );
    } else {
      subject = `${shortCred} -> ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, I'm a ${targetRole} (${shortCred}) who has been following ${startup.name} since you ${lowerFirst(hook)}.`
      );
    }

    const proofLine = bestProject
      ? `Recently I built ${formatProjectPhrase(bestProject)}${stackText ? ` using ${stackText}` : ""}.`
      : userCompany
        ? `Previously I worked on ${stackText || "production systems"} at ${userCompany}.`
        : `My core stack is ${stackText || "full-stack web & backend engineering"}.`;

    paragraphs.push(
      `${proofLine} ${startup.hiringFocus[0] ? `Would love to contribute as a ${startup.hiringFocus[0]} on your team.` : `Would love to help ship core product at ${startup.name}.`}`
    );

    if (cleanCustomNote) paragraphs.push(cleanCustomNote);

    paragraphs.push(
      `Open to a quick 15-min chat next week? Happy to send over a short walkthrough of my work.\n\nBest,\n${userFirst}`
    );
  } else if (tone === "product-hook") {
    const hookTopic = truncateWords(stripTrailingPeriod(hook), 6);
    subject = `${startup.name}: ${hookTopic}`;

    paragraphs.push(
      `Hi ${founderFirst}, saw the update that ${startup.name} ${lowerFirst(hook)} — sharp move given how ${lowerFirst(stripTrailingPeriod(startup.tagline))} is evolving.`
    );

    const sharedAnchor = sharedCollege
      ? `As a fellow ${sharedCollege} builder`
      : sharedCompany
        ? `Coming from ${sharedCompany}`
        : `I'm a ${targetRole} (${shortCred})`;

    const proofClause = bestProject
      ? `who recently shipped ${formatProjectPhrase(bestProject)}`
      : stackText
        ? `working deeply with ${stackText}`
        : `focused on 0-to-1 product engineering`;

    paragraphs.push(
      `${sharedAnchor} ${proofClause}, this problem space sits right where I do my best work.${stackText && bestProject ? ` I ship daily in ${stackText}.` : ""}`
    );

    if (cleanCustomNote) paragraphs.push(cleanCustomNote);

    paragraphs.push(
      `If you're adding a ${targetRole} to push this roadmap faster, worth a quick 15-min call this week?\n\nBest,\n${userFirst}`
    );
  } else if (tone === "concise") {
    subject = `${shortCred} · ${startup.name}`;

    const leadHook = sharedCollege
      ? `Fellow ${sharedCollege} builder here`
      : sharedCompany
        ? `Ex-${sharedCompany} builder here`
        : `${shortCred} here`;

    paragraphs.push(
      `Hi ${founderFirst}, ${lowerFirst(leadHook)} — saw ${startup.name} ${lowerFirst(hook)}.`
    );

    const compactProof = bestProject
      ? `Recently built ${formatProjectPhrase(bestProject)}${stackText ? ` (${stackText})` : ""}.`
      : `Core stack: ${stackText || "TypeScript & backend systems"}${userCompany ? ` (previously at ${userCompany})` : ""}.`;

    paragraphs.push(
      `${compactProof}${cleanCustomNote ? ` ${cleanCustomNote}` : ""}`
    );

    paragraphs.push(
      `Looking for a ${targetRole} role — open to a quick 10-min chat this week?\n\n— ${userFirst}`
    );
  } else {
    // Default: "builder" (direct founding-engineer builder note)
    const stackBadge = stackList.slice(0, 2).join(" / ");
    subject = stackBadge
      ? `${targetRole} (${stackBadge}) -> ${startup.name}`
      : `${targetRole} -> ${startup.name}`;

    const openerConnection = sharedCollege
      ? `Fellow ${sharedCollege} builder here —`
      : sharedCompany
        ? `Ex-${sharedCompany} engineer here —`
        : "";

    paragraphs.push(
      `Hi ${founderFirst}, ${openerConnection ? `${openerConnection} ` : ""}I've been following ${startup.name}'s work on ${lowerFirst(stripTrailingPeriod(startup.tagline))}, especially since you ${lowerFirst(hook)}.`
    );

    const backgroundParts: string[] = [];
    if (userCompany && userEduShort && !sharedCompany && !sharedCollege) {
      backgroundParts.push(`I'm a ${userEduShort} grad who previously built at ${userCompany}`);
    } else if (userCompany && !sharedCompany) {
      backgroundParts.push(`I previously built production systems at ${userCompany}`);
    } else if (userEduShort && !sharedCollege) {
      backgroundParts.push(`I'm a ${userEduShort} builder`);
    } else {
      backgroundParts.push(`I'm a ${targetRole}`);
    }

    const projectClause = bestProject
      ? ` and recently shipped ${formatProjectPhrase(bestProject)}`
      : "";
    const stackClause = stackText
      ? ` My day-to-day stack (${stackText}) maps directly to ${startup.name}'s stack.`
      : "";

    paragraphs.push(
      `${backgroundParts.join("")}${projectClause}.${stackClause}`
    );

    if (cleanCustomNote) paragraphs.push(cleanCustomNote);

    paragraphs.push(
      `Would love to share a quick demo and hear what you're hiring for${startup.hiringFocus[0] ? ` around ${startup.hiringFocus[0]}` : ""}. Free for a 15-min call this week?\n\nBest,\n${userFirst}`
    );
  }

  const body = paragraphs
    .join("\n\n")
    .replace(/\.\./g, ".")
    .replace(/\s+\n/g, "\n")
    .trim();

  return { subject: subject.trim(), body, groundedFacts };
}

// ---------------------------------------------------------------------------
// Optional Local Ollama / BYOK LLM Upgrade (Strict Anti-Hallucination)
// ---------------------------------------------------------------------------

const LlmDraftPayloadSchema = z.object({
  subject: z.string().trim().min(3).max(140),
  body: z.string().trim().min(40).max(2000),
});

function parseJsonPayload(raw: string): Record<string, unknown> | null {
  const unfenced = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed = JSON.parse(unfenced);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const first = unfenced.indexOf("{");
    const last = unfenced.lastIndexOf("}");
    if (first !== -1 && last > first) {
      try {
        const parsed = JSON.parse(unfenced.slice(first, last + 1));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function tryLlmEmailUpgrade(
  input: GenerateEmailInput,
  localDraft: { subject: string; body: string; groundedFacts: GroundedFact[] }
): Promise<{
  subject: string;
  body: string;
  generatedBy: EmailGenerator;
} | null> {
  const { llmConfig, tone, profile, startup, founder, match, customNote } = input;
  if (!llmConfig || llmConfig.provider === "none") return null;

  const parsedConfig = LlmConfigSchema.safeParse(llmConfig);
  if (!parsedConfig.success) return null;
  const config = parsedConfig.data;
  const timeoutMs = config.timeoutMs ?? 10000;

  const wordRange = tone === "concise" ? "55 to 85 words" : "75 to 125 words";
  const systemPrompt = [
    "You write concise, high-signal cold emails from a software builder to an Indian startup founder.",
    "STRICT ANTI-HALLUCINATION RULES:",
    "1. Use ONLY facts provided in the JSON context. NEVER invent metrics, shared colleges, prior companies, or projects.",
    "2. Zero corporate fluff or clichés (NEVER use 'hope this email finds you well', 'synergy', 'passionate', 'rockstar', 'hit the ground running').",
    `3. Body length MUST be ${wordRange}. Include a clear, low-friction CTA.`,
    "4. Return ONLY valid JSON: {\"subject\": \"...\", \"body\": \"...\"}.",
  ].join("\n");

  const contextPayload = {
    tone,
    candidate: {
      name: profile.name,
      education: profile.education,
      pastCompanies: profile.pastCompanies,
      skills: profile.skills.slice(0, 8),
      projects: profile.projects.slice(0, 2),
      targetRoles: profile.targetRoles,
    },
    founder: {
      name: founder.name,
      role: founder.role,
      recentHook: founder.recentHook,
      education: founder.education,
      pastCompanies: founder.pastCompanies,
    },
    startup: {
      name: startup.name,
      tagline: startup.tagline,
      recentNewsHook: startup.recentNewsHook,
      hiringFocus: startup.hiringFocus,
      techStack: startup.techStack.slice(0, 6),
    },
    verifiedSharedFacts: match.sharedFacts,
    customNote: customNote?.trim() || undefined,
    referenceDraft: { subject: localDraft.subject, body: localDraft.body },
  };

  try {
    let content = "";

    if (config.provider === "ollama") {
      const base = (config.baseUrl || "http://localhost:11434").replace(/\/+$/, "");
      const model = config.model || "llama3.2";
      const res = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          format: "json",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: JSON.stringify(contextPayload) },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        message?: { content?: string };
        response?: string;
      };
      content = data.message?.content ?? data.response ?? "";
    } else if (config.provider === "byok") {
      if (!config.apiKey || !config.baseUrl) return null;
      const base = config.baseUrl.replace(/\/+$/, "");
      const model = config.model || "gpt-4o-mini";
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: JSON.stringify(contextPayload) },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      content = data.choices?.[0]?.message?.content ?? "";
    }

    if (!content) return null;
    const rawObj = parseJsonPayload(content);
    if (!rawObj) return null;

    const validated = LlmDraftPayloadSchema.safeParse(rawObj);
    if (!validated.success) return null;

    const { subject, body } = validated.data;
    const words = countWords(body);
    if (
      words < 35 ||
      words > 165 ||
      hasCorporateBuzzwords(`${subject}\n${body}`) ||
      PLACEHOLDER_REGEX.test(`${subject}\n${body}`)
    ) {
      return null;
    }

    return {
      subject,
      body,
      generatedBy: config.provider === "ollama" ? "ollama" : "byok",
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate a grounded, fluff-free cold email strictly anchored in verified match facts,
 * the founder/startup's real hook, and the user's most relevant background.
 * Uses the zero-key local engine by default and supports optional Ollama/BYOK upgrade with safe fallback.
 */
export async function generateGroundedEmail(
  input: GenerateEmailInput
): Promise<EmailDraft> {
  const local = composeLocalEmail(input);
  const upgraded = await tryLlmEmailUpgrade(input, local);

  const subject = upgraded?.subject ?? local.subject;
  const body = upgraded?.body ?? local.body;
  const generatedBy: EmailGenerator = upgraded?.generatedBy ?? "local-engine";

  const now = new Date().toISOString();
  const wordCount = countWords(body);
  const qualityChecks = evaluateEmailQuality(
    subject,
    body,
    input.match,
    input.tone,
    input.founder,
    input.startup
  );

  // Deduplicate groundedFacts
  const uniqueFacts: GroundedFact[] = [];
  const seenKeys = new Set<string>();
  for (const item of local.groundedFacts) {
    const key = `${item.source}:${item.fact.toLowerCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueFacts.push(item);
    }
  }

  return EmailDraftSchema.parse({
    id: `draft-${crypto.randomUUID().slice(0, 12)}`,
    founderId: input.founder.id,
    startupId: input.startup.id,
    subject,
    body,
    tone: input.tone,
    wordCount,
    groundedFacts: uniqueFacts.slice(0, 8),
    qualityChecks,
    generatedBy,
    createdAt: now,
    updatedAt: now,
  });
}

// Re-export uniqueStrings helper use check avoided
export { uniqueStrings };
