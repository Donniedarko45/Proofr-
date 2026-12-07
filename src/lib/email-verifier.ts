import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import {
  type EmailVerificationResult,
  EmailVerificationResultSchema,
  type VerificationConfidence,
  type VerificationStatus,
} from "./types";

export const DNS_LOOKUP_TIMEOUT_MS = 4000;

export interface EmailCandidate {
  email: string;
  pattern: string;
  label: string;
  priority: number;
}

const HONORIFIC_PREFIXES = new Set(["dr", "prof", "mr", "mrs", "ms", "mx"]);

const EMAIL_SYNTAX_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const CATCH_ALL_PRONE_MX_PATTERNS = [
  /cloudflare\.net$/i,
  /improvmx\.com$/i,
  /forwardemail\.net$/i,
  /mailgun\.org$/i,
  /migadu\.com$/i,
  /pobox\.com$/i,
  /registrar-servers\.com$/i,
];

const DISALLOWED_VERIFICATION_HOST_REGEX =
  /^(?:localhost|(?:.+\.)?(?:localhost|local|internal|arpa))$/i;

/**
 * Reject local/internal zones, single-label hosts, and IP literals so read-only
 * verification never queries private or reverse-DNS namespaces.
 */
export function isDisallowedVerificationDomain(rawDomain: string): boolean {
  const trimmed = rawDomain
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (!trimmed) return true;
  if (isIP(trimmed) !== 0) return true;
  if (!trimmed.includes(".")) return true;
  if (DISALLOWED_VERIFICATION_HOST_REGEX.test(trimmed)) return true;
  if (/\.\d+$/.test(trimmed)) return true;
  return false;
}

/**
 * Normalize a raw domain, URL, or email-domain fragment into a clean lowercase hostname.
 */
export function normalizeDomain(rawDomain: string): string {
  const cleaned = rawDomain
    .trim()
    .toLowerCase()
    .replace(/^mailto:/, "")
    .replace(/^.*@/, "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:\s]/)[0]
    .replace(/\.+$/, "");

  if (!cleaned || !cleaned.includes(".") || /[^a-z0-9.-]/.test(cleaned)) {
    return "";
  }
  return cleaned;
}

/**
 * Strict, practical RFC-aligned email syntax check.
 */
export function isValidEmailSyntax(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254) return false;

  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0 || atIdx !== trimmed.lastIndexOf("@")) return false;

  const localPart = trimmed.slice(0, atIdx);
  const domainPart = trimmed.slice(atIdx + 1);

  if (localPart.length > 64 || domainPart.length > 253) return false;
  if (
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..")
  ) {
    return false;
  }

  return EMAIL_SYNTAX_REGEX.test(trimmed);
}

/**
 * Strip accents, punctuation, and extra whitespace to produce clean ASCII name tokens.
 */
function extractNameTokens(founderName: string): string[] {
  const ascii = founderName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/-/g, " ")
    .trim();

  if (!ascii) return [];

  const tokens = ascii
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);

  if (tokens.length > 1 && HONORIFIC_PREFIXES.has(tokens[0])) {
    tokens.shift();
  }

  return tokens;
}

/**
 * Generate ranked work-email candidates for a founder at a startup domain.
 */
export function generateEmailCandidates(
  founderName: string,
  domain: string
): EmailCandidate[] {
  const cleanDomain = normalizeDomain(domain);
  const tokens = extractNameTokens(founderName);

  if (!cleanDomain || tokens.length === 0) {
    return [];
  }

  const first = tokens[0];
  const last = tokens.length > 1 ? tokens[tokens.length - 1] : "";

  const rawCandidates: Array<{
    local: string;
    pattern: string;
    label: string;
  }> = [
    {
      local: first,
      pattern: "first@domain",
      label: "First name (most common at Indian startups)",
    },
  ];

  if (last) {
    rawCandidates.push(
      {
        local: `${first}.${last}`,
        pattern: "first.last@domain",
        label: "First.Last (standard corporate pattern)",
      },
      {
        local: `${first[0]}${last}`,
        pattern: "flast@domain",
        label: "First initial + last name",
      },
      {
        local: `${first}${last[0]}`,
        pattern: "firstl@domain",
        label: "First name + last initial",
      },
      {
        local: last,
        pattern: "last@domain",
        label: "Last name only",
      }
    );
  }

  const seen = new Set<string>();
  const candidates: EmailCandidate[] = [];

  for (const item of rawCandidates) {
    const email = `${item.local}@${cleanDomain}`;
    if (seen.has(email) || !isValidEmailSyntax(email)) continue;
    seen.add(email);
    candidates.push({
      email,
      pattern: item.pattern,
      label: item.label,
      priority: candidates.length + 1,
    });
  }

  return candidates;
}

/**
 * Identify the mail provider from a domain's MX exchange hostnames.
 */
export function detectMailProvider(mxRecords: string[]): string {
  if (!mxRecords || mxRecords.length === 0) {
    return "No MX Records";
  }

  const normalized = mxRecords.map((mx) =>
    mx.trim().toLowerCase().replace(/\.+$/, "")
  );

  const matchesAny = (patterns: RegExp[]) =>
    normalized.some((mx) => patterns.some((re) => re.test(mx)));

  if (
    matchesAny([
      /(?:^|\.)google\.com$/,
      /(?:^|\.)googlemail\.com$/,
      /aspmx\.l\.google\.com$/,
      /gmr-smtp-in\.l\.google\.com$/,
    ])
  ) {
    return "Google Workspace";
  }

  if (
    matchesAny([
      /(?:^|\.)mail\.protection\.outlook\.com$/,
      /(?:^|\.)outlook\.com$/,
      /(?:^|\.)microsoft\.com$/,
      /(?:^|\.)hotmail\.com$/,
    ])
  ) {
    return "Microsoft 365";
  }

  if (
    matchesAny([
      /(?:^|\.)zoho\.com$/,
      /(?:^|\.)zoho\.in$/,
      /(?:^|\.)zohomail\.com$/,
      /(?:^|\.)zoho\.eu$/,
      /(?:^|\.)zoho\.com\.au$/,
    ])
  ) {
    return "Zoho Mail";
  }

  if (
    matchesAny([/(?:^|\.)protonmail\.ch$/, /(?:^|\.)proton\.me$/])
  ) {
    return "Proton";
  }

  if (
    matchesAny([/(?:^|\.)messagingengine\.com$/, /(?:^|\.)fastmail\.com$/])
  ) {
    return "Fastmail";
  }

  if (
    matchesAny([
      /(?:^|\.)amazonses\.com$/,
      /inbound-smtp\.[a-z0-9-]+\.amazonaws\.com$/,
    ])
  ) {
    return "Amazon SES";
  }

  return "Custom Mail Server";
}

interface TimeoutResult<T> {
  ok: boolean;
  value?: T;
  timedOut: boolean;
  errorCode?: string;
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<TimeoutResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<TimeoutResult<T>>((resolve) => {
    timer = setTimeout(() => {
      resolve({ ok: false, timedOut: true, errorCode: "ETIMEOUT" });
    }, timeoutMs);
  });

  const wrappedPromise = promise
    .then((value): TimeoutResult<T> => ({ ok: true, value, timedOut: false }))
    .catch((err: unknown): TimeoutResult<T> => {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "DNS_ERROR";
      return { ok: false, timedOut: false, errorCode: code };
    });

  const result = await Promise.race([wrappedPromise, timeoutPromise]);
  if (timer !== undefined) {
    clearTimeout(timer);
  }
  return result;
}

function flattenTxtRecords(records: string[][]): string[] {
  return records.map((chunks) => chunks.join("").trim()).filter(Boolean);
}

/**
 * Perform read-only live DNS verification (MX, SPF, DMARC) for an email address.
 * Never connects to SMTP or sends messages; zero paid API keys required.
 */
export async function verifyDomainAndEmail(
  email: string,
  pattern = "custom"
): Promise<EmailVerificationResult> {
  const checkedAt = new Date().toISOString();
  const normalizedEmail = email.trim().toLowerCase();
  const resolvedPattern = pattern.trim() || "custom";

  const atIdx = normalizedEmail.lastIndexOf("@");
  const rawDomain =
    atIdx !== -1 ? normalizedEmail.slice(atIdx + 1).trim() : "";
  const domain = normalizeDomain(rawDomain) || rawDomain || "invalid-domain";

  const syntaxValid = isValidEmailSyntax(normalizedEmail);
  if (!syntaxValid) {
    return EmailVerificationResultSchema.parse({
      email: normalizedEmail || email || "invalid",
      domain,
      pattern: resolvedPattern,
      syntaxValid: false,
      hasMx: false,
      mxRecords: [],
      hasSpf: false,
      hasDmarc: false,
      isCatchAllLikely: false,
      confidence: "low",
      status: "invalid",
      checkedAt,
      notes:
        "Email address failed syntax validation. Check spelling and domain formatting before running DNS verification.",
    });
  }

  if (isDisallowedVerificationDomain(rawDomain) || isDisallowedVerificationDomain(domain)) {
    return EmailVerificationResultSchema.parse({
      email: normalizedEmail,
      domain,
      pattern: resolvedPattern,
      syntaxValid: true,
      hasMx: false,
      mxRecords: [],
      hasSpf: false,
      hasDmarc: false,
      isCatchAllLikely: false,
      confidence: "low",
      status: "invalid",
      checkedAt,
      notes:
        `Domain ${domain} is a local, internal, or IP-literal host and cannot be verified via public DNS.`,
    });
  }

  const [mxRes, txtRes, dmarcRes] = await Promise.all([
    withTimeout(dns.resolveMx(domain), DNS_LOOKUP_TIMEOUT_MS),
    withTimeout(dns.resolveTxt(domain), DNS_LOOKUP_TIMEOUT_MS),
    withTimeout(dns.resolveTxt(`_dmarc.${domain}`), DNS_LOOKUP_TIMEOUT_MS),
  ]);

  const sortedMx =
    mxRes.ok && Array.isArray(mxRes.value)
      ? [...mxRes.value]
          .sort((a, b) => a.priority - b.priority)
          .map((record) => record.exchange.trim().toLowerCase().replace(/\.+$/, ""))
          .filter(Boolean)
      : [];

  const hasMx = sortedMx.length > 0;
  const provider = detectMailProvider(sortedMx);

  const rootTxt =
    txtRes.ok && Array.isArray(txtRes.value)
      ? flattenTxtRecords(txtRes.value)
      : [];
  const spfRecord = rootTxt.find((txt) => /^v=spf1(?:\s|$)/i.test(txt));
  const hasSpf = Boolean(spfRecord);

  const dmarcTxt =
    dmarcRes.ok && Array.isArray(dmarcRes.value)
      ? flattenTxtRecords(dmarcRes.value)
      : [];
  const dmarcRecord = dmarcTxt.find((txt) => /^v=dmarc1(?:\s|;|$)/i.test(txt));
  const hasDmarc = Boolean(dmarcRecord);

  const hasPermissiveSpf = Boolean(
    spfRecord && /(?:\+all|\?all)(?:\s|$)/i.test(spfRecord)
  );
  const usesCatchAllProneMx = sortedMx.some((mx) =>
    CATCH_ALL_PRONE_MX_PATTERNS.some((re) => re.test(mx))
  );
  const isCatchAllLikely =
    hasMx &&
    (usesCatchAllProneMx ||
      hasPermissiveSpf ||
      (provider === "Custom Mail Server" && !hasSpf && !hasDmarc));

  let status: VerificationStatus;
  let confidence: VerificationConfidence;
  const noteParts: string[] = [];

  if (!hasMx) {
    if (mxRes.timedOut) {
      status = "risky";
      confidence = "low";
      noteParts.push(
        `DNS MX lookup for ${domain} timed out after ${DNS_LOOKUP_TIMEOUT_MS}ms; could not confirm whether the domain receives email.`
      );
    } else {
      status = "invalid";
      confidence = "low";
      noteParts.push(
        `No MX records found for ${domain}${mxRes.errorCode ? ` (${mxRes.errorCode})` : ""}. The domain does not appear configured to receive email.`
      );
    }
  } else {
    const authSignals: string[] = [];
    if (hasSpf) authSignals.push("SPF");
    if (hasDmarc) authSignals.push("DMARC");

    const authSummary =
      authSignals.length > 0
        ? `${authSignals.join(" + ")} configured`
        : "no SPF/DMARC TXT records detected";

    noteParts.push(
      `Domain ${domain} accepts mail via ${provider} (${sortedMx.length} MX ${sortedMx.length === 1 ? "record" : "records"}; ${authSummary}).`
    );

    if (isCatchAllLikely) {
      status = "risky";
      confidence = hasSpf || hasDmarc ? "medium" : "low";
      noteParts.push(
        "MX/SPF configuration suggests forwarding or catch-all routing may be active, so undeliverable patterns may not bounce cleanly."
      );
    } else if (hasSpf && hasDmarc) {
      status = "verified_mx";
      confidence = "high";
    } else if (hasSpf || hasDmarc) {
      status = "verified_mx";
      confidence = "medium";
    } else {
      status = "risky";
      confidence = "low";
      noteParts.push(
        "Missing both SPF and DMARC policies reduces domain authentication confidence."
      );
    }

    noteParts.push(
      "Note: Read-only DNS proves the domain receives mail, but cannot prove this specific mailbox exists — confirm via founder reply or a safe test workflow."
    );
  }

  return EmailVerificationResultSchema.parse({
    email: normalizedEmail,
    domain,
    pattern: resolvedPattern,
    syntaxValid: true,
    hasMx,
    mxRecords: sortedMx,
    hasSpf,
    hasDmarc,
    isCatchAllLikely,
    confidence,
    status,
    checkedAt,
    notes: noteParts.join(" "),
  });
}
