import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge Tailwind CSS class names cleanly without conflicting utilities.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Count whitespace-delimited words in a string (used for email conciseness checks).
 */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Format an ISO timestamp or Date as a short, readable date (e.g. "Dec 5, 2026").
 */
export function formatShortDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Format a numeric match score (0..100) into a clean integer percentage string.
 */
export function formatMatchScore(score: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return `${clamped}%`;
}

/**
 * Extract crisp 2-letter initials from a person's full name.
 */
const HONORIFIC_REGEX = /^(?:dr|mr|mrs|ms|prof)\.?$/i;

/** Name parts without leading titles or parenthetical suffixes: "Vikram Nair (Edited)" -> ["Vikram", "Nair"]. */
function nameParts(name: string): string[] {
  const cleaned = name
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .trim();
  const parts = cleaned
    .split(/\s+/)
    .map((p) => p.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ""))
    .filter(Boolean);
  const withoutTitles = parts.filter((p) => !HONORIFIC_REGEX.test(p));
  return withoutTitles.length > 0 ? withoutTitles : parts;
}

/** First name for greetings and labels, skipping titles like "Dr.". */
export function getFirstName(name: string): string {
  return nameParts(name)[0] ?? "";
}

export function getInitials(name: string): string {
  const parts = nameParts(name);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Normalize a free-text token for deterministic matching comparisons.
 */
export function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Deduplicate string lists case-insensitively while preserving original casing.
 */
export function uniqueStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

/**
 * Short school name for prose: "IIT Delhi (B.Tech CS)" -> "IIT Delhi",
 * "University of Petroleum and Energy Studies (UPES) Dehradun, India" -> "UPES".
 */
export function shortSchoolName(education: string | undefined): string {
  if (!education) return "";
  let name = education.trim().replace(/\s*\([^)]*\)$/, "").trim();
  const acronym = name.match(/\(([A-Z][A-Za-z&.-]{1,7})\)/);
  if (acronym && name.length > 30) return acronym[1];
  // Trailing ", India" location noise (a city may be part of the name: "NIT Surathkal")
  name = name.replace(/\s*,\s*India$/, "").trim();
  return name.replace(/[,;]+$/, "").trim();
}
