"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { ToastInput } from "@/components/Toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SignalMeter } from "@/components/ui/signal-meter";
import { Tray, TrayCard, TrayHeader } from "@/components/ui/tray";
import { SAMPLE_PROFILES } from "@/lib/sample-profiles";
import { type OptionalSettings, toLlmConfigPayload } from "@/lib/storage";
import {
  type RankedFounder,
  STARTUP_STAGES,
  type StartupStage,
  type UserProfile,
  UserProfileSchema,
} from "@/lib/types";
import { cn, getInitials, uniqueStrings } from "@/lib/utils";

export interface BackgroundViewProps {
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

const COMPACT_PERSONA_LABELS: Record<string, string> = {
  "aarav-sharma": "Aarav · IIT Delhi AI",
  "diya-menon": "Diya · Ex-Flipkart Fintech",
  "rohan-kulkarni": "Rohan · BITS DevTools",
};

const VISIBLE_SKILLS_LIMIT = 8;

function syncStructuredSummary(next: UserProfile): UserProfile {
  const hasStructuredFacts =
    next.skills.length > 0 ||
    next.projects.length > 0 ||
    next.education.length > 0 ||
    next.pastCompanies.length > 0;

  if (!hasStructuredFacts) {
    return {
      ...next,
      summary: "",
      extractedFacts: [],
    };
  }

  const parts: string[] = [];
  if (next.headline.trim()) parts.push(next.headline.trim());
  if (next.education.length > 0) parts.push(`Education: ${next.education.join(", ")}`);
  if (next.pastCompanies.length > 0) {
    parts.push(`Past companies: ${next.pastCompanies.join(", ")}`);
  }
  if (next.skills.length > 0) parts.push(`Skills: ${next.skills.join(", ")}`);
  if (next.projects.length > 0) parts.push(`Projects: ${next.projects.join("; ")}`);

  const extractedFacts = uniqueStrings([
    ...next.education.map((e) => `Education: ${e}`),
    ...next.pastCompanies.map((c) => `Past company: ${c}`),
    ...(next.skills.length > 0 ? [`Skills: ${next.skills.slice(0, 10).join(", ")}`] : []),
    ...next.projects.slice(0, 3).map((p) => `Project: ${p}`),
  ]);

  return {
    ...next,
    summary: parts.join(" · ").slice(0, 5_000),
    extractedFacts,
  };
}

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

function formatStageSummary(stages: StartupStage[]): string | null {
  if (stages.length === 0) return null;
  if (stages.length === 1) return stages[0];
  const ordered = STARTUP_STAGES.filter((s) => stages.includes(s));
  const indices = ordered.map((s) => STARTUP_STAGES.indexOf(s));
  const isContiguous = indices.every(
    (idx, i) => i === 0 || idx === indices[i - 1] + 1
  );
  if (isContiguous && ordered.length >= 2) {
    return `${ordered[0]} – ${ordered[ordered.length - 1]}`;
  }
  return ordered.join(" · ");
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
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium tracking-[-0.008em] text-secondary-fg">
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
          className="pressable inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-secondary-fg hover-muted hover:text-foreground sm:min-h-[32px] sm:px-2"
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
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium tracking-[-0.008em] text-secondary-fg">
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
          className="pressable inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-secondary-fg hover-muted hover:text-foreground sm:min-h-[32px] sm:px-2"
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

  const [isEditing, setIsEditing] = useState(false);
  const [showAllSkills, setShowAllSkills] = useState(false);

  const [pastedResume, setPastedResume] = useState("");
  const [quickRoles, setQuickRoles] = useState<string[]>(profile.targetRoles);
  const [quickStages, setQuickStages] = useState<StartupStage[]>(
    profile.targetStages
  );
  const [proudestProject, setProudestProject] = useState("");

  // Buffer Name & Email locally so partial/invalid edits never trigger failed
  // sync requests or wipe guest localStorage on reload.
  const [nameInput, setNameInput] = useState(profile.name);
  const [emailInput, setEmailInput] = useState(profile.email);
  const [emailError, setEmailError] = useState<string | null>(null);
  const lastCommittedNameRef = useRef(profile.name);
  const lastCommittedEmailRef = useRef(profile.email);

  useEffect(() => {
    if (profile.name !== lastCommittedNameRef.current) {
      setNameInput(profile.name);
      lastCommittedNameRef.current = profile.name;
    }
  }, [profile.name]);

  useEffect(() => {
    if (profile.email !== lastCommittedEmailRef.current) {
      setEmailInput(profile.email);
      lastCommittedEmailRef.current = profile.email;
      setEmailError(null);
    }
  }, [profile.email]);

  const fieldId = useId();
  const ids = {
    pasteResume: `${fieldId}-paste`,
    proudestProject: `${fieldId}-project`,
    dossierBody: `${fieldId}-dossier`,
    name: `${fieldId}-name`,
    email: `${fieldId}-email`,
    emailError: `${fieldId}-email-error`,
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
      setShowAllSkills(false);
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
      setShowAllSkills(false);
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

  const visibleSkills = showAllSkills
    ? profile.skills
    : profile.skills.slice(0, VISIBLE_SKILLS_LIMIT);
  const hiddenSkillsCount = Math.max(
    0,
    profile.skills.length - VISIBLE_SKILLS_LIMIT
  );
  const stageSummary = formatStageSummary(profile.targetStages);
  const interestsAndTargetTags = uniqueStrings([
    ...profile.interests,
    ...profile.targetRoles,
    ...(stageSummary ? [stageSummary] : []),
  ]);

  return (
    <div className="animate-fade-up mx-auto w-full max-w-[740px] space-y-6">
      {/* 1. Tight, Confident Hero */}
      <section className="pt-2 sm:pt-4">
        <h1 className="text-[30px] font-semibold leading-[1.08] tracking-[-0.035em] text-balance text-foreground sm:text-[38px]">
          Map your background to India’s top founders.
        </h1>
        <p className="mt-2.5 max-w-[580px] text-pretty text-[15px] leading-relaxed text-muted-foreground">
          Drop your resume or pick a sample builder profile. Reach extracts your real facts and ranks{" "}
          <span className="tabular-data font-medium text-foreground">
            {rankedCount} founders
          </span>{" "}
          across{" "}
          <span className="tabular-data font-medium text-foreground">
            {startupCount} Indian startups
          </span>
          .
        </p>
      </section>

      {/* 2. Unified Input Tray (Upload CV | Paste + 3 Qs + Compact Inline Persona Pills) */}
      <section aria-label="Provide your background">
        <Tray>
          <TrayHeader>
            <SegmentedControl
              value={inputMode}
              onChange={(nextMode) => {
                setInputMode(nextMode);
                setParseError(null);
              }}
              ariaLabel="Choose CV input mode"
              options={[
                { value: "upload", label: "Upload CV" },
                { value: "paste", label: "Paste + 3 Qs" },
              ]}
            />
            <span className="hidden items-center gap-1.5 text-xs font-medium text-muted-foreground sm:inline-flex">
              <span
                className="size-1.5 shrink-0 rounded-full bg-success"
                aria-hidden="true"
              />
              Zero-key local parser
            </span>
          </TrayHeader>

          <TrayCard className="overflow-hidden">
            <div className="space-y-4 p-4 sm:p-5">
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
                        : "hover-accent-border border-input bg-subtle/80"
                    )}
                  >
                    <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-[var(--shadow-card)]">
                      {isParsing ? (
                        <Loader2
                          className="size-5 animate-spin text-brand-ink"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileUp className="size-5" aria-hidden="true" />
                      )}
                    </div>
                    <p className="mt-3 text-sm font-medium tracking-[-0.01em] text-foreground">
                      {isParsing
                        ? "Parsing your resume locally…"
                        : "Drop your resume PDF, TXT, or Markdown"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Up to 5 MB · parsed locally via unpdf — no OAuth or API key required
                    </p>
                  </button>
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor={ids.pasteResume}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      Resume or builder bio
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

                  <div className="space-y-3.5 border-t border-border pt-4">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-secondary-fg">
                        Target roles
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
                                "pressable min-h-[44px] cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium sm:min-h-[32px] sm:px-2.5",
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
                        Preferred startup stages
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
                                "pressable min-h-[44px] cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium sm:min-h-[32px] sm:px-2.5",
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
                        Proudest shipped project (1 line)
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
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                        Extracting facts…
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-4" aria-hidden="true" />
                        Extract &amp; Rank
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
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{parseError}</span>
                </div>
              )}
            </div>

            {/* Compact Inline Persona Pills Footer Strip */}
            <div
              role="group"
              aria-label="Try a sample builder profile"
              className="flex flex-wrap items-center gap-2 border-t border-border bg-subtle/70 px-4 py-3 sm:px-5"
            >
              <span className="text-xs font-medium text-muted-foreground">
                Or try a sample:
              </span>
              {SAMPLE_PROFILES.map((preset) => {
                const isSelected = activePresetId === preset.id;
                const compactLabel =
                  COMPACT_PERSONA_LABELS[preset.id] ?? preset.label;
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
                      setShowAllSkills(false);
                      onNotify?.({
                        variant: "success",
                        title: "Sample loaded",
                        description: `${preset.label} — ${rankedCount} founders re-ranked instantly.`,
                      });
                    }}
                    className={cn(
                      "pressable inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-medium tracking-[-0.008em] sm:min-h-[32px] sm:px-3",
                      isSelected
                        ? "border-foreground/25 bg-card text-foreground shadow-[var(--shadow-card)]"
                        : "hover-border border-border bg-card/65 text-secondary-fg hover:bg-card hover:text-foreground"
                    )}
                  >
                    {isSelected && (
                      <Check
                        className="size-3.5 shrink-0 text-brand-ink"
                        aria-hidden="true"
                      />
                    )}
                    <span>{compactLabel}</span>
                  </button>
                );
              })}
            </div>
          </TrayCard>
        </Tray>
      </section>

      {/* 3. Sleek Read-First "What Reach Read" Dossier Summary Card + Live Top 3 Matches */}
      <section aria-labelledby="dossier-heading">
        <Tray>
          <TrayHeader>
            <div className="flex items-baseline gap-2">
              <h2
                id="dossier-heading"
                className="text-[13px] font-semibold tracking-[-0.015em] text-foreground"
              >
                What Reach read
              </h2>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                Only these verified facts drive scores and drafts
              </span>
            </div>
            {typeof topMatchScore === "number" && (
              <Badge variant="brand" dot>
                <span>Top match</span>
                <span className="tabular-data font-mono font-semibold">
                  {topMatchScore}/100
                </span>
              </Badge>
            )}
          </TrayHeader>

          <TrayCard className="overflow-hidden">
            {/* Dossier Identity Header */}
            <div className="flex flex-col gap-3.5 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-full border border-brand/25 bg-brand-soft text-xs font-semibold text-brand-ink"
                  aria-hidden="true"
                >
                  {getInitials(profile.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[16px] font-semibold leading-snug tracking-[-0.015em] text-foreground">
                    {profile.name}
                  </h3>
                  <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                    {profile.headline || "Builder"}
                    {profile.location ? ` · ${profile.location}` : ""}
                  </p>
                  {profile.email && (
                    <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                      {profile.email}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-expanded={isEditing}
                  aria-controls={ids.dossierBody}
                  onClick={() => {
                    if (isEditing) {
                      setNameInput(profile.name);
                      setEmailInput(profile.email);
                      setEmailError(null);
                    }
                    setIsEditing((prev) => !prev);
                  }}
                >
                  {isEditing ? (
                    <>
                      <Check className="size-3.5" aria-hidden="true" />
                      <span>Done editing</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Edit profile</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Read-First Summary OR Expanded Inline Editor */}
            <div id={ids.dossierBody}>
              {!isEditing ? (
                <dl className="divide-y divide-border">
                  {/* Education */}
                  <div className="grid gap-1.5 px-4 py-3.5 sm:grid-cols-[132px_minmax(0,1fr)] sm:items-start sm:gap-4 sm:px-5">
                    <dt className="text-xs font-medium text-muted-foreground sm:pt-1">
                      Education
                    </dt>
                    <dd className="min-w-0">
                      {profile.education.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {profile.education.map((edu) => (
                            <span
                              key={edu}
                              className="inline-flex max-w-full items-center truncate rounded-lg border border-border bg-subtle px-2.5 py-1 text-xs font-medium text-foreground"
                            >
                              {edu}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Not listed
                        </span>
                      )}
                    </dd>
                  </div>

                  {/* Past Companies */}
                  <div className="grid gap-1.5 px-4 py-3.5 sm:grid-cols-[132px_minmax(0,1fr)] sm:items-start sm:gap-4 sm:px-5">
                    <dt className="text-xs font-medium text-muted-foreground sm:pt-1">
                      Past Companies
                    </dt>
                    <dd className="min-w-0">
                      {profile.pastCompanies.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {profile.pastCompanies.map((company) => (
                            <span
                              key={company}
                              className="inline-flex max-w-full items-center truncate rounded-lg border border-border bg-subtle px-2.5 py-1 text-xs font-medium text-foreground"
                            >
                              {company}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Not listed
                        </span>
                      )}
                    </dd>
                  </div>

                  {/* Skills */}
                  <div className="grid gap-1.5 px-4 py-3.5 sm:grid-cols-[132px_minmax(0,1fr)] sm:items-start sm:gap-4 sm:px-5">
                    <dt className="text-xs font-medium text-muted-foreground sm:pt-1">
                      Skills
                    </dt>
                    <dd className="min-w-0">
                      {profile.skills.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {visibleSkills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium text-secondary-fg"
                            >
                              {skill}
                            </span>
                          ))}
                          {hiddenSkillsCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowAllSkills((prev) => !prev)}
                              className="pressable inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-border bg-card px-3 py-0.5 text-xs font-medium text-secondary-fg hover-border hover:text-foreground sm:min-h-[32px] sm:px-2.5"
                            >
                              {showAllSkills ? (
                                "Show less"
                              ) : (
                                <>
                                  <span className="tabular-data font-mono">
                                    +{hiddenSkillsCount}
                                  </span>
                                  <span className="ml-1">more</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Not listed
                        </span>
                      )}
                    </dd>
                  </div>

                  {/* Interests & Target */}
                  <div className="grid gap-1.5 px-4 py-3.5 sm:grid-cols-[132px_minmax(0,1fr)] sm:items-start sm:gap-4 sm:px-5">
                    <dt className="text-xs font-medium text-muted-foreground sm:pt-1">
                      Interests &amp; Target
                    </dt>
                    <dd className="min-w-0">
                      {interestsAndTargetTags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {interestsAndTargetTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-secondary-fg"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Not listed
                        </span>
                      )}
                    </dd>
                  </div>

                  {/* Shipped Projects */}
                  <div className="grid gap-1.5 px-4 py-3.5 sm:grid-cols-[132px_minmax(0,1fr)] sm:items-start sm:gap-4 sm:px-5">
                    <dt className="text-xs font-medium text-muted-foreground sm:pt-0.5">
                      Shipped Projects
                    </dt>
                    <dd className="min-w-0">
                      {profile.projects.length > 0 ? (
                        <ul className="space-y-2">
                          {profile.projects.map((proj, idx) => (
                            <li
                              key={`${proj}-${idx}`}
                              className="flex min-w-0 items-baseline gap-2.5 text-[13px] leading-snug text-foreground"
                            >
                              <span className="tabular-data shrink-0 font-mono text-xs font-medium text-muted-foreground">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <span className="min-w-0 break-words text-pretty">
                                {proj}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          None listed — click Edit profile to add proof-of-work
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              ) : (
                /* Clean Inline Editor */
                <div className="space-y-5 p-4 sm:p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={ids.name}
                        className="mb-1.5 block text-xs font-medium text-secondary-fg"
                      >
                        Name
                      </label>
                      <input
                        id={ids.name}
                        type="text"
                        autoComplete="name"
                        value={nameInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setNameInput(raw);
                          const trimmed = raw.trim();
                          if (trimmed) {
                            lastCommittedNameRef.current = trimmed;
                            onProfileChange({
                              ...profile,
                              name: trimmed,
                            });
                          }
                        }}
                        onBlur={() => {
                          const trimmed = nameInput.trim();
                          if (!trimmed) {
                            const fallback = profile.name || "Builder";
                            setNameInput(fallback);
                            lastCommittedNameRef.current = fallback;
                            if (profile.name !== fallback) {
                              onProfileChange({ ...profile, name: fallback });
                            }
                          }
                        }}
                        className="reach-input h-10 w-full rounded-lg px-3 text-base font-medium sm:h-9 sm:text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={ids.email}
                        className="mb-1.5 block text-xs font-medium text-secondary-fg"
                      >
                        Email (Safe Test-Send)
                      </label>
                      <input
                        id={ids.email}
                        type="email"
                        autoComplete="email"
                        value={emailInput}
                        aria-invalid={emailError ? "true" : undefined}
                        aria-describedby={emailError ? ids.emailError : undefined}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setEmailInput(raw);
                          const trimmed = raw.trim();
                          const valid =
                            trimmed === "" ||
                            UserProfileSchema.shape.email.safeParse(trimmed).success;
                          if (valid) {
                            setEmailError(null);
                            if (trimmed !== profile.email) {
                              lastCommittedEmailRef.current = trimmed;
                              onProfileChange({ ...profile, email: trimmed });
                            }
                          }
                        }}
                        onBlur={() => {
                          const trimmed = emailInput.trim();
                          const valid =
                            trimmed === "" ||
                            UserProfileSchema.shape.email.safeParse(trimmed).success;
                          if (!valid) {
                            setEmailError("Enter a valid email address (or leave blank).");
                          } else {
                            setEmailError(null);
                            if (trimmed !== emailInput) setEmailInput(trimmed);
                          }
                        }}
                        placeholder="you@gmail.com"
                        className={cn(
                          "reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm",
                          emailError && "border-danger focus:border-danger"
                        )}
                      />
                      {emailError && (
                        <p
                          id={ids.emailError}
                          role="alert"
                          className="mt-1 text-xs text-danger-ink"
                        >
                          {emailError}
                        </p>
                      )}
                    </div>
                    <div>
                      <label
                        htmlFor={ids.headline}
                        className="mb-1.5 block text-xs font-medium text-secondary-fg"
                      >
                        Headline
                      </label>
                      <input
                        id={ids.headline}
                        type="text"
                        autoComplete="organization-title"
                        value={profile.headline}
                        onChange={(e) =>
                          onProfileChange({
                            ...profile,
                            headline: e.target.value,
                          })
                        }
                        placeholder="Full-Stack & Applied AI Builder"
                        className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={ids.location}
                        className="mb-1.5 block text-xs font-medium text-secondary-fg"
                      >
                        Location
                      </label>
                      <input
                        id={ids.location}
                        type="text"
                        autoComplete="address-level2"
                        value={profile.location}
                        onChange={(e) =>
                          onProfileChange({
                            ...profile,
                            location: e.target.value,
                          })
                        }
                        placeholder="Bengaluru / Remote"
                        className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
                    <EditableChipGroup
                      label="Education"
                      items={profile.education}
                      placeholder="e.g. IIT Delhi (B.Tech CS)"
                      accent
                      onChange={(education) =>
                        onProfileChange(
                          syncStructuredSummary({ ...profile, education })
                        )
                      }
                    />
                    <EditableChipGroup
                      label="Past Companies"
                      items={profile.pastCompanies}
                      placeholder="e.g. Razorpay, Flipkart"
                      accent
                      onChange={(pastCompanies) =>
                        onProfileChange(
                          syncStructuredSummary({ ...profile, pastCompanies })
                        )
                      }
                    />
                  </div>

                  <div className="border-t border-border pt-5">
                    <EditableChipGroup
                      label="Skills"
                      items={profile.skills}
                      placeholder="Add skill (TypeScript, Go, PyTorch, UPI…)"
                      onChange={(skills) =>
                        onProfileChange(
                          syncStructuredSummary({ ...profile, skills })
                        )
                      }
                    />
                  </div>

                  <div className="grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
                    <EditableChipGroup
                      label="Interests"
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

                  <div className="space-y-2 border-t border-border pt-5">
                    <span className="block text-xs font-medium tracking-[-0.008em] text-secondary-fg">
                      Target Stages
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
                              "pressable min-h-[44px] cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium sm:min-h-[32px]",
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

                  <div className="border-t border-border pt-5">
                    <EditableProjectList
                      items={profile.projects}
                      onChange={(projects) =>
                        onProfileChange(
                          syncStructuredSummary({ ...profile, projects })
                        )
                      }
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                    <span className="text-xs text-muted-foreground">
                      Edits save locally and re-rank all{" "}
                      <span className="tabular-data font-mono font-medium text-secondary-fg">
                        {rankedCount}
                      </span>{" "}
                      founders live.
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setNameInput(profile.name);
                        setEmailInput(profile.email);
                        setEmailError(null);
                        setIsEditing(false);
                      }}
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      Done editing
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Top 3 Matches Preview Footer */}
            {topMatches.length > 0 && (
              <div className="border-t border-border bg-subtle/50">
                <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 sm:px-5">
                  <div className="flex items-center gap-2">
                    <span
                      className="size-1.5 shrink-0 rounded-full bg-success"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold tracking-[-0.01em] text-foreground">
                      Top live matches for this profile
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onContinueToPeople}
                    className="pressable inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium text-brand-ink hover:underline sm:min-h-[32px] sm:px-1.5"
                  >
                    <span className="tabular-data">See all {rankedCount}</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="divide-y divide-border bg-card">
                  {topMatches.slice(0, 3).map((item, idx) => (
                    <button
                      key={item.founder.id}
                      type="button"
                      onClick={() => onSelectTopMatch(item)}
                      className="hover-surface flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left sm:px-5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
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
                        <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2">
                          <span className="truncate text-[13px] font-semibold tracking-[-0.015em] text-foreground">
                            {item.founder.name}
                          </span>
                          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="truncate text-secondary-fg">
                              {item.startup.name}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate font-medium text-brand-ink">
                              {compactTopReason(item)}
                            </span>
                          </span>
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
                </div>
              </div>
            )}

            {/* Bottom Full-Clarity CTA Bar (Mobile & Desktop) */}
            <div className="flex flex-col gap-3 border-t border-border bg-subtle/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <span className="text-xs text-muted-foreground">
                <span className="tabular-data font-mono font-medium text-secondary-fg">
                  {startupCount}
                </span>{" "}
                Indian startups · 5-dimension live ranking
              </span>
              <Button
                variant="primary"
                size="md"
                onClick={onContinueToPeople}
                className="w-full sm:w-auto"
              >
                <span className="tabular-data">
                  View {rankedCount} Ranked Founders
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </TrayCard>
        </Tray>
      </section>
    </div>
  );
}
