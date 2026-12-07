import { callChatJson } from "@/server/llm-client";
import crypto from "node:crypto";
import { z } from "zod";
import { type LlmConfig, LlmConfigSchema } from "./cv-parser";
import {
  evaluateEmailQuality,
  hasCorporateBuzzwords,
} from "./email-quality";
import {
  type EmailDraft,
  EmailDraftSchema,
  type EmailGenerator,
  type EmailTone,
  type Founder,
  type GroundedFact,
  type MatchResult,
  type Startup,
  type UserProfile,
} from "./types";
import {
  countWords,
  getFirstName,
  normalizeToken,
  shortSchoolName,
} from "./utils";

export { evaluateEmailQuality, hasCorporateBuzzwords };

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

const PLACEHOLDER_REGEX = /\[(?:your|insert|company|founder|name|project)[^\]]*\]/i;

// ---------------------------------------------------------------------------
// Fact Selection Helpers (Zero Hallucination)
// ---------------------------------------------------------------------------

function firstName(fullName: string): string {
  // "Dr. Vivek Raghavan" -> "Vivek" (never greet someone as "Hi Dr.,")
  return getFirstName(fullName) || "there";
}

function stripTrailingPeriod(text: string): string {
  return text.trim().replace(/[.!?]+$/, "");
}

// Acronyms read letter-by-letter whose first letter sounds like a vowel
// ("an IIT", "an NIT", "an ML engineer"); pronounceable ones like BITS stay "a".
const VOWEL_SOUND_ACRONYM_LETTERS = new Set(["A", "E", "F", "H", "I", "L", "M", "N", "O", "R", "S", "X"]);
const PRONOUNCED_ACRONYMS = new Set(["BITS", "NASA"]);

/** "a" or "an" for the phrase that follows, e.g. aOrAn("IIT Delhi grad") -> "an". */
export function aOrAn(phrase: string): "a" | "an" {
  const word = phrase.trim().split(/[\s/(-]+/)[0] ?? "";
  if (!word) return "a";
  if (/^[A-Z]{2,5}s?$/.test(word) && !PRONOUNCED_ACRONYMS.has(word)) {
    return VOWEL_SOUND_ACRONYM_LETTERS.has(word[0]) ? "an" : "a";
  }
  if (/^(?:uni|use|usu|one|eu)/i.test(word)) return "a";
  return /^[aeiou]/i.test(word) ? "an" : "a";
}

const PROPER_NOUN_STARTS = new Set(["India", "Indian", "Bharat", "Bengaluru", "Mumbai", "Delhi"]);

function lowerFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  // Preserve acronyms (e.g., "AI", "UPI", "IIT", "LLM", "OpenTelemetry")
  if (/^[A-Z]{2,}/.test(trimmed) || /^[A-Z][a-z]+[A-Z]/.test(trimmed)) {
    return trimmed;
  }
  // Preserve proper nouns and capitalised possessives ("India's", "Zerodha's")
  const firstWord = trimmed.split(/\s+/)[0];
  if (PROPER_NOUN_STARTS.has(firstWord) || /^[A-Z][\w.-]*['’]s?$/.test(firstWord)) {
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
    let desc = truncateWords(dashSplit.slice(1).join(" — ").trim(), 14);
    // Flatten inner parentheticals so we never emit nested parens like "SpecDiff (... (2.4k stars))"
    desc = desc
      .replace(/\s*\(([^)]+)\)/g, ", $1")
      .replace(/\s*\([^)]*$/, "")
      .replace(/\s+,/g, ",")
      .replace(/[,;:-]+$/, "")
      .trim();
    // Preserve true Title Case product names ("Self-Healing Distributed Object Storage"),
    // but lowercase normal sentence-case or hyphenated-adjective leads ("Sub-300ms ...", "Open-source ...").
    const words = desc.split(/\s+/);
    const isTrueTitleCase =
      words.length >= 3 &&
      words.every((w) => /^[A-Z][A-Za-z-]*$/.test(w) && !/\d/.test(w));
    return `${title} (${isTrueTitleCase ? desc : lowerFirst(desc)})`;
  }
  return lowerFirst(truncateWords(cleaned, 18));
}

function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return words.slice(0, maxWords).join(" ").replace(/[,;:-]+$/, "");
}

function pickShortCredential(
  profile: UserProfile,
  sharedCompany?: string | null,
  sharedCollege?: string | null
): string {
  const company = sharedCompany || profile.pastCompanies[0];
  const edu = sharedCollege || shortSchoolName(profile.education[0]);
  if (company && edu) return `ex-${company} / ${edu}`;
  if (company) return `ex-${company}`;
  if (edu) return edu;
  if (profile.targetRoles[0]) return profile.targetRoles[0];
  return "Engineer";
}

function roleIntro(targetRole: string, shortCred: string): string {
  const roleLower = targetRole.toLowerCase();
  const credLower = shortCred.toLowerCase();
  const isRedundant =
    !credLower ||
    credLower === roleLower ||
    roleLower.includes(credLower) ||
    credLower.includes(roleLower) ||
    (credLower === "engineer" && /\b(?:engineer|developer|builder)\b/i.test(roleLower));
  if (isRedundant) {
    return `I'm ${aOrAn(targetRole)} ${targetRole}`;
  }
  return `I'm ${aOrAn(targetRole)} ${targetRole} (${shortCred})`;
}

const ROLE_TITLE_REGEX = /\b(?:engineers?|developers?|staff|designers?|scientists?|architects?|leads?)\b/i;

/** Hiring-focus entries mix job titles ("Full-Stack AI Engineer") and areas ("Backend & Distributed Systems"). */
function asRoleTitle(focus: string | undefined): string | null {
  if (!focus || !ROLE_TITLE_REGEX.test(focus)) return null;
  return focus.trim().replace(/\b(Engineer|Developer|Designer|Scientist|Architect)s\b/, "$1");
}

/** "as a Full-Stack AI Engineer" · "on your Backend & Distributed Systems team" */
function contributionPhrase(focus: string): string {
  const role = asRoleTitle(focus);
  return role ? `as ${aOrAn(role)} ${role}` : `on your ${focus.trim()} team`;
}

function pickTargetRole(profile: UserProfile, startup: Startup): string {
  if (profile.targetRoles[0]) return profile.targetRoles[0];
  return asRoleTitle(startup.hiringFocus[0]) ?? "Founding Engineer";
}

function pickConcreteHook(founder: Founder, startup: Startup): string {
  if (founder.recentHook && founder.recentHook.trim().length >= 12) {
    return stripTrailingPeriod(founder.recentHook);
  }
  return stripTrailingPeriod(startup.recentNewsHook);
}

// Hooks in the dataset are verb-first fragments written about the founder
// ("Led Razorpay through…", "Spearheading Neysa's…", "Recognized by…").
// These helpers turn them into grammatical clauses with "you" as the subject.
type HookTense = "past" | "progressive" | "passive";

function hookTense(hook: string): HookTense {
  const [first = "", second = ""] = hook.trim().toLowerCase().split(/\s+/);
  if (/^[a-z-]+ing$/.test(first)) return "progressive";
  if (/ed$/.test(first) && ["by", "as", "among"].includes(second)) return "passive";
  return "past";
}

/** "you led X" · "you're spearheading X" · "you were recognized by X" */
function youDid(hook: string): string {
  const clause = lowerFirst(hook);
  switch (hookTense(hook)) {
    case "progressive":
      return `you're ${clause}`;
    case "passive":
      return `you were ${clause}`;
    default:
      return `you ${clause}`;
  }
}

/** "since you led X" · "now that you're spearheading X" */
function sinceYouDid(hook: string): string {
  return hookTense(hook) === "progressive" ? `now that ${youDid(hook)}` : `since ${youDid(hook)}`;
}

const SUBJECT_TRAILING_STOPWORDS = new Set([
  "a", "an", "and", "or", "across", "after", "ahead", "alongside", "as", "at", "backed", "before",
  "by", "closed", "co-led", "concurrent", "digital", "during", "enabling", "first", "focused",
  "following", "for", "from", "global", "growing", "her", "highlighting", "his", "in", "including",
  "into", "its", "leading", "led", "listing", "modern", "multi-currency", "of", "okta", "on",
  "our", "out", "outbound", "over", "past", "powering", "running", "scaling", "series",
  "supporting", "that", "the", "their", "this", "through", "to", "under", "up", "via",
  "while", "with", "your",
]);

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripDuplicateStartupPrefix(text: string, startupName: string): string {
  const trimmed = stripTrailingPeriod(text);
  const firstWord = startupName.trim().split(/\s+/)[0] ?? "";
  const variants = Array.from(
    new Set(
      [startupName.trim(), firstWord.length >= 3 ? firstWord : ""].filter(Boolean)
    )
  ).sort((a, b) => b.length - a.length);

  let out = trimmed;
  for (const variant of variants) {
    const escaped = escapeRegexLiteral(variant);
    // "Scaled Bolna's real-time voice..." -> "Real-time voice..."
    const possessiveLead = new RegExp(
      `^(?:(?:co-?)?led|scaled|shared|closed|secured|guid(?:ed|ing)|steered|spearhead(?:ed|ing)|architect(?:ed|ing)|oversee(?:ing)?|leading|growing|built(?:\\s+out)?|expanded|announced|launched|engineered|helped\\s+scale|highlighted|rang\\s+the\\s+bell\\s+on)\\s+${escaped}(?:['’]s|['’])\\s+`,
      "i"
    );
    if (possessiveLead.test(out)) {
      out = out.replace(possessiveLead, "");
      break;
    }

    // "Led Sarvam AI to unicorn status..." -> "Unicorn status..."
    const targetLead = new RegExp(
      `^(?:(?:co-?)?led|scaled|guid(?:ed|ing)|steered|spearhead(?:ed|ing)|helped\\s+scale)\\s+${escaped}\\s+(?:to|into|through)\\s+(?:its\\s+|a\\s+|an\\s+)?`,
      "i"
    );
    if (targetLead.test(out)) {
      out = out.replace(targetLead, "");
      break;
    }

    // "Scaled Emergent past 12M user-built apps..." -> "Scaling past 12M user-built apps..."
    const pastLead = new RegExp(
      `^(?:(?:co-?)?led|scaled|guid(?:ed|ing)|steered)\\s+${escaped}\\s+past\\s+`,
      "i"
    );
    if (pastLead.test(out)) {
      out = out.replace(pastLead, "Scaling past ");
      break;
    }

    // "Took Swiggy public..." -> "Going public..."
    const tookPublic = new RegExp(`^took\\s+${escaped}\\s+public\\b`, "i");
    if (tookPublic.test(out)) {
      out = out.replace(tookPublic, "Going public");
      break;
    }

    // "Growing SigNoz Cloud..." / "Shipped ToolJet 4.0..." -> drop repeated brand prefix
    const verbBrand = new RegExp(
      `^(?:growing|shipped|launched|leading)\\s+${escaped}\\s+`,
      "i"
    );
    if (verbBrand.test(out)) {
      out = out.replace(verbBrand, "");
      break;
    }
  }

  return out.trim();
}

function subjectSnippet(text: string, startupName: string, maxWords = 8): string {
  let cleaned = stripDuplicateStartupPrefix(text, startupName);

  // Stop before trailing subordinate/secondary clauses when a complete core phrase already precedes it
  const clauseBreak = cleaned.match(
    /^(.{14,}?)(?:,\s+(?:highlighting|growing|listing|while|after|following)|(?:\s+(?:as\s+the\s+|led\s+by|co-led\s+by|backed\s+by|focused\s+on|enabling|highlighting|while|after\s+scaling|after\s+hitting|concurrent\s+with|leading\s+into|ahead\s+of|without\s+raising|and\s+(?:closed|unveiled|spoke|announced|launched|steered|scaled|shared)|to\s+launch|to\s+expand|to\s+build|to\s+integrate|in\s+(?:January|February|March|April|May|June|July|August|September|October|November|December|mid-|late\s+|early\s+))))/i
  );
  if (clauseBreak && clauseBreak[1].trim().split(/\s+/).length >= 3) {
    cleaned = clauseBreak[1].trim();
  }

  const rawWords = cleaned.split(/\s+/);
  let words = rawWords.slice(0, maxWords);

  // Never split atomic tokens like "Series A", "Gen 2", "Voice 4.0", "up to $600M"
  if (words.length < rawWords.length) {
    const last = words[words.length - 1]?.toLowerCase() ?? "";
    if (last === "series" || last === "gen" || last === "voice" || last === "yc") {
      words.push(rawWords[words.length]);
    } else if (
      last === "up" &&
      rawWords[words.length]?.toLowerCase() === "to" &&
      rawWords[words.length + 1]
    ) {
      words.push(rawWords[words.length], rawWords[words.length + 1]);
    }
  }

  let joined = words.join(" ");
  // Remove any unclosed opening parenthesis or stray closing parenthesis
  joined = joined.replace(/\s*\([^)]*$/, "");
  if (!joined.includes("(") && joined.includes(")")) {
    joined = joined.replace(/\)/g, "");
  }

  // Trim trailing dangling prepositions, articles, conjunctions, and participles
  // (preserving "Series A" where "A" is a funding round letter, not an article!)
  words = joined.trim().split(/\s+/).filter(Boolean);
  while (words.length > 2) {
    const tail = words[words.length - 1].replace(/[,;:—–-]+$/, "").toLowerCase();
    const prev = words[words.length - 2]?.replace(/[,;:—–-]+$/, "").toLowerCase() ?? "";
    if (tail === "a" && prev === "series") break;
    if (SUBJECT_TRAILING_STOPWORDS.has(tail) || tail.endsWith("-integrated")) {
      words.pop();
    } else {
      break;
    }
  }

  const final = words.join(" ").replace(/[,;:—–-]+$/, "").trim();
  if (!final) return stripTrailingPeriod(text).split(/\s+/).slice(0, 6).join(" ");
  return final.charAt(0).toUpperCase() + final.slice(1);
}

/**
 * Filter candidate grounded facts so ONLY facts genuinely cited in `subject` or `body`
 * are returned. Prevents phantom citations like listing a prior company that the chosen
 * tone never mentioned.
 */
function filterCitedGroundedFacts(
  candidates: GroundedFact[],
  subject: string,
  body: string
): GroundedFact[] {
  const combined = `${subject}\n${body}`;
  const lowerCombined = combined.toLowerCase();
  const normalizedCombined = normalizeToken(combined);

  const kept: GroundedFact[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (source: "user" | "founder", fact: string) => {
    const cleaned = fact.trim();
    if (!cleaned) return;
    const key = `${source}:${cleaned.toLowerCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      kept.push({ source, fact: cleaned });
    }
  };

  for (const item of candidates) {
    const { source, fact } = item;

    if (fact.startsWith("Skills: ")) {
      const skills = fact
        .slice("Skills: ".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const cited = skills.filter((s) => lowerCombined.includes(s.toLowerCase()));
      if (cited.length > 0) {
        pushUnique(source, `Skills: ${cited.join(", ")}`);
      }
      continue;
    }

    if (fact.startsWith("Education: ") || fact.startsWith("Founder alma mater: ")) {
      const value = fact.replace(/^(?:Education|Founder alma mater):\s*/, "").trim();
      const short = shortSchoolName(value).toLowerCase();
      if (
        lowerCombined.includes(value.toLowerCase()) ||
        (short && lowerCombined.includes(short))
      ) {
        pushUnique(source, fact);
      }
      continue;
    }

    if (fact.startsWith("Prior company: ") || fact.startsWith("Founder prior company: ")) {
      const company = fact.replace(/^(?:Prior company|Founder prior company):\s*/, "").trim();
      if (company && lowerCombined.includes(company.toLowerCase())) {
        pushUnique(source, fact);
      }
      continue;
    }

    if (fact.startsWith("Project: ")) {
      const rawProj = fact.slice("Project: ".length).trim();
      const title = rawProj.split(/\s*[—–]\s*/)[0]?.trim() ?? rawProj;
      const titleTokens = normalizeToken(title)
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      if (
        (title && lowerCombined.includes(title.toLowerCase())) ||
        (titleTokens.length >= 2 &&
          titleTokens.slice(0, 2).every((t) => normalizedCombined.includes(t)))
      ) {
        pushUnique(source, fact);
      }
      continue;
    }

    if (fact.startsWith("Hiring focus: ")) {
      const focuses = fact
        .slice("Hiring focus: ".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const cited = focuses.filter((focus) => {
        const role = asRoleTitle(focus);
        return (
          lowerCombined.includes(focus.toLowerCase()) ||
          (role !== null && lowerCombined.includes(role.toLowerCase()))
        );
      });
      if (cited.length > 0) {
        pushUnique(source, `Hiring focus: ${cited.join(", ")}`);
      }
      continue;
    }

    if (fact.includes(" hook: ")) {
      const hookVal = fact.slice(fact.indexOf(" hook: ") + " hook: ".length);
      const hookTokens = normalizeToken(hookVal)
        .split(/\s+/)
        .filter((t) => t.length >= 4);
      const hits = hookTokens.filter((t) => normalizedCombined.includes(t)).length;
      if (hits >= 2 || lowerCombined.includes(hookVal.slice(0, 24).toLowerCase())) {
        pushUnique(source, fact);
      }
      continue;
    }

    // Generic fallback: require significant tokens from the fact to appear
    const tokens = normalizeToken(fact)
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    if (tokens.length === 0 || tokens.some((t) => normalizedCombined.includes(t))) {
      pushUnique(source, fact);
    }
  }

  return kept;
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
  const shortCred = pickShortCredential(profile, sharedCompany, sharedCollege);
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

  const userEduShort = shortSchoolName(profile.education[0]);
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
      subject = `${sharedCollege} + ex-${sharedCompany} → ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, fellow ${sharedCollege} alum (and ex-${sharedCompany}) here — I've been following ${startup.name} closely, especially ${sinceYouDid(hook)}.`
      );
    } else if (sharedCollege) {
      subject = `Fellow ${sharedCollege} builder → ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, fellow ${sharedCollege} alum here — I've been following ${startup.name} closely and saw that ${youDid(hook)}.`
      );
    } else if (sharedCompany) {
      subject = `Ex-${sharedCompany} engineer → ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, fellow ex-${sharedCompany} builder here — I've been tracking ${startup.name} closely and noticed that ${youDid(hook)}.`
      );
    } else {
      subject = `${shortCred} → ${startup.name}`;
      paragraphs.push(
        `Hi ${founderFirst}, ${roleIntro(targetRole, shortCred)} and have been following ${startup.name} closely, especially ${sinceYouDid(hook)}.`
      );
    }

    const proofLine = bestProject
      ? `Recently I built ${formatProjectPhrase(bestProject)}${stackText ? ` using ${stackText}` : ""}.`
      : userCompany
        ? `Previously I worked on ${stackText || "production systems"} at ${userCompany}.`
        : `My core stack is ${stackText || "full-stack web & backend engineering"}.`;

    paragraphs.push(
      `${proofLine} ${startup.hiringFocus[0] ? `Would love to contribute ${contributionPhrase(startup.hiringFocus[0])}.` : `Would love to help ship core product at ${startup.name}.`}`
    );

    if (cleanCustomNote) paragraphs.push(cleanCustomNote);

    paragraphs.push(
      `Open to a quick 15-min chat next week? Happy to send over a short walkthrough of my work.\n\nBest,\n${userFirst}`
    );
  } else if (tone === "product-hook") {
    subject = `${startup.name}: ${subjectSnippet(hook, startup.name, 8)}`;

    paragraphs.push(
      `Hi ${founderFirst}, saw that ${youDid(hook)} — that's what made me want to reach out.`
    );

    const sharedAnchor = sharedCollege
      ? `Fellow ${sharedCollege} builder here.`
      : sharedCompany
        ? `Fellow ex-${sharedCompany} engineer here.`
        : `${roleIntro(targetRole, shortCred)}.`;

    const proofSentence = bestProject
      ? `I recently shipped ${formatProjectPhrase(bestProject)}${stackText ? `, and I work daily in ${stackText}` : ""}.`
      : stackText
        ? `I work deeply with ${stackText}.`
        : `I focus on 0-to-1 product engineering.`;

    paragraphs.push(`${sharedAnchor} ${proofSentence}`);

    if (cleanCustomNote) paragraphs.push(cleanCustomNote);

    paragraphs.push(
      `If you're adding ${aOrAn(targetRole)} ${targetRole} to move faster on this, worth a quick 15-min call this week?\n\nBest,\n${userFirst}`
    );
  } else if (tone === "concise") {
    subject = `${shortCred} · ${startup.name}`;

    const leadHook = sharedCollege
      ? `Fellow ${sharedCollege} builder here`
      : sharedCompany
        ? `Ex-${sharedCompany} builder here`
        : `${shortCred} here`;

    paragraphs.push(
      `Hi ${founderFirst}, ${lowerFirst(leadHook)} — saw that ${youDid(hook)}.`
    );

    const compactProof = bestProject
      ? `Recently built ${formatProjectPhrase(bestProject)}${stackText ? ` using ${stackText}` : ""}.`
      : `Core stack: ${stackText || "TypeScript & backend systems"}${userCompany ? ` (previously at ${userCompany})` : ""}.`;

    paragraphs.push(
      `${compactProof}${cleanCustomNote ? ` ${cleanCustomNote}` : ""}`
    );

    paragraphs.push(
      `Looking for ${aOrAn(targetRole)} ${targetRole} role — open to a quick 10-min chat this week?\n\n— ${userFirst}`
    );
  } else {
    // Default: "builder" (direct founding-engineer builder note)
    const stackBadge = stackList.slice(0, 2).join(" / ");
    subject = stackBadge
      ? `${targetRole} (${stackBadge}) → ${startup.name}`
      : `${targetRole} → ${startup.name}`;

    const openerConnection = sharedCollege
      ? `fellow ${sharedCollege} builder here —`
      : sharedCompany
        ? `ex-${sharedCompany} engineer here —`
        : "";

    paragraphs.push(
      `Hi ${founderFirst}, ${openerConnection ? `${openerConnection} ` : ""}I've been following ${startup.name} closely, especially ${sinceYouDid(hook)}.`
    );

    const backgroundParts: string[] = [];
    if (userCompany && userEduShort && !sharedCompany && !sharedCollege) {
      backgroundParts.push(`I'm ${aOrAn(userEduShort)} ${userEduShort} grad who previously built at ${userCompany}`);
    } else if (userCompany && !sharedCompany) {
      backgroundParts.push(`I previously built production systems at ${userCompany}`);
    } else if (userEduShort && !sharedCollege) {
      backgroundParts.push(`I'm ${aOrAn(userEduShort)} ${userEduShort} builder`);
    } else {
      backgroundParts.push(`I'm ${aOrAn(targetRole)} ${targetRole}`);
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
      `Would love to share a quick demo and see if I could help${startup.hiringFocus[0] ? ` ${contributionPhrase(startup.hiringFocus[0])}` : ""}. Free for a 15-min call this week?\n\nBest,\n${userFirst}`
    );
  }

  const body = paragraphs
    .join("\n\n")
    .replace(/\.\./g, ".")
    // Trim trailing spaces on each line but keep blank lines between paragraphs
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const cleanSubject = subject.trim();
  const formattedSubject = cleanSubject.charAt(0).toUpperCase() + cleanSubject.slice(1);
  return {
    subject: formattedSubject,
    body,
    groundedFacts: filterCitedGroundedFacts(groundedFacts, formattedSubject, body),
  };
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
    const content =
      (await callChatJson(
        config,
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: JSON.stringify(contextPayload) },
        ],
        { temperature: 0.4, defaultTimeoutMs: timeoutMs }
      )) ?? "";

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

  // Re-verify grounded facts against the final subject & body (handles optional LLM rewrites too)
  const citedFacts = filterCitedGroundedFacts(local.groundedFacts, subject, body);

  return EmailDraftSchema.parse({
    id: `draft-${crypto.randomUUID().slice(0, 12)}`,
    founderId: input.founder.id,
    startupId: input.startup.id,
    subject,
    body,
    tone: input.tone,
    wordCount,
    groundedFacts: citedFacts.slice(0, 8),
    qualityChecks,
    generatedBy,
    createdAt: now,
    updatedAt: now,
  });
}
