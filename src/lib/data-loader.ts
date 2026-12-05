import { z } from "zod";
import rawDataset from "@/data/startups.json";
import {
  type Founder,
  FounderSchema,
  type Startup,
  StartupSchema,
} from "./types";

export interface DatasetStats {
  startupCount: number;
  founderCount: number;
  sectors: Record<string, number>;
  stages: Record<string, number>;
  cities: Record<string, number>;
}

export interface DirectoryQueryFilters {
  sector?: string;
  stage?: string;
  city?: string;
  q?: string;
}

const DatasetSchema = z.object({
  startups: z.array(StartupSchema),
  founders: z.array(FounderSchema),
});

interface CachedDataset {
  startups: Startup[];
  founders: Founder[];
  startupById: Map<string, Startup>;
  founderById: Map<string, Founder>;
  foundersByStartupId: Map<string, Founder[]>;
  stats: DatasetStats;
}

let cachedDataset: CachedDataset | null = null;

function buildCounts(values: string[]): Record<string, number> {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const key = raw.trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries(
    [...counts.entries()].sort((a, b) =>
      b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])
    )
  );
}

function loadDataset(): CachedDataset {
  if (cachedDataset) return cachedDataset;

  const parsed = DatasetSchema.parse(rawDataset);
  const startupById = new Map<string, Startup>();
  const founderById = new Map<string, Founder>();
  const foundersByStartupId = new Map<string, Founder[]>();

  for (const startup of parsed.startups) {
    startupById.set(startup.id, startup);
    foundersByStartupId.set(startup.id, []);
  }

  for (const founder of parsed.founders) {
    founderById.set(founder.id, founder);
    const list = foundersByStartupId.get(founder.startupId);
    if (list) {
      list.push(founder);
    } else {
      foundersByStartupId.set(founder.startupId, [founder]);
    }
  }

  const stats: DatasetStats = {
    startupCount: parsed.startups.length,
    founderCount: parsed.founders.length,
    sectors: buildCounts(parsed.startups.map((s) => s.sector)),
    stages: buildCounts(parsed.startups.map((s) => s.stage)),
    cities: buildCounts(parsed.startups.map((s) => s.city)),
  };

  cachedDataset = {
    startups: parsed.startups,
    founders: parsed.founders,
    startupById,
    founderById,
    foundersByStartupId,
    stats,
  };

  return cachedDataset;
}

export function getStartups(): Startup[] {
  return [...loadDataset().startups];
}

export function getFounders(): Founder[] {
  return [...loadDataset().founders];
}

export function getStartupById(id: string): Startup | undefined {
  return loadDataset().startupById.get(id);
}

export function getFounderById(id: string): Founder | undefined {
  return loadDataset().founderById.get(id);
}

export function getFoundersByStartupId(startupId: string): Founder[] {
  return [...(loadDataset().foundersByStartupId.get(startupId) ?? [])];
}

export function getDatasetStats(): DatasetStats {
  const { stats } = loadDataset();
  return {
    startupCount: stats.startupCount,
    founderCount: stats.founderCount,
    sectors: { ...stats.sectors },
    stages: { ...stats.stages },
    cities: { ...stats.cities },
  };
}

function normalizeCityAlias(city: string): string {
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

function startupMatchesText(startup: Startup, terms: string[]): boolean {
  const haystack = [
    startup.name,
    startup.domain,
    startup.tagline,
    startup.description,
    startup.sector,
    startup.stage,
    startup.city,
    startup.fundingSummary,
    startup.whyWorkHere,
    startup.recentNewsHook,
    ...startup.techStack,
    ...startup.hiringFocus,
  ]
    .join(" ")
    .toLowerCase();
  return terms.every((t) => haystack.includes(t));
}

function founderMatchesText(
  founder: Founder,
  startup: Startup,
  terms: string[]
): boolean {
  const haystack = [
    founder.name,
    founder.role,
    founder.location,
    founder.bioSummary,
    founder.recentHook ?? "",
    ...founder.education,
    ...founder.pastCompanies,
    ...founder.skillsAndDomains,
    ...founder.publicInterests,
    startup.name,
    startup.domain,
    startup.sector,
    startup.stage,
    startup.city,
    startup.tagline,
    ...startup.techStack,
    ...startup.hiringFocus,
  ]
    .join(" ")
    .toLowerCase();
  return terms.every((t) => haystack.includes(t));
}

/**
 * Filter startups and founders by optional sector, stage, city, and free-text query.
 */
export function filterDirectory(filters?: DirectoryQueryFilters): {
  startups: Startup[];
  founders: Founder[];
} {
  const dataset = loadDataset();
  if (!filters) {
    return { startups: [...dataset.startups], founders: [...dataset.founders] };
  }

  const sector =
    filters.sector && filters.sector.trim().toLowerCase() !== "all"
      ? filters.sector.trim().toLowerCase()
      : "";
  const stage =
    filters.stage && filters.stage.trim().toLowerCase() !== "all"
      ? filters.stage.trim().toLowerCase()
      : "";
  const cityRaw =
    filters.city && filters.city.trim().toLowerCase() !== "all"
      ? filters.city.trim()
      : "";
  const cityAlias = cityRaw ? normalizeCityAlias(cityRaw) : "";
  const terms = filters.q
    ? filters.q
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    : [];

  const matchedStartups: Startup[] = [];
  const matchedFounders: Founder[] = [];

  for (const startup of dataset.startups) {
    if (sector && !startup.sector.toLowerCase().includes(sector)) {
      continue;
    }
    if (stage && startup.stage.toLowerCase() !== stage) {
      continue;
    }

    const startupFounders = dataset.foundersByStartupId.get(startup.id) ?? [];

    if (cityRaw) {
      const sCity = normalizeCityAlias(startup.city);
      const cityLower = cityRaw.toLowerCase();
      const startupCityMatch =
        sCity === cityAlias || startup.city.toLowerCase().includes(cityLower);
      const founderCityMatch = startupFounders.some(
        (f) =>
          normalizeCityAlias(f.location) === cityAlias ||
          f.location.toLowerCase().includes(cityLower)
      );
      if (!startupCityMatch && !founderCityMatch) {
        continue;
      }
    }

    if (terms.length === 0) {
      matchedStartups.push(startup);
      matchedFounders.push(...startupFounders);
      continue;
    }

    const startupHit = startupMatchesText(startup, terms);
    if (startupHit) {
      matchedStartups.push(startup);
      matchedFounders.push(...startupFounders);
      continue;
    }

    const hittingFounders = startupFounders.filter((f) =>
      founderMatchesText(f, startup, terms)
    );
    if (hittingFounders.length > 0) {
      matchedStartups.push(startup);
      matchedFounders.push(...hittingFounders);
    }
  }

  return { startups: matchedStartups, founders: matchedFounders };
}
