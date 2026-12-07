"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Kanban,
  Mail,
  MessageSquareCheck,
  Pencil,
  Table2,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tray, TrayCard, TrayHeader } from "@/components/ui/tray";
import {
  exportOutreachAsCsv,
  exportOutreachAsJson,
} from "@/lib/storage";
import {
  type Founder,
  OUTREACH_STATUSES,
  type OutreachRecord,
  type OutreachStatus,
  type Startup,
} from "@/lib/types";
import { cn, formatShortDate, getInitials } from "@/lib/utils";

interface OutreachViewProps {
  records: OutreachRecord[];
  startups: Startup[];
  founders: Founder[];
  onUpdateRecord: (
    recordId: string,
    updater: (record: OutreachRecord) => OutreachRecord
  ) => void;
  onOpenStudioForFounder: (founderId: string) => void;
  onGoToPeople: () => void;
}

const STATUS_META: Record<
  OutreachStatus,
  { label: string; dotClass: string; tickClass: string }
> = {
  drafted: {
    label: "Drafted",
    dotClass: "bg-muted-foreground",
    tickClass: "bg-muted-foreground/55",
  },
  test_sent: {
    label: "Test Sent",
    dotClass: "bg-info",
    tickClass: "bg-info",
  },
  replied: {
    label: "Replied",
    dotClass: "bg-success",
    tickClass: "bg-success",
  },
  interviewing: {
    label: "Interviewing",
    dotClass: "bg-brand",
    tickClass: "bg-brand",
  },
  archived: {
    label: "Archived",
    dotClass: "bg-border-strong",
    tickClass: "bg-border-strong",
  },
};

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function isFollowUpDue(record: OutreachRecord): boolean {
  if (!record.followUpDate) return false;
  if (
    record.status === "replied" ||
    record.status === "interviewing" ||
    record.status === "archived"
  ) {
    return false;
  }
  const today = new Date().toISOString().slice(0, 10);
  return record.followUpDate <= today;
}

const TOTAL_TICKS = 48;

export function OutreachView({
  records,
  startups,
  founders,
  onUpdateRecord,
  onOpenStudioForFounder,
  onGoToPeople,
}: OutreachViewProps) {
  const [viewMode, setViewMode] = useState<"board" | "table">("board");
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(
    null
  );

  const startupById = useMemo(
    () => new Map(startups.map((s) => [s.id, s])),
    [startups]
  );
  const founderById = useMemo(
    () => new Map(founders.map((f) => [f.id, f])),
    [founders]
  );

  const kpis = useMemo(() => {
    const counts: Record<OutreachStatus, number> = {
      drafted: 0,
      test_sent: 0,
      replied: 0,
      interviewing: 0,
      archived: 0,
    };
    let followUpsDue = 0;
    let scheduledFollowUps = 0;
    for (const r of records) {
      counts[r.status] += 1;
      if (r.followUpDate) scheduledFollowUps += 1;
      if (isFollowUpDue(r)) followUpsDue += 1;
    }
    const positiveCount = counts.replied + counts.interviewing;
    const responseRate =
      records.length > 0 ? Math.round((positiveCount / records.length) * 100) : 0;

    return {
      total: records.length,
      counts,
      drafted: counts.drafted,
      testSent: counts.test_sent,
      replied: counts.replied,
      interviewing: counts.interviewing,
      positiveCount,
      responseRate,
      followUpsDue,
      scheduledFollowUps,
    };
  }, [records]);

  // Build 48 proportional pipeline ticks for the signature activity strip
  const pipelineTicks = useMemo(() => {
    if (kpis.total === 0) {
      return Array.from({ length: TOTAL_TICKS }, (_, idx) => ({
        idx,
        status: null as OutreachStatus | null,
      }));
    }

    const activeStatuses = OUTREACH_STATUSES.filter((s) => kpis.counts[s] > 0);
    const ticks: Array<{ idx: number; status: OutreachStatus | null }> = [];
    let remaining = TOTAL_TICKS;

    activeStatuses.forEach((status, sIdx) => {
      const count = kpis.counts[status];
      const isLast = sIdx === activeStatuses.length - 1;
      const share = isLast
        ? remaining
        : Math.max(1, Math.round((count / kpis.total) * TOTAL_TICKS));
      const actual = Math.min(remaining, share);
      for (let i = 0; i < actual; i += 1) {
        ticks.push({ idx: ticks.length, status });
      }
      remaining -= actual;
    });

    while (ticks.length < TOTAL_TICKS) {
      ticks.push({ idx: ticks.length, status: null });
    }
    return ticks;
  }, [kpis]);

  const handleStatusChange = (
    recordId: string,
    nextStatus: OutreachStatus,
    noteText?: string
  ) => {
    onUpdateRecord(recordId, (rec) => {
      if (rec.status === nextStatus) return rec;
      return {
        ...rec,
        status: nextStatus,
        history: [
          ...rec.history,
          {
            status: nextStatus,
            timestamp: new Date().toISOString(),
            note: noteText ?? `Moved to ${STATUS_META[nextStatus].label}`,
          },
        ],
      };
    });
  };

  const handleFollowUpChange = (recordId: string, dateStr: string) => {
    onUpdateRecord(recordId, (rec) => ({
      ...rec,
      followUpDate: dateStr || undefined,
    }));
  };

  const handleNotesChange = (recordId: string, notes: string) => {
    onUpdateRecord(recordId, (rec) => ({ ...rec, notes }));
  };

  const handleReplySummaryChange = (recordId: string, replySummary: string) => {
    onUpdateRecord(recordId, (rec) => ({
      ...rec,
      replySummary: replySummary || undefined,
    }));
  };

  return (
    <div className="animate-fade-up space-y-6">
      {/* Editorial Header + Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] text-balance text-foreground">
            Outreach Tracker
          </h1>
          <p className="mt-1 max-w-[65ch] text-pretty text-[13px] text-secondary-fg">
            Track drafts, Ethereal test sends, follow-up cadences, replies, and interview momentum in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            value={viewMode}
            onChange={setViewMode}
            ariaLabel="Choose outreach view layout"
            options={[
              {
                value: "board",
                label: "Pipeline Board",
                icon: <Kanban className="size-3.5" aria-hidden="true" />,
              },
              {
                value: "table",
                label: "Table",
                icon: <Table2 className="size-3.5" aria-hidden="true" />,
              },
            ]}
          />

          <Button
            variant="secondary"
            size="sm"
            disabled={records.length === 0}
            onClick={() => exportOutreachAsCsv(records, startups, founders)}
          >
            <Download className="size-3.5" aria-hidden="true" />
            Export CSV
          </Button>

          <Button
            variant="secondary"
            size="sm"
            disabled={records.length === 0}
            onClick={() => exportOutreachAsJson(records, startups, founders)}
          >
            <Download className="size-3.5" aria-hidden="true" />
            JSON
          </Button>
        </div>
      </div>

      {/* Warm Tray -> Card KPI Telemetry Strip + 48-Tick Pipeline Activity Strip */}
      <Tray className="space-y-1.5">
        <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Total Tracked */}
          <TrayCard className="p-4">
            <div className="text-xs font-medium text-muted-foreground">
              Total Tracked
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={cn(
                  "tabular-data font-mono text-[24px] font-semibold leading-none tracking-tight",
                  kpis.total === 0 ? "text-muted-foreground" : "text-foreground"
                )}
              >
                {kpis.total}
              </span>
              <span className="text-xs text-muted-foreground">
                {kpis.total === 0
                  ? "No active threads"
                  : `${kpis.drafted} drafted`}
              </span>
            </div>
          </TrayCard>

          {/* KPI 2: Test Sent */}
          <TrayCard className="p-4">
            <div className="text-xs font-medium text-muted-foreground">
              Test Sent
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={cn(
                  "tabular-data font-mono text-[24px] font-semibold leading-none tracking-tight",
                  kpis.testSent === 0 ? "text-muted-foreground" : "text-info-ink"
                )}
              >
                {kpis.testSent}
              </span>
              <span className="text-xs text-muted-foreground">
                {kpis.total > 0 ? `of ${kpis.total} tracked` : "Ethereal / SMTP"}
              </span>
            </div>
          </TrayCard>

          {/* KPI 3: Replied & Interviewing */}
          <TrayCard className="p-4">
            <div className="text-xs font-medium text-muted-foreground">
              Replied &amp; Interviewing
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={cn(
                  "tabular-data font-mono text-[24px] font-semibold leading-none tracking-tight",
                  kpis.positiveCount === 0
                    ? "text-muted-foreground"
                    : "text-success-ink"
                )}
              >
                {kpis.positiveCount}
              </span>
              <span className="tabular-data text-xs text-muted-foreground">
                {kpis.total > 0
                  ? `${kpis.responseRate}% response`
                  : "0% response"}
              </span>
            </div>
          </TrayCard>

          {/* KPI 4: Follow-ups Due */}
          <TrayCard className="p-4">
            <div className="text-xs font-medium text-muted-foreground">
              Follow-ups Due
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={cn(
                  "tabular-data font-mono text-[24px] font-semibold leading-none tracking-tight",
                  kpis.followUpsDue === 0
                    ? "text-muted-foreground"
                    : "text-warning-ink"
                )}
              >
                {kpis.followUpsDue}
              </span>
              <span className="text-xs text-muted-foreground">
                {kpis.followUpsDue > 0 ? "Action needed today" : "All caught up"}
              </span>
            </div>
          </TrayCard>
        </div>

        {/* Signature 48-Tick Pipeline Activity Strip */}
        <TrayCard className="space-y-2.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-[-0.01em] text-foreground">
              Pipeline Activity Strip · 48-Tick Composition
            </span>
            <span className="tabular-data text-xs text-muted-foreground">
              {kpis.scheduledFollowUps > 0
                ? `${kpis.scheduledFollowUps} follow-up${kpis.scheduledFollowUps === 1 ? "" : "s"} scheduled · ${kpis.followUpsDue} due`
                : "7d / 14d follow-up cadence ready"}
            </span>
          </div>

          <div
            role="img"
            aria-label={
              kpis.total === 0
                ? "Pipeline empty: 0 contacts tracked across 5 stages"
                : `Pipeline composition across ${kpis.total} contacts: ${kpis.drafted} drafted, ${kpis.testSent} test sent, ${kpis.replied} replied, ${kpis.interviewing} interviewing, ${kpis.counts.archived} archived`
            }
            className="grid h-5 grid-cols-[repeat(48,minmax(0,1fr))] gap-[2px]"
          >
            {pipelineTicks.map((tick) => (
              <span
                key={tick.idx}
                title={
                  tick.status
                    ? `${STATUS_META[tick.status].label}: ${kpis.counts[tick.status]}`
                    : "No outreach tracked yet"
                }
                className={cn(
                  "block h-full rounded-[2px]",
                  tick.status ? STATUS_META[tick.status].tickClass : "bg-muted"
                )}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {OUTREACH_STATUSES.map((st) => (
                <span key={st} className="inline-flex items-center gap-1.5">
                  <span
                    className={cn("size-2 rounded-full", STATUS_META[st].dotClass)}
                    aria-hidden="true"
                  />
                  <span className="text-secondary-fg">
                    {STATUS_META[st].label}
                  </span>
                  <span
                    className={cn(
                      "tabular-data font-mono font-medium",
                      kpis.counts[st] === 0
                        ? "text-muted-foreground"
                        : "text-foreground"
                    )}
                  >
                    {kpis.counts[st]}
                  </span>
                </span>
              ))}
            </div>
            <span className="text-xs text-muted-foreground">
              {kpis.total === 0 ? (
                "Draft or test-send from People to populate"
              ) : (
                <>
                  <span className="tabular-data font-mono font-medium text-secondary-fg">
                    {kpis.total}
                  </span>{" "}
                  total
                </>
              )}
            </span>
          </div>
        </TrayCard>
      </Tray>

      {/* Empty State */}
      {records.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center shadow-[var(--shadow-card)]">
          <div className="mx-auto flex size-11 items-center justify-center rounded-xl border border-border bg-subtle text-brand-ink">
            <Mail className="size-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-foreground">
            No outreach tracked yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-pretty text-[13px] text-secondary-fg">
            Pick a top-matched founder from People, generate a grounded email, and save a draft or send a safe test email to see it appear in your pipeline.
          </p>
          <Button
            variant="primary"
            size="md"
            onClick={onGoToPeople}
            className="mt-5"
          >
            <Users className="size-4" aria-hidden="true" />
            Browse Ranked Founders
          </Button>
        </div>
      ) : viewMode === "board" ? (
        /* Pipeline Board View (5 Warm Tray Columns, >=250px each on desktop with horizontal scroll) */
        <div className="-mx-1 overflow-x-auto px-1 pb-2">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[repeat(5,minmax(250px,1fr))]">
          {OUTREACH_STATUSES.map((status) => {
            const colRecords = records.filter((r) => r.status === status);
            const meta = STATUS_META[status];
            return (
              <Tray key={status} className="flex min-w-0 flex-col p-2">
                <TrayHeader className="min-w-0 px-2.5 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn("size-2 shrink-0 rounded-full", meta.dotClass)}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[13px] font-semibold text-foreground">
                      {meta.label}
                    </span>
                  </div>
                  <span className="tabular-data shrink-0 rounded-full bg-card px-2 py-0.5 font-mono text-xs font-medium text-secondary-fg shadow-[var(--shadow-card)]">
                    {colRecords.length}
                  </span>
                </TrayHeader>

                <div className="min-w-0 flex-1 space-y-2 pt-1">
                  {colRecords.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border/80 bg-card/45 px-3 py-6 text-center text-xs text-muted-foreground">
                      No contacts
                    </div>
                  ) : (
                    colRecords.map((rec) => {
                      const founder = founderById.get(rec.founderId);
                      const startup = startupById.get(rec.startupId);
                      const due = isFollowUpDue(rec);
                      const isEditing = editingCardId === rec.id;
                      const historyOpen = expandedHistoryId === rec.id;
                      const editPanelId = `outreach-edit-${rec.id}`;
                      const historyPanelId = `outreach-history-${rec.id}`;
                      const founderName = founder?.name ?? rec.founderId;
                      const startupName = startup?.name ?? rec.startupId;

                      return (
                        <article
                          key={rec.id}
                          className="min-w-0 space-y-2.5 overflow-hidden rounded-xl border border-border bg-card p-3 shadow-[var(--shadow-card)]"
                        >
                          {/* Line 1: Founder & Startup + Edit toggle */}
                          <div className="flex min-w-0 items-start justify-between gap-1.5">
                            <div className="flex min-w-0 flex-1 items-center gap-1.5">
                              <span
                                className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-subtle text-[11px] font-semibold text-foreground"
                                aria-hidden="true"
                              >
                                {getInitials(founderName)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div
                                  title={founderName}
                                  className="truncate text-[13px] font-semibold leading-tight text-foreground"
                                >
                                  {founderName}
                                </div>
                                <div
                                  title={startupName}
                                  className="truncate text-xs leading-tight text-secondary-fg"
                                >
                                  {startupName}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                aria-expanded={isEditing}
                                aria-controls={editPanelId}
                                onClick={() =>
                                  setEditingCardId(isEditing ? null : rec.id)
                                }
                                aria-label={
                                  isEditing
                                    ? `Finish editing ${founderName}`
                                    : `Edit ${founderName}`
                                }
                                className={cn(
                                  "pressable inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium sm:min-h-[32px] sm:min-w-0 sm:px-1.5",
                                  isEditing
                                    ? "bg-brand-soft text-brand-ink"
                                    : "hover-muted text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {isEditing ? (
                                  <>
                                    <Check
                                      className="size-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>Done</span>
                                  </>
                                ) : (
                                  <>
                                    <Pencil
                                      className="size-3 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>Edit</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Line 2: Scannable Subject Line */}
                          <p className="line-clamp-2 min-w-0 break-words text-xs font-medium leading-snug text-secondary-fg [overflow-wrap:anywhere]">
                            {rec.subject}
                          </p>

                          {/* Line 3: Compact Follow-up chip + Reply/Notes preview */}
                          {!isEditing &&
                            (rec.followUpDate || rec.replySummary || rec.notes) && (
                              <div className="min-w-0 space-y-1.5">
                                {(rec.followUpDate || rec.replySummary) && (
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    {rec.followUpDate && (
                                      <Badge
                                        variant={due ? "warning" : "neutral"}
                                        shape="tag"
                                        className="max-w-full font-mono"
                                      >
                                        <CalendarClock
                                          className="size-3 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span className="truncate">
                                          {rec.followUpDate}
                                        </span>
                                      </Badge>
                                    )}
                                    {due && (
                                      <Badge variant="warning" shape="tag">
                                        Due
                                      </Badge>
                                    )}
                                    {rec.replySummary && (
                                      <Badge
                                        variant="success"
                                        shape="tag"
                                        className="max-w-full truncate"
                                      >
                                        {rec.replySummary}
                                      </Badge>
                                    )}
                                  </div>
                                )}
                                {rec.notes && (
                                  <p className="min-w-0 truncate text-xs text-muted-foreground">
                                    {rec.notes}
                                  </p>
                                )}
                              </div>
                            )}

                          {/* Expandable Inline Edit Controls */}
                          {isEditing && (
                            <div
                              id={editPanelId}
                              className="min-w-0 space-y-2.5 border-t border-border pt-2.5"
                            >
                              <div className="space-y-2">
                                <div className="relative min-w-0">
                                  <select
                                    aria-label={`Change status for ${founderName}`}
                                    value={rec.status}
                                    onChange={(e) =>
                                      handleStatusChange(
                                        rec.id,
                                        e.target.value as OutreachStatus
                                      )
                                    }
                                    className="reach-select h-10 w-full appearance-none rounded-lg pl-2.5 pr-8 text-base font-medium sm:h-8 sm:text-xs"
                                  >
                                    {OUTREACH_STATUSES.map((st) => (
                                      <option key={st} value={st}>
                                        {STATUS_META[st].label}
                                      </option>
                                    ))}
                                  </select>
                                  <ChevronDown
                                    className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                </div>

                                {rec.status !== "replied" &&
                                  rec.status !== "interviewing" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStatusChange(
                                          rec.id,
                                          "replied",
                                          "Marked replied via quick action"
                                        )
                                      }
                                      title="Mark Replied"
                                      className="pressable inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-success-soft px-2.5 text-xs font-semibold text-success-ink hover:opacity-85 sm:min-h-[32px]"
                                    >
                                      <MessageSquareCheck
                                        className="size-3.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                      Mark Replied
                                    </button>
                                  )}
                              </div>

                              <div className="min-w-0 space-y-1.5">
                                <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 text-xs text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    <CalendarClock
                                      className="size-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                    Follow-up
                                  </span>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleFollowUpChange(rec.id, addDaysIso(7))
                                      }
                                      className="pressable min-h-[44px] cursor-pointer rounded-md border border-border bg-subtle px-3 font-mono text-xs text-secondary-fg hover:border-brand hover:text-brand-ink sm:min-h-[32px] sm:px-2"
                                    >
                                      +7d
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleFollowUpChange(rec.id, addDaysIso(14))
                                      }
                                      className="pressable min-h-[44px] cursor-pointer rounded-md border border-border bg-subtle px-3 font-mono text-xs text-secondary-fg hover:border-brand hover:text-brand-ink sm:min-h-[32px] sm:px-2"
                                    >
                                      +14d
                                    </button>
                                  </div>
                                </div>
                                <input
                                  type="date"
                                  aria-label={`Follow-up date for ${founderName}`}
                                  value={rec.followUpDate ?? ""}
                                  onChange={(e) =>
                                    handleFollowUpChange(rec.id, e.target.value)
                                  }
                                  className="reach-input tabular-data h-9 w-full rounded-lg px-2.5 font-mono text-base sm:h-8 sm:text-xs"
                                />
                              </div>

                              <div className="min-w-0 space-y-1.5">
                                <textarea
                                  rows={2}
                                  aria-label={`Notes for ${founderName}`}
                                  value={rec.notes}
                                  onChange={(e) =>
                                    handleNotesChange(rec.id, e.target.value)
                                  }
                                  placeholder="Add call notes, links, or next step…"
                                  className="reach-input w-full rounded-lg p-2 text-base sm:text-xs"
                                />
                                {(rec.status === "replied" ||
                                  rec.status === "interviewing" ||
                                  rec.replySummary) && (
                                  <input
                                    type="text"
                                    aria-label={`Reply summary for ${founderName}`}
                                    value={rec.replySummary ?? ""}
                                    onChange={(e) =>
                                      handleReplySummaryChange(
                                        rec.id,
                                        e.target.value
                                      )
                                    }
                                    placeholder="Reply summary (e.g. ‘Intro call Thu 4pm’)"
                                    className="reach-input h-9 w-full rounded-lg px-2.5 text-base sm:h-8 sm:text-xs"
                                  />
                                )}
                              </div>
                            </div>
                          )}

                          {/* Footer Meta Row: History toggle + Preview link */}
                          <div className="flex min-w-0 items-center justify-between gap-1.5 border-t border-border pt-2 text-xs">
                            <button
                              type="button"
                              aria-expanded={historyOpen}
                              aria-controls={historyPanelId}
                              onClick={() =>
                                setExpandedHistoryId(
                                  historyOpen ? null : rec.id
                                )
                              }
                              className={cn(
                                "pressable inline-flex min-h-[44px] min-w-0 cursor-pointer items-center gap-1 rounded-md px-1.5 font-medium transition-colors sm:min-h-[32px] sm:px-1",
                                historyOpen
                                  ? "bg-subtle text-foreground"
                                  : "text-muted-foreground hover:bg-subtle hover:text-foreground"
                              )}
                            >
                              <span className="truncate">History</span>
                              <span className="tabular-data shrink-0 font-mono text-muted-foreground">
                                ({rec.history.length})
                              </span>
                              {historyOpen ? (
                                <ChevronUp
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronDown
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </button>

                            {rec.previewUrl && (
                              <a
                                href={rec.previewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-md px-1 font-medium text-success-ink hover:underline sm:min-h-[32px] sm:px-0.5"
                              >
                                Preview
                                <ExternalLink
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                              </a>
                            )}
                          </div>

                          {/* Timestamped Status History */}
                          {historyOpen && (
                            <div
                              id={historyPanelId}
                              className="min-w-0 overflow-hidden rounded-xl border border-border bg-subtle text-xs"
                            >
                              <ol className="divide-y divide-border">
                                {rec.history.length === 0 ? (
                                  <li className="px-2.5 py-2 text-muted-foreground">
                                    No status updates yet.
                                  </li>
                                ) : (
                                  rec.history.map((h, i) => (
                                    <li
                                      key={`${h.timestamp}-${i}`}
                                      className="min-w-0 px-2.5 py-2"
                                    >
                                      <div className="flex min-w-0 items-baseline justify-between gap-2">
                                        <span className="min-w-0 truncate font-semibold text-foreground">
                                          {STATUS_META[h.status].label}
                                        </span>
                                        <time
                                          dateTime={h.timestamp}
                                          className="tabular-data shrink-0 font-mono text-xs text-muted-foreground"
                                        >
                                          {formatShortDate(h.timestamp)}
                                        </time>
                                      </div>
                                      {h.note && (
                                        <p className="mt-0.5 min-w-0 break-words leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                                          {h.note}
                                        </p>
                                      )}
                                    </li>
                                  ))
                                )}
                              </ol>
                            </div>
                          )}

                          {/* Primary Card Action */}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenStudioForFounder(rec.founderId)
                            }
                            className="pressable flex min-h-[44px] w-full min-w-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-subtle px-2.5 text-xs font-semibold text-brand-ink transition-colors hover:border-brand/40 hover:bg-brand-soft sm:min-h-[32px]"
                          >
                            <span className="truncate">Open studio →</span>
                          </button>
                        </article>
                      );
                    })
                  )}
                </div>
              </Tray>
            );
          })}
          </div>
        </div>
      ) : (
        /* Table View */
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[840px] border-collapse text-left">
            <caption className="sr-only">
              Tracked founder outreach records, statuses, and follow-up dates
            </caption>
            <thead>
              <tr className="border-b border-border bg-subtle text-xs font-medium tracking-[-0.008em] text-muted-foreground">
                <th scope="col" className="py-3 pl-4 pr-3">
                  Founder &amp; Startup
                </th>
                <th scope="col" className="px-3 py-3">
                  Subject
                </th>
                <th scope="col" className="px-3 py-3">
                  Status
                </th>
                <th scope="col" className="px-3 py-3">
                  Follow-Up
                </th>
                <th scope="col" className="px-3 py-3">
                  Notes / Reply
                </th>
                <th scope="col" className="py-3 pl-3 pr-4 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {records.map((rec) => {
                const founder = founderById.get(rec.founderId);
                const startup = startupById.get(rec.startupId);
                const due = isFollowUpDue(rec);

                return (
                  <tr key={rec.id} className="hover-surface">
                    <th scope="row" className="py-3 pl-4 pr-3 text-left font-normal">
                      <div className="text-[13px] font-semibold text-foreground">
                        {founder?.name ?? rec.founderId}
                      </div>
                      <div className="text-xs text-secondary-fg">
                        {startup?.name ?? rec.startupId}
                        {rec.sentAt && (
                          <span className="tabular-data ml-1.5 text-muted-foreground">
                            · Sent {formatShortDate(rec.sentAt)}
                          </span>
                        )}
                      </div>
                    </th>

                    <td className="max-w-[240px] px-3 py-3">
                      <div className="truncate text-xs font-medium text-foreground">
                        {rec.subject}
                      </div>
                      {rec.previewUrl && (
                        <a
                          href={rec.previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-success-ink hover:underline"
                        >
                          Ethereal Preview{" "}
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <div className="relative">
                          <select
                            aria-label={`Status for ${founder?.name ?? rec.founderId}`}
                            value={rec.status}
                            onChange={(e) =>
                              handleStatusChange(
                                rec.id,
                                e.target.value as OutreachStatus
                              )
                            }
                            className="reach-select h-8 appearance-none rounded-lg pl-2.5 pr-7 text-xs font-medium"
                          >
                            {OUTREACH_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </div>
                        {rec.status !== "replied" &&
                          rec.status !== "interviewing" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleStatusChange(
                                  rec.id,
                                  "replied",
                                  "Marked replied from table view"
                                )
                              }
                              className="pressable inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-success-soft px-2.5 text-xs font-semibold text-success-ink"
                            >
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                              Replied
                            </button>
                          )}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="date"
                          aria-label={`Follow-up date for ${founder?.name ?? rec.founderId}`}
                          value={rec.followUpDate ?? ""}
                          onChange={(e) =>
                            handleFollowUpChange(rec.id, e.target.value)
                          }
                          className={cn(
                            "reach-input tabular-data h-8 rounded-lg px-2 font-mono text-xs",
                            due &&
                              "border-warning bg-warning-soft text-warning-ink"
                          )}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleFollowUpChange(rec.id, addDaysIso(7))
                          }
                          className="pressable h-8 cursor-pointer rounded-lg border border-border bg-subtle px-2 font-mono text-xs text-secondary-fg hover:border-brand hover:text-brand-ink"
                        >
                          +7d
                        </button>
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="text"
                        aria-label={`Notes for ${founder?.name ?? rec.founderId}`}
                        value={rec.notes}
                        onChange={(e) =>
                          handleNotesChange(rec.id, e.target.value)
                        }
                        placeholder="Add note…"
                        className="reach-input h-8 w-full min-w-[160px] rounded-lg px-2.5 text-xs"
                      />
                    </td>

                    <td className="py-3 pl-3 pr-4 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onOpenStudioForFounder(rec.founderId)}
                      >
                        <Mail className="size-3.5" aria-hidden="true" />
                        Studio
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
