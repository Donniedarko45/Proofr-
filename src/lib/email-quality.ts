import type {
  EmailQualityChecks,
  EmailTone,
  Founder,
  MatchResult,
  Startup,
} from "./types";
import { countWords, normalizeToken } from "./utils";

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

  let hasSharedHook = false;

  for (const fact of match.sharedFacts) {
    const tokens = normalizeToken(fact)
      .split(/\s+/)
      .filter(
        (t) =>
          t.length >= 3 &&
          ![
            "both",
            "shared",
            "worked",
            "alma",
            "mater",
            "stack",
            "domain",
            "interest",
            "stage",
            "role",
            "same",
          ].includes(t)
      );
    if (tokens.some((t) => lower.includes(t))) {
      hasSharedHook = true;
      break;
    }
  }

  if (!hasSharedHook && (founder?.recentHook || startup?.recentNewsHook)) {
    const startupNameTokens = new Set(
      normalizeToken(startup?.name ?? "")
        .split(/\s+/)
        .filter((t) => t.length >= 3)
    );
    const hookText = `${founder?.recentHook ?? ""} ${startup?.recentNewsHook ?? ""}`;
    const hookTokens = Array.from(
      new Set(
        normalizeToken(hookText)
          .split(/\s+/)
          .filter((t) => t.length >= 4 && !startupNameTokens.has(t))
      )
    );
    const hitCount = hookTokens.filter((t) => lower.includes(t)).length;
    if (hitCount >= 2) hasSharedHook = true;
  }

  const concise =
    tone === "concise" ? words >= 20 && words <= 95 : words >= 20 && words <= 145;

  const noBuzzwords = !hasCorporateBuzzwords(combined);
  const clearCta = CTA_REGEX.test(body);

  return {
    hasSharedHook,
    concise,
    noBuzzwords,
    clearCta,
  };
}
