"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  ChevronDown,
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
  keyboardDisabled?: boolean;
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

function getSharedPills(
  match: MatchResult,
  maxVisible = 2
): { all: string[]; visible: string[]; overflow: number } {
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

  const visible = pills.slice(0, maxVisible);
  const overflow = Math.max(0, pills.length - visible.length);
  return { all: pills, visible, overflow };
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
  keyboardDisabled = false,
}: PeopleViewProps) {
  const [search, setSearch] = useState("");
  const [sector, setSector] = useState("all");
  const [stage, setStage] = useState("all");
  const [city, setCity] = useState("all");
  const [sortBy, setSortBy] = useState<SortMode>("best-match");
  const [activeRowIndex, setActiveRowIndex] = useState<number>(-1);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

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

  // Reset active row index when filtered result length shrinks below cursor
  useEffect(() => {
    if (activeRowIndex >= filteredAndSorted.length) {
      setActiveRowIndex(filteredAndSorted.length > 0 ? 0 : -1);
    }
  }, [activeRowIndex, filteredAndSorted.length]);

  // Instant (0ms) keyboard navigation + `/` & `⌘K` search shortcuts
  useEffect(() => {
    if (keyboardDisabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTextInput =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable);

      // ⌘K or Ctrl+K focuses search from anywhere
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      // `/` focuses search when not already typing
      if (e.key === "/" && !isTextInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      // Escape clears keyboard highlight and blurs search
      if (e.key === "Escape") {
        if (activeRowIndex !== -1) {
          setActiveRowIndex(-1);
        }
        if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredAndSorted.length === 0) return;

      // ↑ / ↓ navigate rows instantly (works even right after typing in search, except inside <select>)
      if (e.key === "ArrowDown" && tag !== "select" && tag !== "textarea") {
        e.preventDefault();
        const nextIdx =
          activeRowIndex < 0
            ? 0
            : Math.min(filteredAndSorted.length - 1, activeRowIndex + 1);
        setActiveRowIndex(nextIdx);
        rowRefs.current[nextIdx]?.scrollIntoView({ block: "nearest" });
        return;
      }

      if (e.key === "ArrowUp" && tag !== "select" && tag !== "textarea") {
        e.preventDefault();
        const prevIdx =
          activeRowIndex <= 0 ? 0 : activeRowIndex - 1;
        setActiveRowIndex(prevIdx);
        rowRefs.current[prevIdx]?.scrollIntoView({ block: "nearest" });
        return;
      }

      // Enter opens the highlighted founder drawer
      if (
        e.key === "Enter" &&
        activeRowIndex >= 0 &&
        activeRowIndex < filteredAndSorted.length &&
        tag !== "button" &&
        tag !== "select" &&
        tag !== "a"
      ) {
        e.preventDefault();
        onSelectFounder(filteredAndSorted[activeRowIndex]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keyboardDisabled, activeRowIndex, filteredAndSorted, onSelectFounder]);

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
    setActiveRowIndex(-1);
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
            by shared college, ex-company, stack, interest, and role fit.
            <span className="hidden lg:inline">
              {" "}
              Use{" "}
              <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-1 py-0.25 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                ↑
              </kbd>{" "}
              <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-1 py-0.25 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                ↓
              </kbd>{" "}
              and{" "}
              <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-1 py-0.25 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                Enter
              </kbd>{" "}
              to inspect any dossier.
            </span>
          </p>
        </div>

        {/* Active Profile Chip */}
        <button
          type="button"
          onClick={onEditBackground}
          className="pressable hover-border inline-flex max-w-full shrink-0 items-center gap-2 self-start overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1.5 text-[12.5px] shadow-[var(--shadow-card)] sm:self-auto"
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
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search founder, startup, college, company, or skill..."
              className="reach-input h-9 w-full rounded-lg bg-[var(--surface-subtle)] pl-8 pr-10 text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:bg-[var(--surface-card)]"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="pressable absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd
                title="Press / or ⌘K to focus search"
                className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium leading-none text-[var(--ink-muted)] sm:inline-block"
              >
                /
              </kbd>
            )}
          </div>

          {/* Dropdown Filters: symmetric 2x2 grid on mobile, inline flex on desktop */}
          <div className="grid grid-cols-2 gap-2 lg:flex lg:items-center">
            <div className="relative">
              <select
                aria-label="Filter by sector"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="reach-select h-9 w-full appearance-none rounded-lg bg-[var(--surface-subtle)] pl-2.5 pr-8 text-[12.5px] font-medium text-[var(--ink-primary)] lg:w-auto"
              >
                <option value="all">All Sectors ({sectorOptions.length})</option>
                {sectorOptions.map(([sec, count]) => (
                  <option key={sec} value={sec}>
                    {sec} ({count})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            </div>

            <div className="relative">
              <select
                aria-label="Filter by stage"
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                className="reach-select h-9 w-full appearance-none rounded-lg bg-[var(--surface-subtle)] pl-2.5 pr-8 text-[12.5px] font-medium text-[var(--ink-primary)] lg:w-auto"
              >
                <option value="all">All Stages</option>
                {STARTUP_STAGES.filter((st) => stats.stages[st]).map((st) => (
                  <option key={st} value={st}>
                    {st} ({stats.stages[st]})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            </div>

            <div className="relative">
              <select
                aria-label="Filter by city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="reach-select h-9 w-full appearance-none rounded-lg bg-[var(--surface-subtle)] pl-2.5 pr-8 text-[12.5px] font-medium text-[var(--ink-primary)] lg:w-auto"
              >
                <option value="all">All Cities</option>
                {cityOptions.map(([c, count]) => (
                  <option key={c} value={c}>
                    {c} ({count})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            </div>

            <div className="relative">
              <SlidersHorizontal className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
              <select
                aria-label="Sort founders"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                className="reach-select h-9 w-full appearance-none rounded-lg bg-[var(--surface-subtle)] pl-8 pr-8 text-[12.5px] font-medium text-[var(--ink-primary)] lg:w-auto"
              >
                <option value="best-match">Sort: Best Match</option>
                <option value="newest-stage">Sort: Newest Stage</option>
                <option value="company-az">Sort: Company A–Z</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="pressable hover-border col-span-2 inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] lg:col-span-1"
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
            className="pressable mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[12.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <FilterX className="h-3.5 w-3.5" />
            Reset all filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Dense Ranked Table (Mapped Uniform ~56px Row Rhythm) */}
          <div className="hidden overflow-x-clip rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] lg:block">
            <table className="w-full table-fixed border-collapse text-left">
              <thead className="sticky top-14 z-10">
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-muted)]/95 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] backdrop-blur-sm">
                  <th className="w-[52px] rounded-tl-xl py-2.5 pl-4 pr-2">Rank</th>
                  <th className="w-[23%] px-3 py-2.5">Founder</th>
                  <th className="w-[19%] px-3 py-2.5">Startup &amp; Stage</th>
                  <th className="w-[10%] px-3 py-2.5">City</th>
                  <th className="px-3 py-2.5">Shared Ground</th>
                  <th className="w-[96px] px-3 py-2.5">Match</th>
                  <th className="w-[138px] rounded-tr-xl py-2.5 pl-3 pr-4 text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filteredAndSorted.map((item, idx) => {
                  const { founder, startup, match } = item;
                  const desktopPills = getSharedPills(match, 1);
                  const fullSharedTitle =
                    match.sharedFacts.length > 0
                      ? match.sharedFacts.join(" · ")
                      : desktopPills.all.join(" · ");
                  const outreach = outreachByFounderId.get(founder.id);
                  const hasDraft = draftedFounderIds.has(founder.id);
                  const statusMeta = outreach
                    ? OUTREACH_STATUS_META[outreach.status]
                    : hasDraft
                      ? OUTREACH_STATUS_META.drafted
                      : null;
                  const isKeyboardActive = idx === activeRowIndex;

                  return (
                    <tr
                      key={founder.id}
                      ref={(el) => {
                        rowRefs.current[idx] = el;
                      }}
                      onClick={() => {
                        setActiveRowIndex(idx);
                        onSelectFounder(item);
                      }}
                      data-active={isKeyboardActive ? "true" : "false"}
                      className={cn(
                        "group cursor-pointer",
                        isKeyboardActive
                          ? "bg-[var(--accent-soft)]/55 shadow-[inset_2px_0_0_var(--accent)]"
                          : "hover-surface"
                      )}
                    >
                      {/* Rank */}
                      <td className="tabular-data py-2.5 pl-4 pr-2 font-mono text-[12px] font-medium text-[var(--ink-muted)]">
                        {String(idx + 1).padStart(2, "0")}
                      </td>

                      {/* Founder */}
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-muted)] text-[11.5px] font-semibold text-[var(--ink-primary)]">
                            {getInitials(founder.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13.5px] font-semibold leading-tight tracking-[-0.01em] text-[var(--ink-primary)] group-hover:text-[var(--accent-ink)]">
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
                            <p className="truncate text-[12px] leading-tight text-[var(--ink-secondary)]">
                              {founder.role}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Startup & Stage */}
                      <td className="px-3 py-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-medium leading-tight text-[var(--ink-primary)]">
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
                          <p className="mt-0.5 truncate text-[11.5px] leading-tight text-[var(--ink-muted)]">
                            {startup.sector} · {startup.teamSize}
                          </p>
                        </div>
                      </td>

                      {/* City */}
                      <td className="px-3 py-2.5 text-[12.5px] text-[var(--ink-secondary)]">
                        <span className="block truncate">{startup.city}</span>
                      </td>

                      {/* Shared Ground: 1 primary pill + +N badge on 1 crisp row */}
                      <td className="px-3 py-2.5" title={fullSharedTitle}>
                        <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
                          {desktopPills.visible.map((pill) => (
                            <span
                              key={pill}
                              className="min-w-0 truncate rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent-ink)]"
                            >
                              {pill}
                            </span>
                          ))}
                          {desktopPills.overflow > 0 && (
                            <span
                              title={fullSharedTitle}
                              className="tabular-data inline-flex shrink-0 items-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]"
                            >
                              +{desktopPills.overflow}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Match Score + Visual Bar */}
                      <td className="px-3 py-2.5">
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

                      {/* Action (guaranteed single-line) */}
                      <td className="py-2.5 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDraftEmail(item);
                          }}
                          className={cn(
                            "pressable inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-[12px] font-medium",
                            outreach || hasDraft
                              ? "border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
                              : "border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
                          )}
                        >
                          <Mail className="h-3.5 w-3.5 shrink-0" />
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
              const pills = getSharedPills(match, 2);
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
                  className="hover-border flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-card)]"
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
                      className="pressable inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--accent)] px-3 text-[12px] font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0" />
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
