"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  ChevronDown,
  FilterX,
  Inbox,
  ListChecks,
  Mail,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FloatingBar } from "@/components/ui/floating-bar";
import { SignalMeter } from "@/components/ui/signal-meter";
import { Tray, TrayCard } from "@/components/ui/tray";
import type { DatasetStats } from "@/lib/data-loader";
import { MAX_BATCH_SIZE, QUICK_SELECT_COUNT } from "@/lib/draft-queue";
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
  /** Drafts written but not yet approved into Outreach. */
  pendingReviewCount: number;
  onReviewPending: () => void;
  /** Draft (or reuse drafts for) these founders, then open the review queue. */
  onDraftSelected: (founderIds: string[]) => void;
  /** A batch is already drafting, so selection actions wait. */
  batchRunning?: boolean;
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
  { label: string; dotClass: string; badgeVariant: BadgeProps["variant"] }
> = {
  drafted: {
    label: "Drafted",
    dotClass: "bg-muted-foreground",
    badgeVariant: "neutral",
  },
  test_sent: {
    label: "Test Sent",
    dotClass: "bg-info",
    badgeVariant: "info",
  },
  replied: {
    label: "Replied",
    dotClass: "bg-success",
    badgeVariant: "success",
  },
  interviewing: {
    label: "Interviewing",
    dotClass: "bg-brand",
    badgeVariant: "brand",
  },
  archived: {
    label: "Archived",
    dotClass: "bg-muted-foreground",
    badgeVariant: "neutral",
  },
};

const AVATAR_TONES = [
  "bg-brand-soft text-brand-ink border-brand/20",
  "bg-info-soft text-info-ink border-info/20",
  "bg-success-soft text-success-ink border-success/20",
  "bg-muted text-foreground border-border",
];

function avatarToneForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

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

function getStageBadgeVariant(stage: StartupStage): BadgeProps["variant"] {
  switch (stage) {
    case "Pre-seed":
    case "Seed":
      return "success";
    case "Series A":
    case "Series B":
      return "info";
    case "Bootstrapped":
      return "warning";
    default:
      return "neutral";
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
  pendingReviewCount,
  onReviewPending,
  onDraftSelected,
  batchRunning = false,
}: PeopleViewProps) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [sector, setSector] = useState("all");
  const [stage, setStage] = useState("all");
  const [city, setCity] = useState("all");
  const [sortBy, setSortBy] = useState<SortMode>("best-match");
  const [activeRowIndex, setActiveRowIndex] = useState<number>(-1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const rowButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const filteredAndSorted = useMemo(() => {
    const list = rankFounders(profile, startups, founders, {
      search: deferredSearch.trim() || undefined,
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
  }, [profile, startups, founders, deferredSearch, sector, stage, city, sortBy]);

  useEffect(() => {
    if (activeRowIndex >= filteredAndSorted.length) {
      setActiveRowIndex(filteredAndSorted.length > 0 ? 0 : -1);
    }
  }, [activeRowIndex, filteredAndSorted.length]);

  // ---- Selection for batch drafting ---------------------------------------
  const selectionFull = selectedIds.size >= MAX_BATCH_SIZE;
  const visibleSelectedCount = filteredAndSorted.filter((r) =>
    selectedIds.has(r.founder.id)
  ).length;
  const allVisibleSelected =
    visibleSelectedCount > 0 &&
    visibleSelectedCount === Math.min(filteredAndSorted.length, MAX_BATCH_SIZE);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = visibleSelectedCount > 0 && !allVisibleSelected;
    }
  }, [visibleSelectedCount, allVisibleSelected]);

  const toggleSelected = (founderId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(founderId)) next.delete(founderId);
      else if (next.size < MAX_BATCH_SIZE) next.add(founderId);
      return next;
    });
  };

  const toggleSelectVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (visibleSelectedCount > 0) {
        for (const r of filteredAndSorted) next.delete(r.founder.id);
        return next;
      }
      for (const r of filteredAndSorted) {
        if (next.size >= MAX_BATCH_SIZE) break;
        next.add(r.founder.id);
      }
      return next;
    });
  };

  const selectTop = () => {
    setSelectedIds(
      new Set(filteredAndSorted.slice(0, QUICK_SELECT_COUNT).map((r) => r.founder.id))
    );
  };

  const clearSelection = () => setSelectedIds(new Set());

  const selectedDraftedCount = [...selectedIds].filter((id) => draftedFounderIds.has(id)).length;
  const selectedNewCount = selectedIds.size - selectedDraftedCount;
  // Matches the workspace: founders already in Outreach skip review unless they are all that's selected.
  const selectedUntrackedCount = [...selectedIds].filter((id) => !outreachByFounderId.has(id)).length;
  const reviewCount = selectedUntrackedCount > 0 ? selectedUntrackedCount : selectedIds.size;

  const startDrafting = () => {
    if (selectedIds.size === 0 || batchRunning) return;
    onDraftSelected([...selectedIds]);
    clearSelection();
  };

  // Instant (0ms) keyboard navigation + `/` & `⌘K` search shortcuts
  useEffect(() => {
    if (keyboardDisabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      // A dialog that just closed may have handled this key already (⌘/Ctrl+Enter
      // approves in the review queue); its listener can attach mid-event.
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTextInput =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "/" && !isTextInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (!isTextInput && selectedIds.size > 0) {
          setSelectedIds(new Set());
        }
        if (activeRowIndex !== -1) {
          setActiveRowIndex(-1);
        }
        if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredAndSorted.length === 0) return;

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
        const prevIdx = activeRowIndex <= 0 ? 0 : activeRowIndex - 1;
        setActiveRowIndex(prevIdx);
        rowRefs.current[prevIdx]?.scrollIntoView({ block: "nearest" });
        return;
      }

      if (
        e.key === "Enter" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        activeRowIndex >= 0 &&
        activeRowIndex < filteredAndSorted.length &&
        tag !== "button" &&
        tag !== "select" &&
        tag !== "a"
      ) {
        e.preventDefault();
        rowButtonRefs.current[activeRowIndex]?.focus();
        onSelectFounder(filteredAndSorted[activeRowIndex]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keyboardDisabled, activeRowIndex, filteredAndSorted, onSelectFounder, selectedIds.size]);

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

  const sortLabel =
    sortBy === "best-match"
      ? "best match"
      : sortBy === "newest-stage"
        ? "earliest stage"
        : "company A–Z";

  return (
    <div className={cn("animate-fade-up space-y-5", (selectedIds.size > 0 || batchRunning) && "pb-20")}>
      {/* Screen-reader live region announcing filter counts */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {filteredAndSorted.length}{" "}
        {filteredAndSorted.length === 1 ? "founder" : "founders"} shown
      </div>

      {/* Editorial Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] text-balance text-foreground">
              People
            </h1>
            <Badge variant="neutral">
              {filteredAndSorted.length === founders.length
                ? `${filteredAndSorted.length} ranked`
                : `${filteredAndSorted.length} of ${founders.length} shown`}
            </Badge>
          </div>
          <p className="mt-1 max-w-[65ch] text-pretty text-[13px] text-secondary-fg">
            Scored across{" "}
            <span className="tabular-data font-medium text-foreground">
              {stats.startupCount} Indian startups
            </span>{" "}
            by shared college, ex-company, stack, interest, and role fit.
            <span className="hidden lg:inline">
              {" "}
              Use{" "}
              <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-xs text-secondary-fg">
                ↑
              </kbd>{" "}
              <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-xs text-secondary-fg">
                ↓
              </kbd>{" "}
              and{" "}
              <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-xs text-secondary-fg">
                Enter
              </kbd>{" "}
              to inspect any dossier.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
        {pendingReviewCount > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onReviewPending}
            className="min-h-[44px] sm:min-h-[38px]"
          >
            <Inbox className="size-3.5" aria-hidden="true" />
            Review {pendingReviewCount} draft{pendingReviewCount === 1 ? "" : "s"}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={selectTop}
          disabled={filteredAndSorted.length === 0 || batchRunning}
          className="min-h-[44px] sm:min-h-[38px]"
        >
          <ListChecks className="size-3.5" aria-hidden="true" />
          Select top {Math.min(QUICK_SELECT_COUNT, filteredAndSorted.length) || QUICK_SELECT_COUNT}
        </Button>

        {/* Active Profile Switcher Chip */}
        <button
          type="button"
          onClick={onEditBackground}
          className="pressable hover-border inline-flex min-h-[44px] max-w-full shrink-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-[var(--shadow-card)] sm:min-h-[38px]"
        >
          <span
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-ink"
            aria-hidden="true"
          >
            {getInitials(profile.name)}
          </span>
          <span className="truncate font-semibold text-foreground">
            {profile.name}
          </span>
          <span className="hidden truncate text-muted-foreground sm:inline">
            · {primaryCredential}
          </span>
          <span className="ml-0.5 shrink-0 font-semibold text-brand-ink">
            Edit profile
          </span>
        </button>
        </div>
      </div>

      {/* Warm Tray -> Card Filter Bar */}
      <Tray>
        <TrayCard className="p-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            {/* Instant Search */}
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                role="searchbox"
                aria-label="Search founders, startups, colleges, companies, or skills"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search founder, startup, skill…"
                className="reach-input h-10 w-full rounded-lg pl-9 pr-10 text-base sm:h-9 sm:text-sm"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="pressable absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              ) : (
                <kbd
                  title="Press / or ⌘K to focus search"
                  className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-border bg-subtle px-1.5 py-0.5 font-mono text-xs font-medium leading-none text-muted-foreground sm:inline-block"
                >
                  /
                </kbd>
              )}
            </div>

            {/* Dropdown Filters */}
            <div className="grid grid-cols-2 gap-2 lg:flex lg:items-center">
              <div className="relative">
                <select
                  aria-label="Filter by sector"
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  className="reach-select h-10 w-full appearance-none rounded-lg pl-2.5 pr-7 text-base font-medium sm:h-9 sm:pl-3 sm:pr-8 sm:text-xs lg:w-auto"
                >
                  <option value="all">Sectors ({sectorOptions.length})</option>
                  {sectorOptions.map(([sec, count]) => (
                    <option key={sec} value={sec}>
                      {sec} ({count})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground sm:right-2.5"
                  aria-hidden="true"
                />
              </div>

              <div className="relative">
                <select
                  aria-label="Filter by stage"
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  className="reach-select h-10 w-full appearance-none rounded-lg pl-2.5 pr-7 text-base font-medium sm:h-9 sm:pl-3 sm:pr-8 sm:text-xs lg:w-auto"
                >
                  <option value="all">All Stages</option>
                  {STARTUP_STAGES.filter((st) => stats.stages[st]).map((st) => (
                    <option key={st} value={st}>
                      {st} ({stats.stages[st]})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground sm:right-2.5"
                  aria-hidden="true"
                />
              </div>

              <div className="relative">
                <select
                  aria-label="Filter by city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="reach-select h-10 w-full appearance-none rounded-lg pl-2.5 pr-7 text-base font-medium sm:h-9 sm:pl-3 sm:pr-8 sm:text-xs lg:w-auto"
                >
                  <option value="all">All Cities</option>
                  {cityOptions.map(([c, count]) => (
                    <option key={c} value={c}>
                      {c} ({count})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground sm:right-2.5"
                  aria-hidden="true"
                />
              </div>

              <div className="relative">
                <SlidersHorizontal
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <select
                  aria-label="Sort founders"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortMode)}
                  className="reach-select h-10 w-full appearance-none rounded-lg pl-8 pr-7 text-base font-medium sm:h-9 sm:pr-8 sm:text-xs lg:w-auto"
                >
                  <option value="best-match">Best Match</option>
                  <option value="newest-stage">Earliest Stage</option>
                  <option value="company-az">Company A–Z</option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground sm:right-2.5"
                  aria-hidden="true"
                />
              </div>

              {hasActiveFilters && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={clearFilters}
                  className="col-span-2 lg:col-span-1"
                >
                  <FilterX className="size-3.5" aria-hidden="true" />
                  Clear
                </Button>
              )}
            </div>
          </div>
        </TrayCard>
      </Tray>

      {/* Empty State */}
      {filteredAndSorted.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center shadow-[var(--shadow-card)]">
          <p className="text-sm font-semibold text-foreground">
            No founders match the current filters
          </p>
          <p className="mt-1 text-xs text-secondary-fg">
            Try clearing a filter or broadening your search term.
          </p>
          <Button variant="primary" size="md" onClick={clearFilters} className="mt-4">
            <FilterX className="size-4" aria-hidden="true" />
            Reset all filters
          </Button>
        </div>
      ) : (
        <>
          {/* Desktop Ranked Table (table-fixed preserved, calm bordered panel) */}
          <div className="hidden overflow-x-clip rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] lg:block">
            <table className="w-full table-fixed border-collapse text-left">
              <caption className="sr-only">
                Ranked Indian startup founders matched to your background
              </caption>
              <thead className="sticky top-14 z-10">
                <tr className="border-b border-border bg-subtle/95 text-xs font-medium tracking-[-0.008em] text-muted-foreground backdrop-blur-sm">
                  <th scope="col" className="w-[36px] rounded-tl-2xl py-3 pl-3 pr-0 xl:w-[44px] xl:pl-4">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label={
                        visibleSelectedCount > 0
                          ? "Clear selection of shown founders"
                          : `Select shown founders (up to ${MAX_BATCH_SIZE})`
                      }
                      checked={allVisibleSelected}
                      onChange={toggleSelectVisible}
                      disabled={batchRunning}
                      className="size-4 cursor-pointer accent-brand align-middle disabled:cursor-not-allowed"
                    />
                  </th>
                  <th scope="col" className="w-[40px] py-3 pl-1.5 pr-1.5 xl:w-[48px] xl:pl-2 xl:pr-2">
                    Rank
                  </th>
                  <th scope="col" className="w-[20%] px-2.5 py-3 xl:w-[22%] xl:px-3">
                    Founder
                  </th>
                  <th scope="col" className="w-[18%] px-2.5 py-3 xl:w-[20%] xl:px-3">
                    Startup &amp; Stage
                  </th>
                  <th scope="col" className="w-[84px] px-2 py-3 xl:w-[112px] xl:px-3">
                    City
                  </th>
                  <th scope="col" className="min-w-[170px] px-2.5 py-3 xl:px-3">
                    Shared Ground
                  </th>
                  <th scope="col" className="w-[120px] px-2 py-3 xl:w-[132px] xl:px-3">
                    Signal
                  </th>
                  <th
                    scope="col"
                    className="w-[132px] rounded-tr-2xl py-3 pl-2 pr-3 text-right xl:w-[148px] xl:pl-3 xl:pr-4"
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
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
                  const isSelected = selectedIds.has(founder.id);

                  return (
                    <tr
                      key={founder.id}
                      ref={(el) => {
                        rowRefs.current[idx] = el;
                      }}
                      onClick={() => {
                        setActiveRowIndex(idx);
                        rowButtonRefs.current[idx]?.focus();
                        onSelectFounder(item);
                      }}
                      data-active={isKeyboardActive ? "true" : "false"}
                      className={cn(
                        "group cursor-pointer",
                        isKeyboardActive
                          ? "bg-brand-soft/60 shadow-[inset_3px_0_0_var(--brand)]"
                          : isSelected
                            ? "bg-brand-soft/35"
                            : "hover-surface"
                      )}
                    >
                      {/* Select for batch drafting */}
                      <td
                        className="overflow-hidden py-3 pl-3 pr-0 xl:pl-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${founder.name}`}
                          checked={isSelected}
                          onChange={() => toggleSelected(founder.id)}
                          disabled={batchRunning || (!isSelected && selectionFull)}
                          title={!isSelected && selectionFull ? `Up to ${MAX_BATCH_SIZE} per batch` : undefined}
                          className="size-4 cursor-pointer accent-brand align-middle disabled:cursor-not-allowed"
                        />
                      </td>

                      {/* Rank */}
                      <td className="tabular-data overflow-hidden py-3 pl-1.5 pr-1.5 font-mono text-xs font-medium text-muted-foreground xl:pl-2 xl:pr-2">
                        {String(idx + 1).padStart(2, "0")}
                      </td>

                      {/* Founder — semantic focusable trigger for keyboard Tab + focus restore */}
                      <th scope="row" className="overflow-hidden px-2.5 py-3 text-left font-normal xl:px-3">
                        <button
                          ref={(el) => {
                            rowButtonRefs.current[idx] = el;
                          }}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.currentTarget.focus();
                            setActiveRowIndex(idx);
                            onSelectFounder(item);
                          }}
                          className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          <span
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                              avatarToneForId(founder.id)
                            )}
                            aria-hidden="true"
                          >
                            {getInitials(founder.name)}
                          </span>
                          <span className="min-w-0 flex-1 overflow-hidden">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="min-w-0 truncate text-[13px] font-semibold leading-tight tracking-[-0.015em] text-foreground group-hover:text-brand-ink">
                                {founder.name}
                              </span>
                              {statusMeta && (
                                <span
                                  title={`Outreach status: ${statusMeta.label}`}
                                  className={cn(
                                    "size-2 shrink-0 rounded-full",
                                    statusMeta.dotClass
                                  )}
                                />
                              )}
                            </span>
                            <span className="mt-0.5 block truncate text-xs leading-tight text-secondary-fg">
                              {founder.role}
                            </span>
                          </span>
                        </button>
                      </th>

                      {/* Startup & Stage */}
                      <td className="overflow-hidden px-2.5 py-3 xl:px-3">
                        <div className="min-w-0 overflow-hidden">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="min-w-0 truncate text-[13px] font-medium leading-tight text-foreground">
                              {startup.name}
                            </span>
                            <Badge
                              variant={getStageBadgeVariant(startup.stage)}
                              shape="tag"
                              className="shrink-0"
                            >
                              {startup.stage}
                            </Badge>
                          </div>
                          <p className="mt-0.5 truncate text-xs leading-tight text-muted-foreground">
                            {startup.sector} · {startup.teamSize}
                          </p>
                        </div>
                      </td>

                      {/* City */}
                      <td className="overflow-hidden px-2 py-3 text-xs text-secondary-fg xl:px-3">
                        <span className="block truncate">{startup.city}</span>
                      </td>

                      {/* Shared Ground */}
                      <td className="overflow-hidden px-2.5 py-3 xl:px-3" title={fullSharedTitle}>
                        <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden">
                          {desktopPills.visible.map((pill) => (
                            <span
                              key={pill}
                              className="min-w-0 truncate rounded-lg border border-brand/20 bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink"
                            >
                              {pill}
                            </span>
                          ))}
                          {desktopPills.overflow > 0 && (
                            <span
                              title={fullSharedTitle}
                              className="tabular-data inline-flex shrink-0 items-center rounded-lg border border-border bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-secondary-fg"
                            >
                              +{desktopPills.overflow}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Signal Meter */}
                      <td className="overflow-hidden px-2 py-3 xl:px-3">
                        <SignalMeter
                          score={match.score}
                          breakdown={match.breakdown}
                          size="sm"
                        />
                      </td>

                      {/* Action — calm secondary outline button */}
                      <td className="overflow-hidden py-3 pl-2 pr-3 text-right xl:pl-3 xl:pr-4">
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={
                            outreach || hasDraft
                              ? `Open draft for ${founder.name}`
                              : `Draft email to ${founder.name}`
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            onDraftEmail(item);
                          }}
                          className="hover:border-foreground/40"
                        >
                          <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                          <span>{outreach || hasDraft ? "Open draft" : "Draft email"}</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Quiet Instrument Table Footer */}
            <div className="flex items-center justify-between border-t border-border bg-subtle px-4 py-2.5 text-xs text-muted-foreground">
              <span>
                Showing{" "}
                <span className="tabular-data font-mono font-medium text-secondary-fg">
                  {filteredAndSorted.length}
                </span>{" "}
                of{" "}
                <span className="tabular-data font-mono font-medium text-secondary-fg">
                  {founders.length}
                </span>{" "}
                founders · sorted by {sortLabel}
              </span>
              <span>Tick founders to draft several at once · click a row to open its dossier</span>
            </div>
          </div>

          {/* Mobile / Tablet Card Grid — ZERO nested interactive elements! */}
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
              const isSelected = selectedIds.has(founder.id);

              return (
                <article
                  key={founder.id}
                  className={cn(
                    "hover-border relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]",
                    isSelected ? "border-brand/45 bg-brand-soft/25" : "border-border"
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <label className="relative z-10 -m-2 flex size-10 shrink-0 cursor-pointer items-center justify-center">
                          <input
                            type="checkbox"
                            aria-label={`Select ${founder.name}`}
                            checked={isSelected}
                            onChange={() => toggleSelected(founder.id)}
                            disabled={batchRunning || (!isSelected && selectionFull)}
                            className="size-4 cursor-pointer accent-brand disabled:cursor-not-allowed"
                          />
                        </label>
                        <span className="tabular-data shrink-0 font-mono text-xs font-medium text-muted-foreground">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                            avatarToneForId(founder.id)
                          )}
                          aria-hidden="true"
                        >
                          {getInitials(founder.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="min-w-0 text-sm font-semibold text-foreground">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.currentTarget.focus();
                                onSelectFounder(item);
                              }}
                              className="block w-full cursor-pointer truncate text-left after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                            >
                              {founder.name}
                            </button>
                          </h2>
                          <div className="truncate text-xs text-secondary-fg">
                            {founder.role}
                          </div>
                        </div>
                      </div>

                      <SignalMeter
                        score={match.score}
                        breakdown={match.breakdown}
                        size="sm"
                        align="right"
                        className="shrink-0 pt-0.5"
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-secondary-fg">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Building2
                          className="size-3.5 text-muted-foreground"
                          aria-hidden="true"
                        />
                        {startup.name}
                      </span>
                      <Badge variant={getStageBadgeVariant(startup.stage)} shape="tag">
                        {startup.stage}
                      </Badge>
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <MapPin className="size-3.5" aria-hidden="true" />
                        {startup.city}
                      </span>
                    </div>

                    <div className="mt-3 flex max-w-full flex-wrap gap-1.5">
                      {pills.visible.map((pill) => (
                        <span
                          key={pill}
                          className="max-w-full truncate rounded-lg border border-brand/20 bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink"
                        >
                          {pill}
                        </span>
                      ))}
                      {pills.overflow > 0 && (
                        <span className="tabular-data rounded-lg border border-border bg-muted px-2 py-0.5 font-mono text-xs font-medium text-secondary-fg">
                          +{pills.overflow}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                    {statusMeta ? (
                      <Badge variant={statusMeta.badgeVariant} dot>
                        {statusMeta.label}
                      </Badge>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        Inspect dossier
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </span>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={
                        outreach || hasDraft
                          ? `Open draft for ${founder.name}`
                          : `Draft email to ${founder.name}`
                      }
                      onClick={() => onDraftEmail(item)}
                      className="relative z-10 min-h-[40px]"
                    >
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{outreach || hasDraft ? "Open draft" : "Draft email"}</span>
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {selectedIds.size > 0 && !batchRunning && (
        <FloatingBar role="region" aria-label="Selected founders">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">
              <span className="tabular-data">{selectedIds.size}</span> selected
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {selectionFull
                ? `${MAX_BATCH_SIZE} is the most per batch`
                : selectedDraftedCount > 0
                  ? `${selectedDraftedCount} already drafted, kept as they are`
                  : "You review every email before it goes anywhere"}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={clearSelection}>
            Clear
          </Button>
          <Button variant="primary" size="sm" onClick={startDrafting}>
            <Sparkles className="size-3.5" aria-hidden="true" />
            {selectedNewCount > 0
              ? `Draft ${selectedNewCount} email${selectedNewCount === 1 ? "" : "s"}`
              : `Review ${reviewCount} draft${reviewCount === 1 ? "" : "s"}`}
          </Button>
        </FloatingBar>
      )}
    </div>
  );
}
