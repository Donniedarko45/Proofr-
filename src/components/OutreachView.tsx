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
  History,
  Kanban,
  Mail,
  MessageSquareCheck,
  Pencil,
  Table2,
  Users,
} from "lucide-react";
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
  { label: string; pillClass: string; headerAccent: string }
> = {
  drafted: {
    label: "Drafted",
    pillClass: "bg-[var(--surface-muted)] text-[var(--ink-secondary)]",
    headerAccent: "bg-[var(--ink-muted)]",
  },
  test_sent: {
    label: "Test Sent",
    pillClass: "bg-[var(--sem-info-soft)] text-[var(--sem-info)]",
    headerAccent: "bg-[var(--sem-info)]",
  },
  replied: {
    label: "Replied",
    pillClass: "bg-[var(--sem-success-soft)] text-[var(--sem-success)]",
    headerAccent: "bg-[var(--sem-success)]",
  },
  interviewing: {
    label: "Interviewing",
    pillClass: "bg-[var(--accent-soft)] text-[var(--accent-ink)]",
    headerAccent: "bg-[var(--accent)]",
  },
  archived: {
    label: "Archived",
    pillClass: "bg-[var(--surface-muted)] text-[var(--ink-muted)]",
    headerAccent: "bg-[var(--border-strong)]",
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
    for (const r of records) {
      counts[r.status] += 1;
      if (isFollowUpDue(r)) followUpsDue += 1;
    }
    return {
      total: records.length,
      drafted: counts.drafted,
      testSent: counts.test_sent,
      replied: counts.replied,
      interviewing: counts.interviewing,
      followUpsDue,
    };
  }, [records]);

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
    <div className="animate-fade-up space-y-6 pb-20 md:pb-12">
      {/* Header + Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            Outreach Tracker
          </h1>
          <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
            Track drafts, Ethereal test sends, follow-up cadences, replies, and interview momentum in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5 shadow-[var(--shadow-card)]">
            <button
              type="button"
              onClick={() => setViewMode("board")}
              className={cn(
                "pressable inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium",
                viewMode === "board"
                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              )}
            >
              <Kanban className="h-3.5 w-3.5" />
              Pipeline Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={cn(
                "pressable inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium",
                viewMode === "table"
                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              )}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => exportOutreachAsCsv(records, startups, founders)}
            className="pressable hover-border inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => exportOutreachAsJson(records, startups, founders)}
            className="pressable hover-border inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* KPI Strip: muted at 0, semantic color only when > 0 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {(
          [
            { label: "Total Tracked", value: kpis.total, tone: "primary" },
            { label: "Drafted", value: kpis.drafted, tone: "primary" },
            { label: "Test Sent", value: kpis.testSent, tone: "info" },
            { label: "Replied", value: kpis.replied, tone: "success" },
            { label: "Interviewing", value: kpis.interviewing, tone: "accent" },
            { label: "Follow-ups Due", value: kpis.followUpsDue, tone: "warning" },
          ] as const
        ).map((kpi) => {
          const valueClass =
            kpi.value === 0
              ? "text-[var(--ink-muted)]"
              : kpi.tone === "success"
                ? "text-[var(--sem-success)]"
                : kpi.tone === "accent"
                  ? "text-[var(--accent-ink)]"
                  : kpi.tone === "warning"
                    ? "text-[var(--sem-warning)]"
                    : kpi.tone === "info"
                      ? "text-[var(--sem-info)]"
                      : "text-[var(--ink-primary)]";

          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-3 shadow-[var(--shadow-card)]"
            >
              <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                {kpi.label}
              </div>
              <div
                className={cn(
                  "tabular-data mt-1 font-mono text-[22px] font-semibold leading-none",
                  valueClass
                )}
              >
                {kpi.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Empty State */}
      {records.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-12 text-center shadow-[var(--shadow-card)]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
            <Mail className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-[15px] font-semibold text-[var(--ink-primary)]">
            No outreach tracked yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-[var(--ink-secondary)]">
            Pick a top-matched founder from People, generate a grounded email, and save a draft or send a safe test email to see it appear in your pipeline.
          </p>
          <button
            type="button"
            onClick={onGoToPeople}
            className="pressable mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <Users className="h-4 w-4" />
            Browse Ranked Founders
          </button>
        </div>
      ) : viewMode === "board" ? (
        /* Pipeline Board View (5 Columns — Calm Scannable Summary Cards) */
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {OUTREACH_STATUSES.map((status) => {
            const colRecords = records.filter((r) => r.status === status);
            const meta = STATUS_META[status];
            return (
              <div
                key={status}
                className="flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn("h-2 w-2 rounded-full", meta.headerAccent)}
                    />
                    <span className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                      {meta.label}
                    </span>
                  </div>
                  <span className="tabular-data rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-secondary)]">
                    {colRecords.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 p-2.5">
                  {colRecords.length === 0 ? (
                    <div className="rounded-lg bg-[var(--surface-muted)]/55 px-3 py-6 text-center text-[11.5px] text-[var(--ink-muted)]">
                      No contacts
                    </div>
                  ) : (
                    colRecords.map((rec) => {
                      const founder = founderById.get(rec.founderId);
                      const startup = startupById.get(rec.startupId);
                      const due = isFollowUpDue(rec);
                      const isEditing = editingCardId === rec.id;
                      const historyOpen = expandedHistoryId === rec.id;

                      return (
                        <div
                          key={rec.id}
                          className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3 shadow-[var(--shadow-card)]"
                        >
                          {/* Line 1: Founder & Startup + Due pill + Edit toggle */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[10.5px] font-semibold text-[var(--ink-primary)]">
                                {getInitials(founder?.name ?? rec.founderId)}
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-[13px] font-semibold leading-tight text-[var(--ink-primary)]">
                                  {founder?.name ?? rec.founderId}
                                </div>
                                <div className="truncate text-[11.5px] leading-tight text-[var(--ink-secondary)]">
                                  {startup?.name ?? rec.startupId}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {due && (
                                <span className="rounded bg-[var(--sem-warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sem-warning)]">
                                  Due
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingCardId(isEditing ? null : rec.id)
                                }
                                aria-label={
                                  isEditing
                                    ? `Finish editing ${founder?.name ?? rec.founderId}`
                                    : `Edit ${founder?.name ?? rec.founderId}`
                                }
                                className={cn(
                                  "pressable inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium",
                                  isEditing
                                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                    : "hover-muted text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                                )}
                              >
                                {isEditing ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    <span>Done</span>
                                  </>
                                ) : (
                                  <>
                                    <Pencil className="h-3 w-3" />
                                    <span>Edit</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Line 2: Scannable Subject Line */}
                          <p className="line-clamp-2 text-[12px] leading-snug font-medium text-[var(--ink-secondary)]">
                            {rec.subject}
                          </p>

                          {/* Line 3: Compact Follow-up chip + 1-line Notes/Reply preview (when not editing) */}
                          {!isEditing && (
                            <div className="space-y-1.5">
                              {(rec.followUpDate || rec.replySummary || rec.notes) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {rec.followUpDate && (
                                    <span
                                      className={cn(
                                        "tabular-data inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-medium",
                                        due
                                          ? "bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]"
                                          : "bg-[var(--surface-muted)] text-[var(--ink-secondary)]"
                                      )}
                                    >
                                      <CalendarClock className="h-3 w-3" />
                                      {rec.followUpDate}
                                    </span>
                                  )}
                                  {rec.replySummary && (
                                    <span className="truncate rounded bg-[var(--sem-success-soft)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--sem-success)]">
                                      {rec.replySummary}
                                    </span>
                                  )}
                                </div>
                              )}
                              {rec.notes && (
                                <p className="truncate text-[11.5px] text-[var(--ink-muted)]">
                                  {rec.notes}
                                </p>
                              )}
                            </div>
                          )}

                          {/* Expandable Inline Edit Controls */}
                          {isEditing && (
                            <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-2.5">
                              {/* Status Selector + Quick Replied */}
                              <div className="flex items-center gap-1.5">
                                <div className="relative flex-1">
                                  <select
                                    aria-label={`Change status for ${founder?.name ?? rec.founderId}`}
                                    value={rec.status}
                                    onChange={(e) =>
                                      handleStatusChange(
                                        rec.id,
                                        e.target.value as OutreachStatus
                                      )
                                    }
                                    className="reach-select h-7 w-full appearance-none rounded-md bg-[var(--surface-subtle)] pl-2 pr-7 text-[11.5px] font-medium text-[var(--ink-primary)]"
                                  >
                                    {OUTREACH_STATUSES.map((st) => (
                                      <option key={st} value={st}>
                                        {STATUS_META[st].label}
                                      </option>
                                    ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--ink-muted)]" />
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
                                      className="pressable inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-[var(--sem-success-soft)] px-2 text-[11px] font-semibold text-[var(--sem-success)] hover:opacity-85"
                                    >
                                      <MessageSquareCheck className="h-3 w-3" />
                                      Replied
                                    </button>
                                  )}
                              </div>

                              {/* Follow-up Date + +7d / +14d */}
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                                  <span className="inline-flex items-center gap-1">
                                    <CalendarClock className="h-3 w-3" />
                                    Follow-up
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleFollowUpChange(rec.id, addDaysIso(7))
                                      }
                                      className="pressable rounded border border-[var(--border-hairline)] px-1.5 py-0.25 font-mono text-[10px] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
                                    >
                                      +7d
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleFollowUpChange(rec.id, addDaysIso(14))
                                      }
                                      className="pressable rounded border border-[var(--border-hairline)] px-1.5 py-0.25 font-mono text-[10px] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
                                    >
                                      +14d
                                    </button>
                                  </div>
                                </div>
                                <input
                                  type="date"
                                  value={rec.followUpDate ?? ""}
                                  onChange={(e) =>
                                    handleFollowUpChange(rec.id, e.target.value)
                                  }
                                  className="reach-input tabular-data h-7 w-full rounded-md bg-[var(--surface-subtle)] px-2 font-mono text-[11px] text-[var(--ink-primary)]"
                                />
                              </div>

                              {/* Notes & Reply Summary */}
                              <div className="space-y-1.5">
                                <textarea
                                  rows={2}
                                  value={rec.notes}
                                  onChange={(e) =>
                                    handleNotesChange(rec.id, e.target.value)
                                  }
                                  placeholder="Add call notes, links, or next step..."
                                  className="reach-input w-full rounded-md bg-[var(--surface-subtle)] p-2 text-[11.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                                />
                                {(rec.status === "replied" ||
                                  rec.status === "interviewing" ||
                                  rec.replySummary) && (
                                  <input
                                    type="text"
                                    value={rec.replySummary ?? ""}
                                    onChange={(e) =>
                                      handleReplySummaryChange(
                                        rec.id,
                                        e.target.value
                                      )
                                    }
                                    placeholder="Reply summary (e.g. 'Intro call Thu 4pm')"
                                    className="reach-input w-full rounded-md bg-[var(--sem-success-soft)]/50 px-2 py-1 text-[11.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                                  />
                                )}
                              </div>
                            </div>
                          )}

                          {/* Footer Actions: Preview URL, History, Open Studio */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2 text-[11.5px]">
                            <div className="flex items-center gap-2">
                              {rec.previewUrl && (
                                <a
                                  href={rec.previewUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-[var(--sem-success)] hover:underline"
                                >
                                  Preview <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedHistoryId(
                                    historyOpen ? null : rec.id
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                              >
                                <History className="h-3 w-3" />
                                <span className="tabular-data">
                                  {rec.history.length}
                                </span>
                                {historyOpen ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onOpenStudioForFounder(rec.founderId)
                              }
                              className="pressable font-medium text-[var(--accent-ink)] hover:underline"
                            >
                              Open studio →
                            </button>
                          </div>

                          {/* Timestamped Status History */}
                          {historyOpen && (
                            <div className="space-y-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-2 text-[11px]">
                              {rec.history.map((h, i) => (
                                <div
                                  key={`${h.timestamp}-${i}`}
                                  className="flex items-start justify-between gap-2"
                                >
                                  <span className="text-[var(--ink-secondary)]">
                                    <strong className="text-[var(--ink-primary)]">
                                      {STATUS_META[h.status].label}:
                                    </strong>{" "}
                                    {h.note}
                                  </span>
                                  <span className="tabular-data shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
                                    {formatShortDate(h.timestamp)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-muted)]/75 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                <th className="py-2.5 pl-4 pr-3">Founder &amp; Startup</th>
                <th className="px-3 py-2.5">Subject</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Follow-Up</th>
                <th className="px-3 py-2.5">Notes / Reply</th>
                <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {records.map((rec) => {
                const founder = founderById.get(rec.founderId);
                const startup = startupById.get(rec.startupId);
                const due = isFollowUpDue(rec);

                return (
                  <tr key={rec.id} className="hover-surface">
                    <td className="py-3 pl-4 pr-3">
                      <div className="font-semibold text-[13px] text-[var(--ink-primary)]">
                        {founder?.name ?? rec.founderId}
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-secondary)]">
                        {startup?.name ?? rec.startupId}
                        {rec.sentAt && (
                          <span className="tabular-data ml-1.5 text-[var(--ink-muted)]">
                            · Sent {formatShortDate(rec.sentAt)}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="max-w-[220px] px-3 py-3">
                      <div className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                        {rec.subject}
                      </div>
                      {rec.previewUrl && (
                        <a
                          href={rec.previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--sem-success)] hover:underline"
                        >
                          Ethereal Preview <ExternalLink className="h-3 w-3" />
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
                            className="reach-select h-7 appearance-none rounded-md bg-[var(--surface-subtle)] pl-2 pr-7 text-[12px] font-medium text-[var(--ink-primary)]"
                          >
                            {OUTREACH_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--ink-muted)]" />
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
                              className="pressable inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md bg-[var(--sem-success-soft)] px-2 text-[11px] font-semibold text-[var(--sem-success)]"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Replied
                            </button>
                          )}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="date"
                          value={rec.followUpDate ?? ""}
                          onChange={(e) =>
                            handleFollowUpChange(rec.id, e.target.value)
                          }
                          className={cn(
                            "reach-input tabular-data h-7 rounded-md px-2 font-mono text-[11px]",
                            due
                              ? "border-[var(--sem-warning)] bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]"
                              : "bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
                          )}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleFollowUpChange(rec.id, addDaysIso(7))
                          }
                          className="pressable rounded border border-[var(--border-hairline)] px-1.5 py-1 font-mono text-[10px] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
                        >
                          +7d
                        </button>
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="text"
                        value={rec.notes}
                        onChange={(e) =>
                          handleNotesChange(rec.id, e.target.value)
                        }
                        placeholder="Add note..."
                        className="reach-input h-7 w-full min-w-[160px] rounded-md bg-[var(--surface-subtle)] px-2 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                      />
                    </td>

                    <td className="py-3 pl-3 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenStudioForFounder(rec.founderId)}
                        className="pressable inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--accent-ink)] hover:border-[var(--accent)]"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Studio
                      </button>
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
