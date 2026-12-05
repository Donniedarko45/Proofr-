"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  FileUp,
  Loader2,
  Plus,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { SAMPLE_PROFILES } from "@/lib/sample-profiles";
import { type OptionalSettings, toLlmConfigPayload } from "@/lib/storage";
import {
  STARTUP_STAGES,
  type StartupStage,
  type UserProfile,
} from "@/lib/types";
import { cn, uniqueStrings } from "@/lib/utils";

interface BackgroundViewProps {
  profile: UserProfile;
  onProfileChange: (profile: UserProfile) => void;
  onContinueToPeople: () => void;
  rankedCount: number;
  startupCount: number;
  topMatchScore?: number;
  settings: OptionalSettings;
}

const QUICK_ROLE_OPTIONS = [
  "Founding Engineer",
  "Full-Stack Engineer",
  "Backend Engineer",
  "AI / ML Engineer",
  "Product Engineer",
  "Frontend Engineer",
];

interface EditableChipGroupProps {
  label: string;
  items: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
  accent?: boolean;
}

function EditableChipGroup({
  label,
  items,
  placeholder,
  onChange,
  accent = false,
}: EditableChipGroupProps) {
  const [inputValue, setInputValue] = useState("");

  const addItem = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    onChange(uniqueStrings([...items, trimmed]));
    setInputValue("");
  };

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
  };

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
          {label}
        </span>
        <span className="tabular-data text-[11px] text-[var(--ink-muted)]">
          {items.length}
        </span>
      </div>
      <div className="flex max-w-full flex-wrap gap-1.5">
        {items.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className={cn(
              "inline-flex max-w-full items-center gap-1 overflow-hidden rounded-md px-2 py-1 text-[12.5px] font-medium leading-snug",
              accent
                ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                : "border border-[var(--border-hairline)] bg-[var(--surface-muted)] text-[var(--ink-primary)]"
            )}
          >
            <span className="min-w-0 truncate">{item}</span>
            <button
              type="button"
              onClick={() => removeItem(idx)}
              aria-label={`Remove ${item}`}
              className="mapped-transition ml-0.5 shrink-0 rounded p-0.5 opacity-65 hover:bg-black/10 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="mapped-transition w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={addItem}
          disabled={!inputValue.trim()}
          className="mapped-transition inline-flex h-[31px] shrink-0 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>
    </div>
  );
}

export function BackgroundView({
  profile,
  onProfileChange,
  onContinueToPeople,
  rankedCount,
  startupCount,
  topMatchScore,
  settings,
}: BackgroundViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseNotice, setParseNotice] = useState<string | null>(null);

  // Paste + 3 Quick Context Questions state
  const [pastedResume, setPastedResume] = useState("");
  const [quickRoles, setQuickRoles] = useState<string[]>(profile.targetRoles);
  const [quickStages, setQuickStages] = useState<StartupStage[]>(
    profile.targetStages
  );
  const [proudestProject, setProudestProject] = useState("");

  const activePresetId = SAMPLE_PROFILES.find(
    (p) => p.profile.name === profile.name && p.profile.email === profile.email
  )?.id;

  const handleFileUpload = async (file: File) => {
    setParseError(null);
    setParseNotice(null);

    if (file.size > 5 * 1024 * 1024) {
      setParseError("File exceeds the 5 MB limit. Upload a compact PDF or TXT CV.");
      return;
    }

    setIsParsing(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const overrides: Partial<UserProfile> = {};
      if (quickRoles.length > 0) overrides.targetRoles = quickRoles;
      if (quickStages.length > 0) overrides.targetStages = quickStages;
      if (proudestProject.trim()) overrides.projects = [proudestProject.trim()];
      if (Object.keys(overrides).length > 0) {
        formData.append("overrides", JSON.stringify(overrides));
      }

      const llmConfig = toLlmConfigPayload(settings);
      if (llmConfig) {
        formData.append("llmConfig", JSON.stringify(llmConfig));
      }

      const response = await fetch("/api/parse-cv", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        ok: boolean;
        profile?: UserProfile;
        error?: string;
        meta?: { source: string; charCount: number };
      };

      if (!response.ok || !data.ok || !data.profile) {
        setParseError(data.error ?? "Failed to parse the uploaded CV.");
        return;
      }

      onProfileChange(data.profile);
      setQuickRoles(data.profile.targetRoles);
      setQuickStages(data.profile.targetStages);
      setParseNotice(
        `Parsed ${file.name} (${data.meta?.charCount.toLocaleString() ?? 0} chars) locally. Review extracted facts below.`
      );
    } catch {
      setParseError("Network error while parsing CV. Please try again.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleParsePasteAndAnswers = async () => {
    setParseError(null);
    setParseNotice(null);

    if (!pastedResume.trim() && !proudestProject.trim()) {
      setParseError("Paste your resume/bio text or describe your proudest project first.");
      return;
    }

    setIsParsing(true);
    try {
      const overrides: Partial<UserProfile> = {
        targetRoles: quickRoles.length > 0 ? quickRoles : undefined,
        targetStages: quickStages.length > 0 ? quickStages : undefined,
        projects: proudestProject.trim() ? [proudestProject.trim()] : undefined,
      };
      if (!pastedResume.trim() && profile.name) {
        overrides.name = profile.name;
      }

      const response = await fetch("/api/parse-cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: pastedResume.trim(),
          overrides,
          llmConfig: toLlmConfigPayload(settings),
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        profile?: UserProfile;
        error?: string;
      };

      if (!response.ok || !data.ok || !data.profile) {
        setParseError(data.error ?? "Could not extract profile from text.");
        return;
      }

      onProfileChange(data.profile);
      setParseNotice("Extracted structured profile from your resume and context answers.");
    } catch {
      setParseError("Network error while extracting profile.");
    } finally {
      setIsParsing(false);
    }
  };

  const toggleQuickRole = (role: string) => {
    setQuickRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const toggleQuickStage = (stage: StartupStage) => {
    setQuickStages((prev) =>
      prev.includes(stage) ? prev.filter((s) => s !== stage) : [...prev, stage]
    );
  };

  const toggleProfileStage = (stage: StartupStage) => {
    const next = profile.targetStages.includes(stage)
      ? profile.targetStages.filter((s) => s !== stage)
      : [...profile.targetStages, stage];
    onProfileChange({ ...profile, targetStages: next });
  };

  return (
    <div className="animate-fade-up space-y-8 pb-20 md:pb-12">
      {/* Editorial Hero Header */}
      <section className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-7 pt-2 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1 text-[12px] font-medium text-[var(--ink-secondary)] shadow-[var(--shadow-card)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span>
              Zero-key local workspace · {startupCount} curated Indian startups · {rankedCount} founders
            </span>
          </div>
          <h1 className="font-editorial text-[36px] font-medium leading-[1.08] tracking-[-0.02em] text-[var(--ink-primary)] sm:text-[46px]">
            Map your background to India&apos;s best startup founders.
          </h1>
          <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
            Upload your CV, paste your bio, or pick a sample builder persona. Reach extracts your real
            background transparently, ranks founders by shared context, and drafts anti-fluff cold emails
            grounded strictly in verified facts.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onContinueToPeople}
            className="mapped-transition inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-[13.5px] font-medium text-white shadow-xs hover:bg-[var(--accent-hover)]"
          >
            <span className="tabular-data">View {rankedCount} Ranked Founders</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* 1-Click Sample Builder Personas */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
              1-Click Sample Builder Personas
            </h2>
            <p className="text-[12.5px] text-[var(--ink-secondary)]">
              Jump straight in to test live ranking, shared alma mater/company matching, and grounded email drafts.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {SAMPLE_PROFILES.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onProfileChange(preset.profile);
                  setQuickRoles(preset.profile.targetRoles);
                  setQuickStages(preset.profile.targetStages);
                  setParseError(null);
                  setParseNotice(
                    `Loaded ${preset.label}'s profile — ${rankedCount} founders re-ranked instantly.`
                  );
                }}
                className={cn(
                  "mapped-transition group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border p-4 text-left shadow-[var(--shadow-card)]",
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--surface-card)] ring-1 ring-[var(--accent)]/25"
                    : "border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]"
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
                      {preset.label}
                    </span>
                    {isSelected ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">
                        <Check className="h-3 w-3" />
                        Active
                      </span>
                    ) : (
                      <span className="text-[11.5px] font-medium text-[var(--accent-ink)] opacity-0 mapped-transition group-hover:opacity-100">
                        Use persona →
                      </span>
                    )}
                  </div>
                  <div className="mt-1 inline-block rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)]">
                    {preset.badge}
                  </div>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                    {preset.description}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap gap-1 border-t border-[var(--border-hairline)] pt-2.5">
                  {preset.profile.skills.slice(0, 4).map((skill) => (
                    <span
                      key={skill}
                      className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ink-muted)]"
                    >
                      {skill}
                    </span>
                  ))}
                  <span className="tabular-data rounded px-1 py-0.5 text-[10.5px] text-[var(--ink-muted)]">
                    +{preset.profile.skills.length - 4}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main 2-Column Workspace: Left = Upload/Paste, Right = What Reach Extracted */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Upload CV OR Paste Resume + 3 Questions */}
        <section className="min-w-0 space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-4 py-2.5">
              <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                Add Your Background
              </span>
              <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
                <button
                  type="button"
                  onClick={() => setInputMode("upload")}
                  className={cn(
                    "mapped-transition rounded px-2.5 py-1 text-[12px] font-medium",
                    inputMode === "upload"
                      ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  )}
                >
                  Upload PDF / TXT
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("paste")}
                  className={cn(
                    "mapped-transition rounded px-2.5 py-1 text-[12px] font-medium",
                    inputMode === "paste"
                      ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  )}
                >
                  Paste + 3 Questions
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {inputMode === "upload" ? (
                <>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void handleFileUpload(file);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    className={cn(
                      "mapped-transition flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-5 py-9 text-center",
                      isDragging
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]/70"
                        : "border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:border-[var(--accent)] hover:bg-[var(--surface-muted)]/50"
                    )}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleFileUpload(file);
                        e.target.value = "";
                      }}
                    />
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--accent-ink)] shadow-xs">
                      {isParsing ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <FileUp className="h-5 w-5" />
                      )}
                    </div>
                    <p className="mt-3 text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      {isParsing
                        ? "Parsing your resume locally..."
                        : "Drag and drop your resume, or click to browse"}
                    </p>
                    <p className="mt-1 text-[12px] text-[var(--ink-muted)]">
                      Supports PDF, TXT, or Markdown up to 5 MB · Parsed locally via unpdf
                    </p>
                  </div>

                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3 text-[12px] text-[var(--ink-secondary)]">
                    <span className="font-medium text-[var(--ink-primary)]">
                      No upfront OAuth wall:
                    </span>{" "}
                    Reach extracts your colleges, past companies, tech stack, and shipped projects immediately so you can verify every input before seeing ranked founders.
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-[12px] font-semibold text-[var(--ink-primary)]">
                      Paste Resume or Bio Text
                    </label>
                    <textarea
                      rows={5}
                      value={pastedResume}
                      onChange={(e) => setPastedResume(e.target.value)}
                      placeholder="Paste your resume text, LinkedIn About section, or quick builder bio (education, companies, stack, projects)..."
                      className="mapped-transition w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-2.5 text-[13px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)]"
                    />
                  </div>

                  {/* 3 Quick Context Questions Resumes Miss */}
                  <div className="space-y-3 border-t border-[var(--border-hairline)] pt-3">
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                      3 Quick Context Questions (What resumes miss)
                    </p>

                    <div>
                      <label className="mb-1.5 block text-[12px] font-medium text-[var(--ink-secondary)]">
                        1. Target roles you&apos;re aiming for
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_ROLE_OPTIONS.map((role) => {
                          const active = quickRoles.includes(role);
                          return (
                            <button
                              key={role}
                              type="button"
                              onClick={() => toggleQuickRole(role)}
                              className={cn(
                                "mapped-transition rounded-md border px-2 py-1 text-[11.5px] font-medium",
                                active
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                  : "border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                              )}
                            >
                              {role}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[12px] font-medium text-[var(--ink-secondary)]">
                        2. Preferred startup stages
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {STARTUP_STAGES.map((stage) => {
                          const active = quickStages.includes(stage);
                          return (
                            <button
                              key={stage}
                              type="button"
                              onClick={() => toggleQuickStage(stage)}
                              className={cn(
                                "mapped-transition rounded-md border px-2 py-1 text-[11.5px] font-medium",
                                active
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                  : "border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                              )}
                            >
                              {stage}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[12px] font-medium text-[var(--ink-secondary)]">
                        3. Proudest thing you&apos;ve built (1 line)
                      </label>
                      <input
                        type="text"
                        value={proudestProject}
                        onChange={(e) => setProudestProject(e.target.value)}
                        placeholder="e.g. Shipped a sub-200ms Hindi voice bot in Next.js + WebRTC with 1.2k users"
                        className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)]"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleParsePasteAndAnswers()}
                    disabled={isParsing}
                    className="mapped-transition inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {isParsing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Extracting facts...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Extract &amp; Rank Founders
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Status & Error Alerts */}
              {parseError && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--sem-danger)]/30 bg-[var(--sem-danger-soft)] p-3 text-[12.5px] text-[var(--sem-danger)]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{parseError}</span>
                </div>
              )}

              {parseNotice && !parseError && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--sem-success)]/25 bg-[var(--sem-success-soft)] p-3 text-[12.5px] text-[var(--sem-success)]">
                  <UserCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{parseNotice}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Right Column: "What Reach Extracted" Transparency Card */}
        <section className="min-w-0 lg:col-span-7">
          <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-5 py-3">
              <div>
                <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
                  What Reach extracted
                </h2>
                <p className="text-[12px] text-[var(--ink-secondary)]">
                  Every match score and email draft uses only these verified facts — edit anything live.
                </p>
              </div>
              {typeof topMatchScore === "number" && (
                <span className="tabular-data rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--accent-ink)]">
                  Top match {topMatchScore}/100
                </span>
              )}
            </div>

            <div className="space-y-5 p-5">
              {/* Identity Fields */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    Name
                  </label>
                  <input
                    type="text"
                    value={profile.name}
                    onChange={(e) =>
                      onProfileChange({
                        ...profile,
                        name: e.target.value || "Builder",
                      })
                    }
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[13.5px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    Your Email (for Safe Test-Send)
                  </label>
                  <input
                    type="email"
                    value={profile.email}
                    onChange={(e) =>
                      onProfileChange({ ...profile, email: e.target.value })
                    }
                    placeholder="you@gmail.com"
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    Headline
                  </label>
                  <input
                    type="text"
                    value={profile.headline}
                    onChange={(e) =>
                      onProfileChange({ ...profile, headline: e.target.value })
                    }
                    placeholder="Full-Stack & Applied AI Builder"
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[13px] text-[var(--ink-primary)] focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    Location
                  </label>
                  <input
                    type="text"
                    value={profile.location}
                    onChange={(e) =>
                      onProfileChange({ ...profile, location: e.target.value })
                    }
                    placeholder="Bengaluru / Remote"
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[13px] text-[var(--ink-primary)] focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              {/* Structured Editable Chip Groups */}
              <div className="grid gap-5 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
                <EditableChipGroup
                  label="Education"
                  items={profile.education}
                  placeholder="e.g. IIT Delhi (B.Tech CS)"
                  accent
                  onChange={(education) =>
                    onProfileChange({ ...profile, education })
                  }
                />
                <EditableChipGroup
                  label="Past Companies"
                  items={profile.pastCompanies}
                  placeholder="e.g. Razorpay, Flipkart"
                  accent
                  onChange={(pastCompanies) =>
                    onProfileChange({ ...profile, pastCompanies })
                  }
                />
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-4">
                <EditableChipGroup
                  label="Skills & Tech Stack"
                  items={profile.skills}
                  placeholder="Add skill (TypeScript, Go, PyTorch, UPI...)"
                  onChange={(skills) => onProfileChange({ ...profile, skills })}
                />
              </div>

              <div className="grid gap-5 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
                <EditableChipGroup
                  label="Interests & Domains"
                  items={profile.interests}
                  placeholder="e.g. Voice AI, Fintech, DevTools"
                  onChange={(interests) =>
                    onProfileChange({ ...profile, interests })
                  }
                />
                <EditableChipGroup
                  label="Target Roles"
                  items={profile.targetRoles}
                  placeholder="e.g. Founding Engineer"
                  onChange={(targetRoles) =>
                    onProfileChange({ ...profile, targetRoles })
                  }
                />
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-4">
                <EditableChipGroup
                  label="Shipped Projects (Proof-of-work cited in cold emails)"
                  items={profile.projects}
                  placeholder="Add a concrete project (Name — what you built + metric)"
                  onChange={(projects) =>
                    onProfileChange({ ...profile, projects })
                  }
                />
              </div>

              {/* Target Stages */}
              <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
                <span className="block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Target Startup Stages
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {STARTUP_STAGES.map((stage) => {
                    const active = profile.targetStages.includes(stage);
                    return (
                      <button
                        key={stage}
                        type="button"
                        onClick={() => toggleProfileStage(stage)}
                        className={cn(
                          "mapped-transition rounded-md border px-2.5 py-1 text-[12px] font-medium",
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        {stage}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Card Footer CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-5 py-3.5">
              <p className="text-[12px] text-[var(--ink-secondary)]">
                Matches update live across all{" "}
                <span className="tabular-data font-semibold text-[var(--ink-primary)]">
                  {startupCount}
                </span>{" "}
                startups as you edit.
              </p>
              <button
                type="button"
                onClick={onContinueToPeople}
                className="mapped-transition inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <span className="tabular-data">View {rankedCount} Ranked Founders</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
