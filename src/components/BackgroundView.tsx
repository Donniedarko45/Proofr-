"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  FileUp,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { ToastInput } from "@/components/Toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SignalMeter } from "@/components/ui/signal-meter";
import { Tray, TrayCard, TrayFooter, TrayHeader } from "@/components/ui/tray";
import { SAMPLE_PROFILES } from "@/lib/sample-profiles";
import { type OptionalSettings, toLlmConfigPayload } from "@/lib/storage";
import {
  type RankedFounder,
  STARTUP_STAGES,
  type StartupStage,
  type UserProfile,
} from "@/lib/types";
import { cn, getInitials, uniqueStrings } from "@/lib/utils";

interface BackgroundViewProps {
  profile: UserProfile;
  onProfileChange: (profile: UserProfile) => void;
  onContinueToPeople: () => void;
  rankedCount: number;
  startupCount: number;
  topMatchScore?: number;
  topMatches: RankedFounder[];
  onSelectTopMatch: (ranked: RankedFounder) => void;
  settings: OptionalSettings;
  onNotify?: (toast: ToastInput) => void;
}

const QUICK_ROLE_OPTIONS = [
  "Founding Engineer",
  "Full-Stack Engineer",
  "Backend Engineer",
  "AI / ML Engineer",
  "Product Engineer",
  "Frontend Engineer",
];

function compactTopReason(ranked: RankedFounder): string {
  const first = ranked.match.sharedFacts[0];
  if (!first) return ranked.match.reasons[0]?.label ?? ranked.startup.sector;
  if (/^shared alma mater:\s*/i.test(first)) {
    return first.replace(/^shared alma mater:\s*/i, "").trim();
  }
  if (/^both worked at\s+/i.test(first)) {
    return `Ex-${first.replace(/^both worked at\s+/i, "").trim()}`;
  }
  if (/^shared stack & domain:\s*/i.test(first)) {
    return first
      .replace(/^shared stack & domain:\s*/i, "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(" · ");
  }
  return first.replace(/^[^:]+:\s*/, "").trim();
}

const AVATAR_TONES = [
  "bg-brand-soft text-brand-ink border-brand/20",
  "bg-info-soft text-info-ink border-info/20",
  "bg-success-soft text-success-ink border-success/20",
];

function avatarToneForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

interface EditableChipGroupProps {
  label: string;
  items: string[];
  placeholder: string;
  addLabel?: string;
  onChange: (next: string[]) => void;
  accent?: boolean;
}

function EditableChipGroup({
  label,
  items,
  placeholder,
  addLabel = "Add",
  onChange,
  accent = false,
}: EditableChipGroupProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formId = useId();

  useEffect(() => {
    if (isAdding) {
      inputRef.current?.focus();
    }
  }, [isAdding]);

  const addItem = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) {
      setIsAdding(false);
      return;
    }
    onChange(uniqueStrings([...items, trimmed]));
    setInputValue("");
    setIsAdding(false);
  };

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
  };

  return (
    <div className="min-w-0 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {label}
          </span>
          <span className="tabular-data rounded-full bg-muted px-2 py-0.5 font-mono text-xs leading-none text-muted-foreground">
            {items.length}
          </span>
        </div>
        <button
          type="button"
          aria-expanded={isAdding}
          aria-controls={formId}
          onClick={() => setIsAdding((prev) => !prev)}
          className="pressable inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-secondary-fg hover-muted hover:text-foreground"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>{addLabel}</span>
        </button>
      </div>

      <div className="flex max-w-full flex-wrap gap-1.5">
        {items.length > 0 ? (
          items.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className={cn(
                "inline-flex max-w-full items-center gap-1.5 overflow-hidden rounded-lg border px-2.5 py-1 text-xs font-medium leading-snug",
                accent
                  ? "border-brand/20 bg-brand-soft text-brand-ink"
                  : "border-border bg-muted text-foreground"
              )}
            >
              <span className="min-w-0 truncate">{item}</span>
              <button
                type="button"
                onClick={() => removeItem(idx)}
                aria-label={`Remove ${item}`}
                className="mapped-transition -mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </span>
          ))
        ) : (
          <span className="text-xs text-muted-foreground">None added yet</span>
        )}
      </div>

      {isAdding && (
        <div id={formId} className="flex items-center gap-2 pt-0.5">
          <input
            ref={inputRef}
            type="text"
            aria-label={`Add ${label}`}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addItem();
              } else if (e.key === "Escape") {
                setInputValue("");
                setIsAdding(false);
              }
            }}
            onBlur={() => {
              if (!inputValue.trim()) {
                setIsAdding(false);
              }
            }}
            placeholder={placeholder}
            className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-8 sm:text-sm"
          />
          <Button
            variant="secondary"
            size="sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={addItem}
            disabled={!inputValue.trim()}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setInputValue("");
              setIsAdding(false);
            }}
            aria-label={`Cancel adding to ${label}`}
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}

interface EditableProjectListProps {
  items: string[];
  onChange: (next: string[]) => void;
}

function EditableProjectList({ items, onChange }: EditableProjectListProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formId = useId();

  useEffect(() => {
    if (isAdding) {
      inputRef.current?.focus();
    }
  }, [isAdding]);

  const addItem = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) {
      setIsAdding(false);
      return;
    }
    onChange(uniqueStrings([...items, trimmed]));
    setInputValue("");
    setIsAdding(false);
  };

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
  };

  return (
    <div className="min-w-0 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Shipped Projects
          </span>
          <span className="tabular-data rounded-full bg-muted px-2 py-0.5 font-mono text-xs leading-none text-muted-foreground">
            {items.length}
          </span>
        </div>
        <button
          type="button"
          aria-expanded={isAdding}
          aria-controls={formId}
          onClick={() => setIsAdding((prev) => !prev)}
          className="pressable inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-secondary-fg hover-muted hover:text-foreground"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Add project</span>
        </button>
      </div>

      {items.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-subtle">
          {items.map((proj, idx) => (
            <li
              key={`${proj}-${idx}`}
              className="group flex items-start justify-between gap-3 px-3.5 py-2.5 text-[13px] leading-relaxed text-foreground"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="tabular-data mt-0.5 shrink-0 font-mono text-xs font-medium text-muted-foreground">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 break-words text-pretty">{proj}</span>
              </div>
              <button
                type="button"
                onClick={() => removeItem(idx)}
                aria-label={`Remove project ${proj}`}
                className="pressable inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground opacity-75 hover-muted hover:text-foreground hover:opacity-100 sm:size-7"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Add shipped projects with concrete metrics so Reach can ground your cold emails in real proof-of-work.
        </p>
      )}

      {isAdding && (
        <div id={formId} className="flex items-center gap-2 pt-0.5">
          <input
            ref={inputRef}
            type="text"
            aria-label="New shipped project"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addItem();
              } else if (e.key === "Escape") {
                setInputValue("");
                setIsAdding(false);
              }
            }}
            onBlur={() => {
              if (!inputValue.trim()) {
                setIsAdding(false);
              }
            }}
            placeholder="Project name — what you built + concrete metric"
            className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-8 sm:text-sm"
          />
          <Button
            variant="secondary"
            size="sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={addItem}
            disabled={!inputValue.trim()}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setInputValue("");
              setIsAdding(false);
            }}
            aria-label="Cancel adding project"
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}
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
  topMatches,
  onSelectTopMatch,
  settings,
  onNotify,
}: BackgroundViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [pastedResume, setPastedResume] = useState("");
  const [quickRoles, setQuickRoles] = useState<string[]>(profile.targetRoles);
  const [quickStages, setQuickStages] = useState<StartupStage[]>(
    profile.targetStages
  );
  const [proudestProject, setProudestProject] = useState("");

  const fieldId = useId();
  const ids = {
    pasteResume: `${fieldId}-paste`,
    proudestProject: `${fieldId}-project`,
    name: `${fieldId}-name`,
    email: `${fieldId}-email`,
    headline: `${fieldId}-headline`,
    location: `${fieldId}-location`,
  };

  const activePresetId = SAMPLE_PROFILES.find(
    (p) => p.profile.name === profile.name && p.profile.email === profile.email
  )?.id;

  const handleFileUpload = async (file: File) => {
    setParseError(null);

    if (file.size > 5 * 1024 * 1024) {
      setParseError(
        "File exceeds the 5 MB limit. Upload a compact PDF or TXT CV."
      );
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
      onNotify?.({
        variant: "success",
        title: "Profile updated",
        description: `Parsed ${file.name} (${data.meta?.charCount.toLocaleString() ?? 0} chars) locally — ${rankedCount} founders re-ranked.`,
      });
    } catch {
      setParseError("Network error while parsing CV. Please try again.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleParsePasteAndAnswers = async () => {
    setParseError(null);

    if (!pastedResume.trim() && !proudestProject.trim()) {
      setParseError(
        "Paste your resume or bio text, or describe your proudest project first."
      );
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
      onNotify?.({
        variant: "success",
        title: "Profile updated",
        description: `Extracted structured facts — ${rankedCount} founders re-ranked.`,
      });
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
    <div className="animate-fade-up space-y-6">
      {/* Editorial Hero Header */}
      <section className="border-b border-border pb-5 pt-1">
        <div className="max-w-2xl">
          <div className="mb-3 inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-card px-3 py-1 font-mono text-xs uppercase tracking-wider text-secondary-fg shadow-[var(--shadow-card)]">
            <span
              className="size-1.5 shrink-0 rounded-full bg-brand motion-safe:animate-pulse"
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">
              {startupCount} Indian startups · {rankedCount} founders
              <span className="hidden sm:inline"> · Zero-key local</span>
            </span>
          </div>

          <h1 className="font-editorial text-[36px] font-medium leading-[1.06] tracking-[-0.025em] text-balance text-foreground sm:text-[44px]">
            Map your background to India’s best startup founders.
          </h1>
          <p className="mt-2.5 max-w-[58ch] text-pretty text-sm leading-relaxed text-secondary-fg sm:text-[15px]">
            Upload your CV, paste a bio, or switch a sample persona. Reach extracts your real facts transparently, scores every founder across 5 dimensions, and drafts zero-fluff cold emails.
          </p>
        </div>
      </section>

      {/* 1-Click Sample Builder Personas */}
      <section className="space-y-3" aria-labelledby="personas-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2
              id="personas-heading"
              className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
            >
              1-Click Sample Builder Personas
            </h2>
            <p className="mt-0.5 text-xs text-secondary-fg">
              Switch personas to watch the 5-bar Signal Meter, shared alma mater &amp; company overlap, and grounded drafts re-rank live.
            </p>
          </div>
        </div>

        <Tray>
          <div className="grid gap-2 md:grid-cols-3">
            {SAMPLE_PROFILES.map((preset) => {
              const isSelected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    onProfileChange(preset.profile);
                    setQuickRoles(preset.profile.targetRoles);
                    setQuickStages(preset.profile.targetStages);
                    setParseError(null);
                    onNotify?.({
                      variant: "success",
                      title: "Persona loaded",
                      description: `${preset.label} — ${rankedCount} founders re-ranked instantly.`,
                    });
                  }}
                  className={cn(
                    "pressable group relative flex min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-xl border p-4 text-left",
                    isSelected
                      ? "border-foreground/25 bg-card shadow-[var(--shadow-card)]"
                      : "border-transparent bg-card/65 hover:border-border hover:bg-card"
                  )}
                >
                  {isSelected && (
                    <span
                      className="absolute inset-y-0 left-0 w-[3px] bg-brand"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                        {preset.label}
                      </span>
                      {isSelected ? (
                        <Badge variant="brand">
                          <Check className="size-3" aria-hidden="true" />
                          Active
                        </Badge>
                      ) : (
                        <span className="mapped-transition text-xs font-medium text-brand-ink opacity-0 group-hover:opacity-100">
                          Use →
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 inline-block rounded-lg bg-muted px-2 py-0.5 text-xs font-medium text-secondary-fg">
                      {preset.badge}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-pretty text-secondary-fg">
                      {preset.description}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-2.5">
                    {preset.profile.skills.slice(0, 3).map((skill) => (
                      <span
                        key={skill}
                        className="rounded-lg bg-subtle px-2 py-0.5 font-mono text-xs text-muted-foreground"
                      >
                        {skill}
                      </span>
                    ))}
                    {preset.profile.skills.length > 3 && (
                      <span className="tabular-data rounded-lg px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                        +{preset.profile.skills.length - 3}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Tray>
      </section>

      {/* Main 2-Column Workspace: Left = Sticky Upload + Live Top 3, Right = What Reach Extracted */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left Column */}
        <section className="min-w-0 space-y-5 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
          {/* Add Your Background Tray */}
          <Tray>
            <TrayHeader>
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Add Your Background
              </span>
              <SegmentedControl
                value={inputMode}
                onChange={setInputMode}
                ariaLabel="Choose CV input mode"
                options={[
                  { value: "upload", label: "Upload CV" },
                  { value: "paste", label: "Paste + 3 Qs" },
                ]}
              />
            </TrayHeader>

            <TrayCard className="space-y-4 p-4">
              {inputMode === "upload" ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                    className="sr-only"
                    aria-label="Upload resume PDF, TXT, or Markdown file"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleFileUpload(file);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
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
                    disabled={isParsing}
                    className={cn(
                      "pressable flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-5 py-8 text-center",
                      isDragging
                        ? "border-brand bg-brand-soft/65"
                        : "hover-accent-border border-input bg-subtle"
                    )}
                  >
                    <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card text-brand-ink shadow-[var(--shadow-card)]">
                      {isParsing ? (
                        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                      ) : (
                        <FileUp className="size-5" aria-hidden="true" />
                      )}
                    </div>
                    <p className="mt-3 text-sm font-semibold text-foreground">
                      {isParsing
                        ? "Parsing your resume locally…"
                        : "Drag and drop your resume, or click to browse"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      PDF, TXT, or Markdown up to 5 MB · Parsed locally via unpdf
                    </p>
                  </button>

                  <p className="text-xs leading-relaxed text-secondary-fg">
                    <span className="font-semibold text-foreground">
                      No OAuth wall:
                    </span>{" "}
                    Reach extracts colleges, past companies, stack, and projects locally so you verify every fact before reaching out.
                  </p>
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor={ids.pasteResume}
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      Paste Resume or Bio Text
                    </label>
                    <textarea
                      id={ids.pasteResume}
                      rows={5}
                      value={pastedResume}
                      onChange={(e) => setPastedResume(e.target.value)}
                      placeholder="Paste your resume text, LinkedIn About section, or quick builder bio (education, companies, stack, projects)…"
                      className="reach-input w-full rounded-xl p-3 text-base leading-relaxed sm:text-sm"
                    />
                  </div>

                  {/* 3 Quick Context Questions Resumes Miss */}
                  <div className="space-y-3 border-t border-border pt-3.5">
                    <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      3 Quick Context Questions
                    </p>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-secondary-fg">
                        1. Target roles you’re aiming for
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_ROLE_OPTIONS.map((role) => {
                          const active = quickRoles.includes(role);
                          return (
                            <button
                              key={role}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleQuickRole(role)}
                              className={cn(
                                "pressable min-h-[34px] cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium sm:min-h-[30px]",
                                active
                                  ? "border-brand/40 bg-brand-soft text-brand-ink"
                                  : "hover-border border-border bg-subtle text-secondary-fg"
                              )}
                            >
                              {role}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-secondary-fg">
                        2. Preferred startup stages
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {STARTUP_STAGES.map((stage) => {
                          const active = quickStages.includes(stage);
                          return (
                            <button
                              key={stage}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleQuickStage(stage)}
                              className={cn(
                                "pressable min-h-[34px] cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium sm:min-h-[30px]",
                                active
                                  ? "border-brand/40 bg-brand-soft text-brand-ink"
                                  : "hover-border border-border bg-subtle text-secondary-fg"
                              )}
                            >
                              {stage}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={ids.proudestProject}
                        className="mb-1.5 block text-xs font-medium text-secondary-fg"
                      >
                        3. Proudest thing you’ve built (1 line)
                      </label>
                      <input
                        id={ids.proudestProject}
                        type="text"
                        value={proudestProject}
                        onChange={(e) => setProudestProject(e.target.value)}
                        placeholder="e.g. Shipped a sub-200ms Hindi voice bot in Next.js + WebRTC"
                        className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                      />
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    className="w-full"
                    onClick={() => void handleParsePasteAndAnswers()}
                    disabled={isParsing}
                  >
                    {isParsing ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        Extracting facts…
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-4" aria-hidden="true" />
                        Extract &amp; Rank Founders
                      </>
                    )}
                  </Button>
                </div>
              )}

              {parseError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-xs text-danger-ink"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{parseError}</span>
                </div>
              )}
            </TrayCard>
          </Tray>

          {/* Signature Device on Screen 1: Live Top 3 Matched Founders Tray */}
          {topMatches.length > 0 && (
            <Tray>
              <TrayHeader>
                <div className="flex items-center gap-2">
                  <span
                    className="size-2 rounded-full bg-success"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Top 3 Live Matches
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onContinueToPeople}
                  className="pressable inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand-ink hover:underline"
                >
                  <span className="tabular-data">View all {rankedCount}</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>
              </TrayHeader>

              <TrayCard className="divide-y divide-border overflow-hidden">
                {topMatches.slice(0, 3).map((item, idx) => (
                  <button
                    key={item.founder.id}
                    type="button"
                    onClick={() => onSelectTopMatch(item)}
                    className="hover-surface flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="tabular-data w-5 shrink-0 font-mono text-xs font-medium text-muted-foreground">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                          avatarToneForId(item.founder.id)
                        )}
                        aria-hidden="true"
                      >
                        {getInitials(item.founder.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-foreground">
                          {item.founder.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-secondary-fg">
                          <span className="truncate">{item.startup.name}</span>
                          <span className="text-muted-foreground" aria-hidden="true">
                            ·
                          </span>
                          <span className="truncate font-medium text-brand-ink">
                            {compactTopReason(item)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <SignalMeter
                      score={item.match.score}
                      breakdown={item.match.breakdown}
                      size="sm"
                      align="right"
                      className="shrink-0"
                    />
                  </button>
                ))}
              </TrayCard>
            </Tray>
          )}
        </section>

        {/* Right Column: "What Reach Extracted" Transparency Tray */}
        <section className="min-w-0 lg:col-span-7">
          <Tray>
            <TrayHeader>
              <div>
                <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                  What Reach extracted
                </h2>
                <p className="text-xs text-secondary-fg">
                  Every score and email draft uses only these verified facts — edit anything live.
                </p>
              </div>
              {typeof topMatchScore === "number" && (
                <Badge variant="brand" dot>
                  Top match {topMatchScore}/100
                </Badge>
              )}
            </TrayHeader>

            <TrayCard className="space-y-5 p-5">
              {/* Identity Fields */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={ids.name}
                    className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Name
                  </label>
                  <input
                    id={ids.name}
                    type="text"
                    autoComplete="name"
                    value={profile.name}
                    onChange={(e) =>
                      onProfileChange({
                        ...profile,
                        name: e.target.value || "Builder",
                      })
                    }
                    className="reach-input h-10 w-full rounded-lg px-3 text-base font-medium sm:h-9 sm:text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor={ids.email}
                    className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Your Email (Safe Test-Send)
                  </label>
                  <input
                    id={ids.email}
                    type="email"
                    autoComplete="email"
                    value={profile.email}
                    onChange={(e) =>
                      onProfileChange({ ...profile, email: e.target.value })
                    }
                    placeholder="you@gmail.com"
                    className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor={ids.headline}
                    className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Headline
                  </label>
                  <input
                    id={ids.headline}
                    type="text"
                    autoComplete="organization-title"
                    value={profile.headline}
                    onChange={(e) =>
                      onProfileChange({ ...profile, headline: e.target.value })
                    }
                    placeholder="Full-Stack & Applied AI Builder"
                    className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor={ids.location}
                    className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Location
                  </label>
                  <input
                    id={ids.location}
                    type="text"
                    autoComplete="address-level2"
                    value={profile.location}
                    onChange={(e) =>
                      onProfileChange({ ...profile, location: e.target.value })
                    }
                    placeholder="Bengaluru / Remote"
                    className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                  />
                </div>
              </div>

              {/* Structured Editable Chip Groups */}
              <div className="grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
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

              <div className="border-t border-border pt-5">
                <EditableChipGroup
                  label="Skills & Tech Stack"
                  items={profile.skills}
                  placeholder="Add skill (TypeScript, Go, PyTorch, UPI…)"
                  onChange={(skills) => onProfileChange({ ...profile, skills })}
                />
              </div>

              <div className="grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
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

              {/* Full-Width Readable Shipped Projects Rows */}
              <div className="border-t border-border pt-5">
                <EditableProjectList
                  items={profile.projects}
                  onChange={(projects) =>
                    onProfileChange({ ...profile, projects })
                  }
                />
              </div>

              {/* Target Stages */}
              <div className="space-y-2.5 border-t border-border pt-5">
                <span className="block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Target Startup Stages
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {STARTUP_STAGES.map((stage) => {
                    const active = profile.targetStages.includes(stage);
                    return (
                      <button
                        key={stage}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleProfileStage(stage)}
                        className={cn(
                          "pressable min-h-[36px] cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium sm:min-h-[32px]",
                          active
                            ? "border-brand/40 bg-brand-soft text-brand-ink"
                            : "hover-border border-border bg-subtle text-secondary-fg"
                        )}
                      >
                        {stage}
                      </button>
                    );
                  })}
                </div>
              </div>
            </TrayCard>

            {/* Tray Footer with Single Prominent Near-Black CTA */}
            <TrayFooter>
              <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                {startupCount} startups · Live 5-dim re-ranking
              </span>
              <Button variant="primary" size="md" onClick={onContinueToPeople}>
                <span className="tabular-data">
                  View {rankedCount} Ranked Founders
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            </TrayFooter>
          </Tray>
        </section>
      </div>
    </div>
  );
}
