import {
  type Founder,
  type MatchBreakdown,
  type MatchReason,
  type MatchResult,
  MatchResultSchema,
  type RankedFounder,
  type Startup,
  type StartupStage,
  type UserProfile,
} from "./types";
import { getFirstName, normalizeToken, uniqueStrings } from "./utils";

// ---------------------------------------------------------------------------
// Constants & Transparent Dimension Weights (Sum = 100)
// ---------------------------------------------------------------------------

export const MATCH_MAX_WEIGHTS = {
  education: 22,
  company: 22,
  skills: 32,
  interests: 14,
  roleFit: 10,
} as const;

export interface MatchFilters {
  sector?: string;
  stage?: string;
  city?: string;
  search?: string;
}

// ---------------------------------------------------------------------------
// 1. Canonicalization Helpers (Education, Company, City, Stage)
// ---------------------------------------------------------------------------

interface CanonicalRule {
  canonical: string;
  tier?: "iit" | "bits-iiit-nit" | "iim-isb" | "global-top";
  aliases: RegExp[];
}

const INSTITUTION_RULES: CanonicalRule[] = [
  // IITs
  { canonical: "IIT Bombay", tier: "iit", aliases: [/\biit[\s-]*bombay\b/i, /\biitb\b/i, /indian institute of technology[,\s]+bombay/i] },
  { canonical: "IIT Delhi", tier: "iit", aliases: [/\biit[\s-]*delhi\b/i, /\biitd\b/i, /indian institute of technology[,\s]+delhi/i] },
  { canonical: "IIT Madras", tier: "iit", aliases: [/\biit[\s-]*madras\b/i, /\biitm\b/i, /indian institute of technology[,\s]+madras/i] },
  { canonical: "IIT Kanpur", tier: "iit", aliases: [/\biit[\s-]*kanpur\b/i, /\biitk\b/i, /indian institute of technology[,\s]+kanpur/i] },
  { canonical: "IIT Kharagpur", tier: "iit", aliases: [/\biit[\s-]*kharagpur\b/i, /\biit[\s-]*kgp\b/i, /\biitkgp\b/i, /indian institute of technology[,\s]+kharagpur/i] },
  { canonical: "IIT Roorkee", tier: "iit", aliases: [/\biit[\s-]*roorkee\b/i, /\biitr\b/i, /indian institute of technology[,\s]+roorkee/i] },
  { canonical: "IIT Guwahati", tier: "iit", aliases: [/\biit[\s-]*guwahati\b/i, /\biitg\b/i, /indian institute of technology[,\s]+guwahati/i] },
  { canonical: "IIT Hyderabad", tier: "iit", aliases: [/\biit[\s-]*hyderabad\b/i, /\biith\b/i] },
  { canonical: "IIT BHU", tier: "iit", aliases: [/\biit[\s-]*(?:\()?bhu(?:\))?\b/i, /\biit[\s-]*varanasi\b/i] },
  { canonical: "IIT Indore", tier: "iit", aliases: [/\biit[\s-]*indore\b/i] },
  { canonical: "IIT Patna", tier: "iit", aliases: [/\biit[\s-]*patna\b/i] },
  { canonical: "IIT Ropar", tier: "iit", aliases: [/\biit[\s-]*ropar\b/i] },
  { canonical: "IIT Gandhinagar", tier: "iit", aliases: [/\biit[\s-]*gandhinagar\b/i, /\biitgn\b/i] },
  { canonical: "IIT Dhanbad", tier: "iit", aliases: [/\biit[\s-]*dhanbad\b/i, /\biit[\s-]*ism\b/i, /\bism[\s-]*dhanbad\b/i] },
  { canonical: "IIT Jodhpur", tier: "iit", aliases: [/\biit[\s-]*jodhpur\b/i] },
  { canonical: "IIT Mandi", tier: "iit", aliases: [/\biit[\s-]*mandi\b/i] },

  // BITS / IIIT / NIT / IISc
  { canonical: "BITS Pilani", tier: "bits-iiit-nit", aliases: [/\bbits[\s-]*pilani\b/i, /\bbits[\s-]*(?:goa|hyderabad)\b/i, /birla institute of technology and science/i] },
  { canonical: "IIIT Hyderabad", tier: "bits-iiit-nit", aliases: [/\biiit[\s-]*hyderabad\b/i, /\biiit[\s-]*h\b/i, /\biiith\b/i] },
  { canonical: "IIIT Bangalore", tier: "bits-iiit-nit", aliases: [/\biiit[\s-]*bangalore\b/i, /\biiit[\s-]*b\b/i, /\biiitb\b/i] },
  { canonical: "IIIT Delhi", tier: "bits-iiit-nit", aliases: [/\biiit[\s-]*delhi\b/i, /\biiit[\s-]*d\b/i, /\biiitd\b/i] },
  { canonical: "IIIT Allahabad", tier: "bits-iiit-nit", aliases: [/\biiit[\s-]*allahabad\b/i, /\biiita\b/i] },
  { canonical: "IISc Bangalore", tier: "bits-iiit-nit", aliases: [/\biisc\b/i, /indian institute of science/i] },
  { canonical: "NIT Trichy", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*trichy\b/i, /\bnit[\s-]*tiruchirappalli\b/i, /\bnitt\b/i] },
  { canonical: "NIT Surathkal", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*surathkal\b/i, /\bnitk\b/i, /\bnit[\s-]*karnataka\b/i] },
  { canonical: "NIT Warangal", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*warangal\b/i, /\bnitw\b/i] },
  { canonical: "NIT Calicut", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*calicut\b/i, /\bnitc\b/i] },
  { canonical: "NIT Rourkela", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*rourkela\b/i] },
  { canonical: "NIT Allahabad", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*allahabad\b/i, /\bmnnit\b/i] },
  { canonical: "NIT Jaipur", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*jaipur\b/i, /\bmnit\b/i] },
  { canonical: "NIT Nagpur", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*nagpur\b/i, /\bvnit\b/i] },
  { canonical: "NIT Kurukshetra", tier: "bits-iiit-nit", aliases: [/\bnit[\s-]*kurukshetra\b/i] },
  { canonical: "DTU", tier: "bits-iiit-nit", aliases: [/\bdtu\b/i, /delhi technological university/i, /\bdce\b/i] },
  { canonical: "NSUT", tier: "bits-iiit-nit", aliases: [/\bnsut\b/i, /\bnsit\b/i, /netaji subhas university/i] },

  // IIMs & ISB
  { canonical: "IIM Ahmedabad", tier: "iim-isb", aliases: [/\biim[\s-]*ahmedabad\b/i, /\biima\b/i, /\biim-a\b/i] },
  { canonical: "IIM Bangalore", tier: "iim-isb", aliases: [/\biim[\s-]*bangalore\b/i, /\biim[\s-]*bengaluru\b/i, /\biimb\b/i, /\biim-b\b/i] },
  { canonical: "IIM Calcutta", tier: "iim-isb", aliases: [/\biim[\s-]*calcutta\b/i, /\biimc\b/i, /\biim-c\b/i] },
  { canonical: "ISB Hyderabad", tier: "iim-isb", aliases: [/\bisb\b/i, /indian school of business/i] },

  // Global
  { canonical: "Stanford University", tier: "global-top", aliases: [/\bstanford\b/i] },
  { canonical: "MIT", tier: "global-top", aliases: [/massachusetts institute of technology/i, /(?<![a-z])mit(?!\s+manipal)(?![a-z])/i] },
  { canonical: "Carnegie Mellon University", tier: "global-top", aliases: [/carnegie mellon/i, /\bcmu\b/i] },
  { canonical: "UC Berkeley", tier: "global-top", aliases: [/uc berkeley/i, /university of california[,\s]+berkeley/i] },
  { canonical: "Harvard University", tier: "global-top", aliases: [/\bharvard\b/i] },
];

interface NormalizedInstitution {
  canonical: string;
  tier: CanonicalRule["tier"] | null;
}

function normalizeInstitution(raw: string): NormalizedInstitution {
  for (const rule of INSTITUTION_RULES) {
    if (rule.aliases.some((re) => re.test(raw))) {
      return { canonical: rule.canonical, tier: rule.tier ?? null };
    }
  }
  const stripped = raw
    .replace(/\([^)]*\)/g, "")
    .replace(/\b(?:b\.?tech|b\.?e\.?|m\.?tech|m\.?s\.?|b\.?s\.?|mba|ph\.?d\.?|dual\s+degree|computer\s+science|cse|cs|ece|ee)\b/gi, "")
    .replace(/[—–|-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const lower = stripped.toLowerCase();
  let tier: CanonicalRule["tier"] | null = null;
  if (/\biit\b/.test(lower)) tier = "iit";
  else if (/\b(nit|iiit|bits|iisc)\b/.test(lower)) tier = "bits-iiit-nit";
  else if (/\b(iim|isb)\b/.test(lower)) tier = "iim-isb";

  return { canonical: stripped || raw.trim(), tier };
}

const COMPANY_ALIASES: Array<{ canonical: string; pattern: RegExp }> = [
  { canonical: "Google", pattern: /\bgoogle(?:\s+(?:india|cloud|research|deepmind))?\b/i },
  { canonical: "Microsoft", pattern: /\bmicrosoft(?:\s+(?:india|research|idc))?\b/i },
  { canonical: "Amazon", pattern: /\bamazon(?:\s+(?:india|web services))?\b/i },
  { canonical: "Meta", pattern: /\b(?:meta|facebook)\b/i },
  { canonical: "Flipkart", pattern: /\bflipkart(?:\s+internet)?\b/i },
  { canonical: "Razorpay", pattern: /\brazorpayx?\b/i },
  { canonical: "Swiggy", pattern: /\bswiggy\b/i },
  { canonical: "Zomato", pattern: /\bzomato\b/i },
  { canonical: "Blinkit", pattern: /\b(?:blinkit|grofers)\b/i },
  { canonical: "Zepto", pattern: /\bzepto\b/i },
  { canonical: "PhonePe", pattern: /\bphonepe\b/i },
  { canonical: "Paytm", pattern: /\bpaytm\b/i },
  { canonical: "CRED", pattern: /\bcred\b/i },
  { canonical: "Groww", pattern: /\bgroww\b/i },
  { canonical: "Zerodha", pattern: /\bzerodha\b/i },
  { canonical: "Juspay", pattern: /\bjuspay\b/i },
  { canonical: "Postman", pattern: /\bpostman\b/i },
  { canonical: "BrowserStack", pattern: /\bbrowserstack\b/i },
  { canonical: "Freshworks", pattern: /\bfreshworks\b/i },
  { canonical: "Zoho", pattern: /\bzoho\b/i },
  { canonical: "Sarvam AI", pattern: /\bsarvam(?:\s+ai)?\b/i },
  { canonical: "AI4Bharat", pattern: /\bai4bharat\b/i },
  { canonical: "UIDAI", pattern: /\buidai\b/i },
  { canonical: "Scaler", pattern: /\b(?:scaler|interviewbit)\b/i },
  { canonical: "Urban Company", pattern: /\b(?:urban company|urbanclap)\b/i },
];

function normalizeCompany(raw: string): string {
  for (const entry of COMPANY_ALIASES) {
    if (entry.pattern.test(raw)) return entry.canonical;
  }
  return raw
    .replace(/\([^)]*\)/g, "")
    .replace(/\b(?:inc\.?|ltd\.?|pvt\.?|private|limited|india|technologies|labs)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

const COMPANY_ECOSYSTEMS: Record<string, string[]> = {
  "Indian Fintech & Payments": [
    "razorpay",
    "phonepe",
    "paytm",
    "cred",
    "juspay",
    "groww",
    "zerodha",
    "smallcase",
    "decentro",
    "finbox",
    "setu",
    "cashfree",
    "stripe",
    "slice",
    "bharatpe",
    "jar",
  ],
  "Indian Consumer & Quick-Commerce": [
    "flipkart",
    "swiggy",
    "zomato",
    "zepto",
    "blinkit",
    "meesho",
    "myntra",
    "rapido",
    "porter",
    "ola",
    "uber",
    "urban company",
    "sharechat",
    "dream11",
    "pocket fm",
    "kuku fm",
  ],
  "DevTools, SaaS & Cloud Infra": [
    "postman",
    "browserstack",
    "freshworks",
    "zoho",
    "chargebee",
    "hasura",
    "atlan",
    "devrev",
    "sprinto",
    "atomicwork",
    "zluri",
    "last9",
    "rocketlane",
    "atlassian",
    "cloudflare",
    "databricks",
    "confluent",
    "rubrik",
    "nutanix",
    "appsmith",
  ],
  "Applied AI & Research": [
    "sarvam ai",
    "krutrim",
    "ai4bharat",
    "openai",
    "anthropic",
    "nvidia",
    "google",
    "microsoft",
    "meta",
    "composio",
    "portkey",
    "truefoundry",
  ],
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWholePhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(needle)}(?![a-z0-9])`, "i");
  return re.test(haystack);
}

function getCompanyEcosystems(companyCanonical: string): string[] {
  const lower = companyCanonical.toLowerCase();
  const matched: string[] = [];
  for (const [cluster, members] of Object.entries(COMPANY_ECOSYSTEMS)) {
    if (members.some((m) => lower === m || hasWholePhrase(lower, m))) {
      matched.push(cluster);
    }
  }
  return matched;
}

function getSectorEcosystem(sector: string): string | null {
  const s = sector.toLowerCase();
  if (/fintech|payment|wealth|bank/i.test(s)) return "Indian Fintech & Payments";
  if (/quick-commerce|consumer(?!\s*ai)|logistics|mobility/i.test(s))
    return "Indian Consumer & Quick-Commerce";
  if (/devtools|developer|saas|infra|observability|security/i.test(s))
    return "DevTools, SaaS & Cloud Infra";
  if (/\bai\b|llm|voice|ml|agent/i.test(s)) return "Applied AI & Research";
  return null;
}

function normalizeCity(city: string): string {
  const lower = city.toLowerCase().trim();
  if (!lower) return "";
  if (/bengaluru|bangalore|\bblr\b/.test(lower)) return "bengaluru";
  if (/delhi|ncr|gurugram|gurgaon|noida/.test(lower)) return "delhi ncr";
  if (/mumbai|bombay/.test(lower)) return "mumbai";
  if (/hyderabad/.test(lower)) return "hyderabad";
  if (/pune/.test(lower)) return "pune";
  if (/chennai/.test(lower)) return "chennai";
  if (/kolkata/.test(lower)) return "kolkata";
  if (/remote/.test(lower)) return "remote";
  return lower;
}

const STAGE_ORDER: StartupStage[] = [
  "Pre-seed",
  "Seed",
  "Series A",
  "Series B",
  "Growth",
];

// ---------------------------------------------------------------------------
// 2. Domain Synonym Expansion & TF-IDF Cosine Similarity
// ---------------------------------------------------------------------------

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "for", "of", "to", "in", "on", "at", "by",
  "with", "from", "as", "is", "are", "was", "were", "be", "been", "this",
  "that", "it", "its", "we", "our", "you", "your", "they", "their", "has",
  "have", "had", "into", "about", "over", "using", "used", "built", "build",
  "building", "work", "working", "team", "india", "indian", "startup",
  "startups", "company", "engineering", "engineer", "software", "platform",
  "system", "systems", "product", "products", "experience", "high", "scale",
]);

const DOMAIN_SYNONYMS: Record<string, string[]> = {
  "next.js": ["react", "typescript", "frontend", "fullstack"],
  "nextjs": ["next.js", "react", "typescript", "frontend"],
  "react": ["frontend", "typescript", "ui", "next.js"],
  "typescript": ["javascript", "node.js", "fullstack"],
  "javascript": ["typescript", "node.js", "frontend"],
  "node.js": ["nodejs", "backend", "typescript", "apis"],
  "nodejs": ["node.js", "backend", "typescript"],
  "go": ["golang", "backend", "microservices", "distributed"],
  "golang": ["go", "backend", "microservices", "distributed"],
  "rust": ["systems", "cli", "performance", "backend"],
  "python": ["fastapi", "ml", "ai", "backend"],
  "pytorch": ["ml", "ai", "llm", "deep-learning"],
  "llm": ["llms", "ai", "genai", "rag", "agents"],
  "llms": ["llm", "ai", "genai", "rag", "agents"],
  "rag": ["llm", "embeddings", "vector", "ai"],
  "voice": ["speech", "tts", "stt", "asr", "webrtc", "audio"],
  "webrtc": ["voice", "realtime", "streaming"],
  "agents": ["agentic", "llm", "ai", "workflows"],
  "postgresql": ["postgres", "sql", "database"],
  "postgres": ["postgresql", "sql", "database"],
  "kafka": ["streaming", "events", "distributed", "messaging"],
  "redis": ["caching", "realtime", "low-latency"],
  "kubernetes": ["k8s", "docker", "devops", "infra", "cloud"],
  "k8s": ["kubernetes", "docker", "devops", "infra"],
  "docker": ["containers", "kubernetes", "devops", "infra"],
  "observability": ["opentelemetry", "telemetry", "monitoring", "prometheus", "sre"],
  "payments": ["upi", "fintech", "ledger", "checkout"],
  "upi": ["payments", "fintech", "npci"],
  "fintech": ["payments", "upi", "banking", "wealthtech", "lending"],
  "devtools": ["developer", "cli", "sdk", "api", "oss"],
  "graphql": ["api", "apis", "backend"],
  "microservices": ["distributed", "backend", "scalable"],
  "fullstack": ["full-stack", "frontend", "backend"],
  "full-stack": ["fullstack", "frontend", "backend"],
};

function tokenizeText(text: string): string[] {
  const normalized = normalizeToken(text);
  if (!normalized) return [];
  return normalized
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function buildExpandedVector(
  texts: string[],
  idfMap?: Map<string, number>
): Map<string, number> {
  const tf = new Map<string, number>();

  for (const text of texts) {
    const tokens = tokenizeText(text);
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
      const synonyms = DOMAIN_SYNONYMS[token];
      if (synonyms) {
        for (const syn of synonyms) {
          // Synonyms contribute at fractional weight so exact matches always outrank expansions
          tf.set(syn, (tf.get(syn) ?? 0) + 0.35);
        }
      }
    }
  }

  const weighted = new Map<string, number>();
  for (const [term, freq] of tf.entries()) {
    // log1p is strictly positive for all freq > 0 (including 0.35 synonym weights)
    const sublinearTf = Math.log1p(freq);
    const idf = idfMap?.get(term) ?? 1.5;
    weighted.set(term, sublinearTf * idf);
  }
  return weighted;
}

function cosineSimilarity(
  a: Map<string, number>,
  b: Map<string, number>
): number {
  if (a.size === 0 || b.size === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [term, valA] of a.entries()) {
    normA += valA * valA;
    const valB = b.get(term);
    if (valB !== undefined) {
      dot += valA * valB;
    }
  }

  for (const valB of b.values()) {
    normB += valB * valB;
  }

  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

function computeCorpusIdf(
  startups: Startup[],
  founders: Founder[]
): Map<string, number> {
  const startupById = new Map(startups.map((s) => [s.id, s]));
  const docFreq = new Map<string, number>();
  let totalDocs = 0;

  for (const founder of founders) {
    const startup = startupById.get(founder.startupId);
    if (!startup) continue;
    totalDocs++;
    const tokens = new Set(
      tokenizeText(
        [
          ...founder.skillsAndDomains,
          ...founder.publicInterests,
          founder.bioSummary,
          founder.recentHook ?? "",
          ...startup.techStack,
          ...startup.hiringFocus,
          startup.sector,
          startup.tagline,
        ].join(" ")
      )
    );
    for (const token of tokens) {
      docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
    }
  }

  const idf = new Map<string, number>();
  const denomBase = Math.max(totalDocs, 1);
  for (const [term, df] of docFreq.entries()) {
    // Smooth IDF bounded nicely around [1.0, 3.2]
    idf.set(term, 1 + Math.log((denomBase + 1) / (df + 1)));
  }
  return idf;
}

// ---------------------------------------------------------------------------
// 3. Dimension Scorers (Transparent & Zero-Hallucination)
// ---------------------------------------------------------------------------

function scoreEducation(
  profile: UserProfile,
  founder: Founder
): { score: number; reason?: MatchReason; sharedFacts: string[] } {
  if (profile.education.length === 0 || founder.education.length === 0) {
    return { score: 0, sharedFacts: [] };
  }

  const userInsts = profile.education.map(normalizeInstitution);
  const founderInsts = founder.education.map(normalizeInstitution);

  // 1. Exact institution match (22 pts)
  for (const u of userInsts) {
    for (const f of founderInsts) {
      if (u.canonical.toLowerCase() === f.canonical.toLowerCase()) {
        return {
          score: MATCH_MAX_WEIGHTS.education,
          reason: {
            category: "education",
            label: "Shared Alma Mater",
            detail: `Both studied at ${u.canonical}`,
            scoreContribution: MATCH_MAX_WEIGHTS.education,
          },
          sharedFacts: [`Shared alma mater: ${u.canonical}`],
        };
      }
    }
  }

  // 2. Peer-network tier match (distinctly labeled — never misrepresented as same college)
  for (const u of userInsts) {
    for (const f of founderInsts) {
      if (u.tier && f.tier && u.tier === f.tier) {
        const tierScore = u.tier === "iit" ? 9 : 7;
        const tierLabel =
          u.tier === "iit"
            ? "IIT Alumni Network"
            : u.tier === "bits-iiit-nit"
              ? "NIT / IIIT / BITS Peer Network"
              : u.tier === "iim-isb"
                ? "IIM / ISB Alumni Network"
                : "Shared Global University Tier";

        return {
          score: tierScore,
          reason: {
            category: "education",
            label: tierLabel,
            detail: `You studied at ${u.canonical}; ${getFirstName(founder.name)} studied at ${f.canonical} (different campuses in the same peer network)`,
            scoreContribution: tierScore,
          },
          sharedFacts: [], // Keep sharedFacts strictly for exact shared facts
        };
      }
    }
  }

  // 3. Cross-tier premier Indian engineering network (IIT <-> BITS/IIIT/NIT)
  const isIndianPremierTech = (t: CanonicalRule["tier"] | null) =>
    t === "iit" || t === "bits-iiit-nit";
  const uTech = userInsts.find((u) => isIndianPremierTech(u.tier));
  const fTech = founderInsts.find((f) => isIndianPremierTech(f.tier));
  if (uTech && fTech) {
    return {
      score: 5,
      reason: {
        category: "education",
        label: "Indian Engineering Peer Network",
        detail: `Peer engineering background (${uTech.canonical} & ${fTech.canonical})`,
        scoreContribution: 5,
      },
      sharedFacts: [],
    };
  }

  return { score: 0, sharedFacts: [] };
}

function scoreCompany(
  profile: UserProfile,
  startup: Startup,
  founder: Founder
): { score: number; reason?: MatchReason; sharedFacts: string[] } {
  if (profile.pastCompanies.length === 0) {
    return { score: 0, sharedFacts: [] };
  }

  const userCompanies = uniqueStrings(
    profile.pastCompanies.map(normalizeCompany).filter(Boolean)
  );
  const founderCompanies = uniqueStrings(
    founder.pastCompanies.map(normalizeCompany).filter(Boolean)
  );

  // 1. Exact shared past company (22 pts)
  const exactMatches: string[] = [];
  for (const uc of userCompanies) {
    if (
      founderCompanies.some((fc) => fc.toLowerCase() === uc.toLowerCase())
    ) {
      exactMatches.push(uc);
    }
  }

  if (exactMatches.length > 0) {
    const labelList = exactMatches.slice(0, 2).join(" & ");
    return {
      score: MATCH_MAX_WEIGHTS.company,
      reason: {
        category: "company",
        label: "Shared Past Company",
        detail: `Both previously worked at ${labelList}`,
        scoreContribution: MATCH_MAX_WEIGHTS.company,
      },
      sharedFacts: exactMatches.map((c) => `Both worked at ${c}`),
    };
  }

  // 2. Ecosystem / domain company adjacency (up to 9 pts)
  const startupEco = getSectorEcosystem(startup.sector);
  for (const uc of userCompanies) {
    const uEcos = getCompanyEcosystems(uc);
    // Adjacency with founder's prior companies
    for (const fc of founderCompanies) {
      const fEcos = getCompanyEcosystems(fc);
      const sharedEco = uEcos.find((e) => fEcos.includes(e));
      if (sharedEco) {
        return {
          score: 9,
          reason: {
            category: "company",
            label: "Adjacent Startup Ecosystem",
            detail: `Your experience at ${uc} overlaps with ${getFirstName(founder.name)}'s background at ${fc} (${sharedEco})`,
            scoreContribution: 9,
          },
          sharedFacts: [],
        };
      }
    }

    // Adjacency with target startup's sector
    if (startupEco && uEcos.includes(startupEco)) {
      return {
        score: 8,
        reason: {
          category: "company",
          label: "Domain-Relevant Prior Company",
          detail: `Experience at ${uc} is directly relevant to ${startup.name}'s ${startup.sector} space`,
          scoreContribution: 8,
        },
        sharedFacts: [],
      };
    }
  }

  return { score: 0, sharedFacts: [] };
}

function scoreSkills(
  profile: UserProfile,
  startup: Startup,
  founder: Founder,
  idfMap?: Map<string, number>
): { score: number; reason?: MatchReason; sharedFacts: string[] } {
  const targetTags = uniqueStrings([
    ...startup.techStack,
    ...founder.skillsAndDomains,
  ]);

  if (profile.skills.length === 0 && profile.projects.length === 0) {
    return { score: 0, sharedFacts: [] };
  }

  const userSkillMap = new Map(
    profile.skills.map((s) => [normalizeToken(s), s])
  );
  // Treat structured profile.skills and profile.projects as authoritative —
  // never mine profile.summary so deleted skills cannot trigger phantom matches.
  const userFullContext = normalizeToken(
    [...profile.skills, ...profile.projects].join(" ")
  );

  // Exact tech-stack / domain overlap
  const exactOverlaps: string[] = [];
  for (const tag of targetTags) {
    const normTag = normalizeToken(tag);
    if (!normTag) continue;
    if (userSkillMap.has(normTag)) {
      exactOverlaps.push(userSkillMap.get(normTag)!);
      continue;
    }
    // Whole-word match inside user's structured skills & projects (only for tags >= 3 chars)
    if (normTag.length >= 3) {
      if (hasWholePhrase(userFullContext, normTag)) {
        exactOverlaps.push(tag);
      }
    }
  }

  const uniqueExact = uniqueStrings(exactOverlaps);

  // Exact component (up to 18 pts, saturating cleanly around 5+ overlapping skills)
  const exactRatio = Math.min(1, uniqueExact.length / 5);
  const exactPoints = exactRatio * 18;

  // TF-IDF + synonym-expanded cosine similarity component (up to 14 pts)
  const userVec = buildExpandedVector(
    [
      ...profile.skills,
      ...profile.skills, // boost explicit skills
      ...profile.projects,
    ],
    idfMap
  );
  const targetVec = buildExpandedVector(
    [
      ...startup.techStack,
      ...startup.techStack,
      ...founder.skillsAndDomains,
      ...startup.hiringFocus,
      startup.sector,
    ],
    idfMap
  );

  const cos = cosineSimilarity(userVec, targetVec);
  // Rescale cosine (real-world text cosine typically falls in 0.05..0.65)
  const semanticPoints = Math.min(14, Math.sqrt(Math.min(1, cos * 1.85)) * 14);

  const total = Math.min(
    MATCH_MAX_WEIGHTS.skills,
    Math.round(exactPoints + semanticPoints)
  );

  if (total <= 0) {
    return { score: 0, sharedFacts: [] };
  }

  const detail =
    uniqueExact.length > 0
      ? `Direct overlap on ${uniqueExact.slice(0, 5).join(", ")} with ${startup.name}'s stack & ${getFirstName(founder.name)}'s domain`
      : `Strong technical alignment with ${startup.name}'s ${startup.sector} stack (${startup.techStack.slice(0, 4).join(", ")})`;

  const sharedFacts =
    uniqueExact.length > 0
      ? [`Shared stack & domain: ${uniqueExact.slice(0, 5).join(", ")}`]
      : [];

  return {
    score: total,
    reason: {
      category: "skills",
      label:
        uniqueExact.length > 0
          ? `${uniqueExact.length} Shared Tech & Domain Skills`
          : "Strong Technical Stack Alignment",
      detail,
      scoreContribution: total,
    },
    sharedFacts,
  };
}

function scoreInterests(
  profile: UserProfile,
  startup: Startup,
  founder: Founder,
  idfMap?: Map<string, number>
): { score: number; reason?: MatchReason; sharedFacts: string[] } {
  const userInterestList = profile.interests;
  const targetInterestText = [
    ...founder.publicInterests,
    founder.bioSummary,
    founder.recentHook ?? "",
    startup.sector,
    startup.tagline,
    startup.whyWorkHere,
    startup.recentNewsHook,
  ].join(" ");
  const normalizedTarget = normalizeToken(targetInterestText);
  const targetTokens = new Set(tokenizeText(targetInterestText));

  const matchedInterests: string[] = [];
  for (const interest of userInterestList) {
    const norm = normalizeToken(interest);
    if (!norm) continue;
    // Whole-phrase boundary match or exact token-set match (never substring hits like "ai" in "daily")
    if (hasWholePhrase(normalizedTarget, norm)) {
      matchedInterests.push(interest);
      continue;
    }
    const tokens = tokenizeText(interest);
    if (tokens.length > 0 && tokens.every((t) => targetTokens.has(t))) {
      matchedInterests.push(interest);
    }
  }

  const uniqueMatched = uniqueStrings(matchedInterests);

  const userVec = buildExpandedVector(
    [...profile.interests, ...profile.projects],
    idfMap
  );
  const targetVec = buildExpandedVector(
    [
      ...founder.publicInterests,
      founder.bioSummary,
      founder.recentHook ?? "",
      startup.tagline,
      startup.whyWorkHere,
      startup.sector,
    ],
    idfMap
  );

  const cos = cosineSimilarity(userVec, targetVec);
  const exactPts = Math.min(8, uniqueMatched.length * 4);
  const semanticPts = Math.min(6, Math.sqrt(Math.min(1, cos * 2.2)) * 6);
  const total = Math.min(
    MATCH_MAX_WEIGHTS.interests,
    Math.round(exactPts + semanticPts)
  );

  if (total <= 0) {
    return { score: 0, sharedFacts: [] };
  }

  const detail =
    uniqueMatched.length > 0
      ? `Aligned interests in ${uniqueMatched.slice(0, 3).join(", ")} matching ${getFirstName(founder.name)} & ${startup.name}`
      : `Your projects and background align closely with ${startup.name}'s mission (${startup.tagline})`;

  return {
    score: total,
    reason: {
      category: "interests",
      label:
        uniqueMatched.length > 0
          ? "Shared Interests & Themes"
          : "Mission & Product Alignment",
      detail,
      scoreContribution: total,
    },
    sharedFacts:
      uniqueMatched.length > 0
        ? [`Shared interest: ${uniqueMatched.slice(0, 3).join(", ")}`]
        : [],
  };
}

function scoreRoleFit(
  profile: UserProfile,
  startup: Startup,
  founder: Founder
): { score: number; reasons: MatchReason[]; sharedFacts: string[] } {
  const reasons: MatchReason[] = [];
  const sharedFacts: string[] = [];
  let total = 0;

  // 1. Stage fit (up to 4 pts)
  let stagePts = 0;
  if (profile.targetStages.includes(startup.stage)) {
    stagePts = 4;
    reasons.push({
      category: "stage",
      label: "Target Stage Match",
      detail: `${startup.name} is ${startup.stage}, matching your target stage preference`,
      scoreContribution: 4,
    });
    sharedFacts.push(`Stage fit: ${startup.stage}`);
  } else if (profile.targetStages.length > 0) {
    const sIdx = STAGE_ORDER.indexOf(startup.stage);
    const isAdjacent =
      sIdx !== -1 &&
      profile.targetStages.some((ts) => {
        const tIdx = STAGE_ORDER.indexOf(ts);
        return tIdx !== -1 && Math.abs(tIdx - sIdx) === 1;
      });
    if (isAdjacent) {
      stagePts = 2;
      reasons.push({
        category: "stage",
        label: "Adjacent Startup Stage",
        detail: `${startup.name} (${startup.stage}) is adjacent to your preferred stages (${profile.targetStages.join(", ")})`,
        scoreContribution: 2,
      });
    }
  }
  total += stagePts;

  // 2. Role & hiring focus alignment (up to 4 pts)
  let rolePts = 0;
  const matchedRoles: string[] = [];
  const hiringNorm = startup.hiringFocus.map((h) => normalizeToken(h));
  const hiringTokenSets = startup.hiringFocus.map((h) => new Set(tokenizeText(h)));

  for (const role of profile.targetRoles) {
    const roleTokens = tokenizeText(role).filter(
      (t) => t !== "senior" && t !== "staff" && t !== "lead"
    );
    if (roleTokens.length === 0) continue;

    const hit = hiringNorm.some((h, idx) =>
      roleTokens.some(
        (rt) => hiringTokenSets[idx].has(rt) || hasWholePhrase(h, rt)
      )
    );
    if (hit) {
      matchedRoles.push(role);
    }
  }

  if (matchedRoles.length > 0) {
    rolePts = 4;
    reasons.push({
      category: "role",
      label: "Hiring Focus Match",
      detail: `${startup.name} is hiring for ${startup.hiringFocus.slice(0, 2).join(" & ")}, matching your target (${matchedRoles[0]})`,
      scoreContribution: 4,
    });
    sharedFacts.push(`Role fit: ${matchedRoles[0]}`);
  } else if (startup.hiringFocus.length > 0 && profile.targetRoles.length > 0) {
    rolePts = 1;
  }
  total += rolePts;

  // 3. Location / Remote bonus (up to 2 pts)
  const userCity = normalizeCity(profile.location);
  const startupCity = normalizeCity(startup.city);
  const founderCity = normalizeCity(founder.location);
  let locPts = 0;

  if (
    userCity &&
    (userCity === startupCity || userCity === founderCity)
  ) {
    locPts = 2;
    sharedFacts.push(`Same hub: ${startup.city}`);
  } else if (
    userCity === "remote" ||
    startupCity === "remote" ||
    /remote/i.test(startup.city) ||
    /remote/i.test(profile.location)
  ) {
    locPts = 2;
  }
  total += locPts;

  return {
    score: Math.min(MATCH_MAX_WEIGHTS.roleFit, Math.round(total)),
    reasons,
    sharedFacts,
  };
}

// ---------------------------------------------------------------------------
// 4. Public Matching & Ranking API
// ---------------------------------------------------------------------------

/**
 * Pure, zero-key, deterministic explainable match scorer (0–100) across 5 transparent dimensions:
 * education (0–22), company (0–22), skills (0–32), interests (0–14), roleFit (0–10).
 */
export function scoreFounderMatch(
  profile: UserProfile,
  startup: Startup,
  founder: Founder,
  idfMap?: Map<string, number>
): MatchResult {
  const edu = scoreEducation(profile, founder);
  const comp = scoreCompany(profile, startup, founder);
  const skills = scoreSkills(profile, startup, founder, idfMap);
  const interests = scoreInterests(profile, startup, founder, idfMap);
  const roleFit = scoreRoleFit(profile, startup, founder);

  const breakdown: MatchBreakdown = {
    education: edu.score,
    company: comp.score,
    skills: skills.score,
    interests: interests.score,
    roleFit: roleFit.score,
  };

  const rawTotal =
    breakdown.education +
    breakdown.company +
    breakdown.skills +
    breakdown.interests +
    breakdown.roleFit;
  const clampedScore = Math.max(0, Math.min(100, Math.round(rawTotal)));

  const allReasons: MatchReason[] = [];
  if (edu.reason) allReasons.push(edu.reason);
  if (comp.reason) allReasons.push(comp.reason);
  if (skills.reason) allReasons.push(skills.reason);
  if (interests.reason) allReasons.push(interests.reason);
  allReasons.push(...roleFit.reasons);

  allReasons.sort((a, b) => b.scoreContribution - a.scoreContribution);

  const sharedFacts = uniqueStrings([
    ...edu.sharedFacts,
    ...comp.sharedFacts,
    ...skills.sharedFacts,
    ...interests.sharedFacts,
    ...roleFit.sharedFacts,
  ]);

  return MatchResultSchema.parse({
    founderId: founder.id,
    startupId: startup.id,
    score: clampedScore,
    breakdown,
    reasons: allReasons,
    sharedFacts,
  });
}

function matchesFilters(
  startup: Startup,
  founder: Founder,
  filters?: MatchFilters
): boolean {
  if (!filters) return true;

  if (filters.sector && filters.sector.trim() && filters.sector.toLowerCase() !== "all") {
    const q = filters.sector.trim().toLowerCase();
    if (!startup.sector.toLowerCase().includes(q)) {
      return false;
    }
  }

  if (filters.stage && filters.stage.trim() && filters.stage.toLowerCase() !== "all") {
    const q = filters.stage.trim().toLowerCase();
    if (startup.stage.toLowerCase() !== q) {
      return false;
    }
  }

  if (filters.city && filters.city.trim() && filters.city.toLowerCase() !== "all") {
    const targetCity = normalizeCity(filters.city);
    const sCity = normalizeCity(startup.city);
    const fCity = normalizeCity(founder.location);
    if (
      targetCity !== sCity &&
      targetCity !== fCity &&
      !startup.city.toLowerCase().includes(filters.city.trim().toLowerCase()) &&
      !founder.location.toLowerCase().includes(filters.city.trim().toLowerCase())
    ) {
      return false;
    }
  }

  if (filters.search && filters.search.trim()) {
    const terms = filters.search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const haystack = [
      founder.name,
      founder.role,
      founder.bioSummary,
      founder.recentHook ?? "",
      founder.location,
      ...founder.education,
      ...founder.pastCompanies,
      ...founder.skillsAndDomains,
      ...founder.publicInterests,
      startup.name,
      startup.tagline,
      startup.description,
      startup.recentNewsHook,
      startup.sector,
      startup.stage,
      startup.city,
      ...startup.techStack,
      ...startup.hiringFocus,
    ]
      .join(" ")
      .toLowerCase();

    if (!terms.every((t) => haystack.includes(t))) {
      return false;
    }
  }

  return true;
}

/**
 * Score, filter, and rank all founders against a `UserProfile` using corpus-wide TF-IDF
 * plus exact verified overlap boosts.
 */
export function rankFounders(
  profile: UserProfile,
  startups: Startup[],
  founders: Founder[],
  filters?: MatchFilters
): RankedFounder[] {
  const startupById = new Map(startups.map((s) => [s.id, s]));
  // Compute corpus-wide IDF across the full directory so filter subsets keep stable scores
  const corpusIdf = computeCorpusIdf(startups, founders);

  const ranked: RankedFounder[] = [];

  for (const founder of founders) {
    const startup = startupById.get(founder.startupId);
    if (!startup) continue;
    if (!matchesFilters(startup, founder, filters)) continue;

    const match = scoreFounderMatch(profile, startup, founder, corpusIdf);
    ranked.push({ founder, startup, match });
  }

  ranked.sort((a, b) => {
    if (b.match.score !== a.match.score) {
      return b.match.score - a.match.score;
    }
    if (b.match.sharedFacts.length !== a.match.sharedFacts.length) {
      return b.match.sharedFacts.length - a.match.sharedFacts.length;
    }
    const coreA =
      a.match.breakdown.education +
      a.match.breakdown.company +
      a.match.breakdown.skills;
    const coreB =
      b.match.breakdown.education +
      b.match.breakdown.company +
      b.match.breakdown.skills;
    if (coreB !== coreA) return coreB - coreA;
    return a.founder.name.localeCompare(b.founder.name);
  });

  return ranked;
}
