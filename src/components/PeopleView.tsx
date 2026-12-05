"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  FilterX,
  Mail,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { DatasetStats } from "@/lib/data-loader";
import { rankFounders } from "@/lib/matcher";
import {
  type Founder,
  type MatchResult,
  type OutreachRecord,
  type OutreachStatus,
  type RankedFounder,
  STARTUP_STAGES,
  type Startup,
  type StartupStage,
  type UserProfile,
} from "@/lib/types";
import { cn, getInitials } from "@/lib/utils";

type SortMode = "best-match" | "newest-stage" | "company-az";

interface PeopleViewProps {
  profile: UserProfile;
  startups: Startup[];
  founders: Founder[];
  stats: DatasetStats;
  outreachByFounderId: Map<string, OutreachRecord>;
  draftedFounderIds: Set<string>;
  onSelectFounder: (ranked: RankedFounder) => void;
  onDraftEmail: (ranked: RankedFounder) => void;
  onEditBackground: () => void;
}

const STAGE_PRIORITY: Record<StartupStage, number> = {
  "Pre-seed": 0,
  Seed: 1,
  "Series A": 2,
  "Series B": 3,
  Bootstrapped: 4,
  Growth: 5,
};

const OUTREACH_STATUS_META: Record<
  OutreachStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  drafted: {
    label: "Drafted",
    dotClass: "bg-[var(--ink-muted)]",
    badgeClass:
      "bg-[var(--surface-muted)] text-[var(--ink-secondary)] border-[var(--border-hairline)]",
  },
  test_sent: {
    label: "Test Sent",
    dotClass: "bg-[var(--sem-info)]",
    badgeClass:
      "bg-[var(--sem-info-soft)] text-[var(--sem-info)] border-[var(--sem-info)]/20",
  },
  replied: {
    label: "Replied",
    dotClass: "bg-[var(--sem-success)]",
    badgeClass:
      "bg-[var(--sem-success-soft)] text-[var(--sem-success)] border-[var(--sem-success)]/20",
  },
  interviewing: {
    label: "Interviewing",
    dotClass: "bg-[var(--accent)]",
    badgeClass:
      "bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[var(--accent)]/20",
  },
  archived: {
    label: "Archived",
    dotClass: "bg-[var(--ink-muted)]",
    badgeClass:
      "bg-[var(--surface-muted)] text-[var(--ink-muted)] border-[var(--border-hairline)]",
  },
};

function formatCompactSharedPill(raw: string): string {
  if (/^shared alma mater:\s*/i.test(raw)) {
    return raw.replace(/^shared alma mater:\s*/i, "").trim();
  }
  if (/^both worked at\s+/i.test(raw)) {
    return `Ex-${raw.replace(/^both worked at\s+/i, "").trim()}`;
  }
  if (/^shared stack & domain:\s*/i.test(raw)) {
    const skills = raw
      .replace(/^shared stack & domain:\s*/i, "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return skills.slice(0, 2).join(" · ");
  }
  if (/^shared interest:\s*/i.test(raw)) {
    const items = raw
      .replace(/^shared interest:\s*/i, "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return items[0] ?? raw;
  }
  if (/^stage fit:\s*/i.test(raw)) {
    return `${raw.replace(/^stage fit:\s*/i, "").trim()} stage`;
  }
  if (/^role fit:\s*/i.test(raw)) {
    return raw.replace(/^role fit:\s*/i, "").trim();
  }
  if (/^same hub:\s*/i.test(raw)) {
    return raw.replace(/^same hub:\s*/i, "").trim();
  }
  return raw;
}

function getSharedPills(match: MatchResult): { visible: string[]; overflow: number } {
  const pills: string[] = [];

  for (const fact of match.sharedFacts) {
    const formatted = formatCompactSharedPill(fact);
    if (formatted && !pills.includes(formatted)) {
      pills.push(formatted);
    }
  }

  if (pills.length === 0) {
    for (const reason of match.reasons) {
      if (reason.label && !pills.includes(reason.label)) {
        pills.push(reason.label);
      }
    }
  }

  const visible = pills.slice(0, 2);
  const overflow = Math.max(0, pills.length - visible.length);
  return { visible, overflow };
}

function getStageBadgeClass(stage: StartupStage): string {
  switch (stage) {
    case "Pre-seed":
    case "Seed":
      return "bg-[var(--sem-success-soft)] text-[var(--sem-success)]";
    case "Series A":
    case "Series B":
      return "bg-[var(--sem-info-soft)] text-[var(--sem-info)]";
    case "Bootstrapped":
      return "bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]";
    default:
      return "bg-[var(--surface-muted)] text-[var(--ink-secondary)]";
  }
}

export function PeopleView({
  profile,
  startups,
  founders,
  stats,
  outreachByFounderId,
  draftedFounderIds,
  onSelectFounder,
  onDraftEmail,
  onEditBackground,
}: PeopleViewProps) {
  const [search, setSearch] = useState("");
  const [sector, setSector] = useState("all");
  const [stage, setStage] = useState("all");
  const [city, setCity] = useState("all");
  const [sortBy, setSortBy] = useState<SortMode>("best-match");

  const filteredAndSorted = useMemo(() => {
    const list = rankFounders(profile, startups, founders, {
      search: search.trim() || undefined,
      sector: sector !== "all" ? sector : undefined,
      stage: stage !== "all" ? stage : undefined,
      city: city !== "all" ? city : undefined,
    });

    if (sortBy === "newest-stage") {
      return [...list].sort((a, b) => {
        const diff =
          STAGE_PRIORITY[a.startup.stage] - STAGE_PRIORITY[b.startup.stage];
        if (diff !== 0) return diff;
        return b.match.score - a.match.score;
      });
    }

    if (sortBy === "company-az") {
      return [...list].sort((a, b) => {
        const cmp = a.startup.name.localeCompare(b.startup.name);
        if (cmp !== 0) return cmp;
        return b.match.score - a.match.score;
      });
    }

    return list;
  }, [profile, startups, founders, search, sector, stage, city, sortBy]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    sector !== "all" ||
    stage !== "all" ||
    city !== "all" ||
    sortBy !== "best-match";

  const clearFilters = () => {
    setSearch("");
    setSector("all");
    setStage("all");
    setCity("all");
    setSortBy("best-match");
  };

  const sectorOptions = useMemo(() => Object.entries(stats.sectors), [stats.sectors]);
  const cityOptions = useMemo(() => Object.entries(stats.cities), [stats.cities]);

  const primaryCredential =
    profile.education[0]?.replace(/\s*\([^)]+\)$/, "").trim() ||
    profile.pastCompanies[0] ||
    profile.skills[0] ||
    "Custom background";

  return (
    <div className="animate-fade-up space-y-5 pb-20 md:pb-12">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
              People
            </h1>
            <span className="tabular-data text-[13.5px] font-medium text-[var(--ink-secondary)]">
              · {filteredAndSorted.length} founder
              {filteredAndSorted.length === 1 ? "" : "s"} ranked for you
            </span>
          </div>
          <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
            Scored across{" "}
            <span className="tabular-data font-medium text-[var(--ink-primary)]">
              {stats.startupCount} Indian startups
            </span>{" "}
            using transparent education, company, stack, interest, and role alignment. Click any row for the full dossier.
          </p>
        </div>

        {/* Active Profile Chip */}
        <button
          type="button"
          onClick={onEditBackground}
          className="mapped-transition inline-flex max-w-full shrink-0 items-center gap-2 self-start overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1.5 text-[12.5px] shadow-[var(--shadow-card)] hover:border-[var(--border-strong)] sm:self-auto"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[10.5px] font-semibold text-[var(--accent-ink)]">
            {getInitials(profile.name)}
          </span>
          <span className="truncate font-medium text-[var(--ink-primary)]">
            {profile.name}
          </span>
          <span className="hidden truncate text-[var(--ink-muted)] sm:inline">
            · {primaryCredential}
          </span>
          <span className="ml-1 shrink-0 font-medium text-[var(--accent-ink)]">
            Edit background
          </span>
        </button>
      </div>

      {/* Crisp Filter Bar */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          {/* Instant Search */}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search founder, startup, college (IIT Delhi), past company (Flipkart), or skill (Go, Voice AI)..."
              className="mapped-transition h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] pl-8 pr-8 text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-[var(--surface-card)]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by sector"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 text-[12.5px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent)]"
            >
              <option value="all">All Sectors ({sectorOptions.length})</option>
              {sectorOptions.map(([sec, count]) => (
                <option key={sec} value={sec}>
                  {sec} ({count})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by stage"
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 text-[12.5px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent)]"
            >
              <option value="all">All Stages</option>
              {STARTUP_STAGES.filter((st) => stats.stages[st]).map((st) => (
                <option key={st} value={st}>
                  {st} ({stats.stages[st]})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 text-[12.5px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent)]"
            >
              <option value="all">All Cities</option>
              {cityOptions.map(([c, count]) => (
                <option key={c} value={c}>
                  {c} ({count})
                </option>
              ))}
            </select>

            <div className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              <select
                aria-label="Sort founders"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                className="bg-transparent text-[12.5px] font-medium text-[var(--ink-primary)] focus:outline-none"
              >
                <option value="best-match">Sort: Best Match</option>
                <option value="newest-stage">Sort: Newest Stage</option>
                <option value="company-az">Sort: Company A–Z</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mapped-transition inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                <FilterX className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filteredAndSorted.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-12 text-center shadow-[var(--shadow-card)]">
          <p className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
            No founders match the current filters
          </p>
          <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
            Try clearing a filter or broadening your search term.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mapped-transition mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[12.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <FilterX className="h-3.5 w-3.5" />
            Reset all filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Dense Ranked Table (Mapped Style) */}
          <div className="hidden overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] lg:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-muted)]/75 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                  <th className="w-[56px] py-2.5 pl-4 pr-2">Rank</th>
                  <th className="w-[23%] py-2.5 px-3">Founder</th>
                  <th className="w-[20%] py-2.5 px-3">Startup &amp; Stage</th>
                  <th className="w-[11%] py-2.5 px-3">City</th>
                  <th className="py-2.5 px-3">Shared Ground</th>
                  <th className="w-[104px] py-2.5 px-3">Match</th>
                  <th className="w-[132px] py-2.5 pl-3 pr-4 text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filteredAndSorted.map((item, idx) => {
                  const { founder, startup, match } = item;
                  const pills = getSharedPills(match);
                  const outreach = outreachByFounderId.get(founder.id);
                  const hasDraft = draftedFounderIds.has(founder.id);
                  const statusMeta = outreach
                    ? OUTREACH_STATUS_META[outreach.status]
                    : hasDraft
                      ? OUTREACH_STATUS_META.drafted
                      : null;

                  return (
                    <tr
                      key={founder.id}
                      onClick={() => onSelectFounder(item)}
                      className="mapped-transition group cursor-pointer hover:bg-[var(--surface-subtle)]"
                    >
                      {/* Rank */}
                      <td className="tabular-data py-3 pl-4 pr-2 font-mono text-[12px] font-medium text-[var(--ink-muted)]">
                        {String(idx + 1).padStart(2, "0")}
                      </td>

                      {/* Founder */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-muted)] text-[11.5px] font-semibold text-[var(--ink-primary)]">
                            {getInitials(founder.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)] group-hover:text-[var(--accent-ink)]">
                                {founder.name}
                              </span>
                              {statusMeta && (
                                <span
                                  title={`Outreach status: ${statusMeta.label}`}
                                  className={cn(
                                    "h-2 w-2 shrink-0 rounded-full",
                                    statusMeta.dotClass
                                  )}
                                />
                              )}
                            </div>
                            <p className="truncate text-[12px] text-[var(--ink-secondary)]">
                              {founder.role}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Startup & Stage */}
                      <td className="py-3 px-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-medium text-[var(--ink-primary)]">
                              {startup.name}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-semibold leading-none",
                                getStageBadgeClass(startup.stage)
                              )}
                            >
                              {startup.stage}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11.5px] text-[var(--ink-muted)]">
                            {startup.sector} · {startup.teamSize}
                          </p>
                        </div>
                      </td>

                      {/* City */}
                      <td className="py-3 px-3 text-[12.5px] text-[var(--ink-secondary)]">
                        <span className="truncate block">{startup.city}</span>
                      </td>

                      {/* Shared Ground (Electric Cobalt Pills) */}
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {pills.visible.map((pill) => (
                            <span
                              key={pill}
                              className="inline-flex max-w-[180px] items-center truncate rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent-ink)]"
                            >
                              {pill}
                            </span>
                          ))}
                          {pills.overflow > 0 && (
                            <span className="tabular-data inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                              +{pills.overflow}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Match Score + Visual Bar */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "tabular-data w-7 font-mono text-[13px] font-semibold",
                              match.score >= 70
                                ? "text-[var(--accent-ink)]"
                                : match.score >= 45
                                  ? "text-[var(--ink-primary)]"
                                  : "text-[var(--ink-secondary)]"
                            )}
                          >
                            {match.score}
                          </span>
                          <div className="h-1.5 w-12 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                match.score >= 70
                                  ? "bg-[var(--accent)]"
                                  : match.score >= 45
                                    ? "bg-[var(--sem-info)]"
                                    : "bg-[var(--ink-muted)]"
                              )}
                              style={{ width: `${Math.max(6, match.score)}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Action */}
                      <td className="py-3 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDraftEmail(item);
                          }}
                          className={cn(
                            "mapped-transition inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium",
                            outreach || hasDraft
                              ? "border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
                              : "border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
                          )}
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>{outreach || hasDraft ? "Open draft" : "Draft email"}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile / Tablet Compact Card List */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {filteredAndSorted.map((item, idx) => {
              const { founder, startup, match } = item;
              const pills = getSharedPills(match);
              const outreach = outreachByFounderId.get(founder.id);
              const hasDraft = draftedFounderIds.has(founder.id);
              const statusMeta = outreach
                ? OUTREACH_STATUS_META[outreach.status]
                : hasDraft
                  ? OUTREACH_STATUS_META.drafted
                  : null;

              return (
                <div
                  key={founder.id}
                  onClick={() => onSelectFounder(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectFounder(item);
                    }
                  }}
                  className="mapped-transition flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-card)] hover:border-[var(--border-strong)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="tabular-data font-mono text-[11.5px] font-medium text-[var(--ink-muted)]">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-muted)] text-[11.5px] font-semibold text-[var(--ink-primary)]">
                          {getInitials(founder.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[14px] font-semibold text-[var(--ink-primary)]">
                            {founder.name}
                          </div>
                          <div className="truncate text-[12px] text-[var(--ink-secondary)]">
                            {founder.role}
                          </div>
                        </div>
                      </div>

                      <span className="tabular-data shrink-0 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[12.5px] font-semibold text-[var(--accent-ink)]">
                        {match.score}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-[var(--ink-secondary)]">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--ink-primary)]">
                        <Building2 className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                        {startup.name}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[10.5px] font-semibold leading-none",
                          getStageBadgeClass(startup.stage)
                        )}
                      >
                        {startup.stage}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                        <MapPin className="h-3 w-3" />
                        {startup.city}
                      </span>
                    </div>

                    <div className="mt-3 flex max-w-full flex-wrap gap-1.5">
                      {pills.visible.map((pill) => (
                        <span
                          key={pill}
                          className="max-w-full truncate rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent-ink)]"
                        >
                          {pill}
                        </span>
                      ))}
                      {pills.overflow > 0 && (
                        <span className="tabular-data rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                          +{pills.overflow}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                    {statusMeta ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          statusMeta.badgeClass
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dotClass)} />
                        {statusMeta.label}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ink-muted)]">
                        Inspect dossier <ArrowUpRight className="h-3 w-3" />
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDraftEmail(item);
                      }}
                      className="mapped-transition inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[12px] font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      {outreach || hasDraft ? "Open draft" : "Draft email"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
