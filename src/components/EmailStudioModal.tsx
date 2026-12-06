"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  Briefcase,
  Check,
  ChevronDown,
  Circle,
  Code2,
  Copy,
  GraduationCap,
  Layers,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import type { ToastInput } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SignalMeter } from "@/components/ui/signal-meter";
import { useModalDialog } from "@/components/ui/use-modal-dialog";
import { evaluateEmailQuality } from "@/lib/email-quality";
import {
  type OptionalSettings,
  toLlmConfigPayload,
  toSmtpConfigPayload,
} from "@/lib/storage";
import type {
  EmailDraft,
  EmailTone,
  GroundedFact,
  RankedFounder,
  UserProfile,
} from "@/lib/types";
import { cn, countWords, getInitials } from "@/lib/utils";

interface EmailStudioModalProps {
  ranked: RankedFounder | null;
  profile: UserProfile;
  existingDraft?: EmailDraft;
  knownFounderEmails: string[];
  settings: OptionalSettings;
  onClose: () => void;
  onSaveDraft: (draft: EmailDraft, trackAsDraft?: boolean) => void;
  onTestSent: (params: {
    draft: EmailDraft;
    sentTo: string;
    sentAt: string;
    previewUrl?: string;
    mode: "ethereal" | "smtp";
  }) => void;
  onNotify?: (toast: ToastInput) => void;
}

const TONE_OPTIONS: Array<{ value: EmailTone; label: string }> = [
  { value: "builder", label: "Builder" },
  { value: "alumni", label: "Alumni" },
  { value: "product-hook", label: "Product hook" },
  { value: "concise", label: "Short" },
];

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

interface FormattedSharedFact {
  icon: typeof Check;
  text: string;
}

function formatSharedFact(raw: string): FormattedSharedFact {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  if (lower.startsWith("shared alma mater:")) {
    const school = trimmed.slice(trimmed.indexOf(":") + 1).trim();
    return { icon: GraduationCap, text: `${school} alumni` };
  }
  if (lower.startsWith("both worked at")) {
    return { icon: Briefcase, text: trimmed };
  }
  if (lower.startsWith("shared stack & domain:")) {
    const items = trimmed
      .slice(trimmed.indexOf(":") + 1)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return { icon: Code2, text: items.join(" · ") || trimmed };
  }
  if (lower.startsWith("shared interest:")) {
    const items = trimmed
      .slice(trimmed.indexOf(":") + 1)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return { icon: Sparkles, text: items.join(" · ") || trimmed };
  }
  if (lower.startsWith("stage fit:")) {
    const stage = trimmed.slice(trimmed.indexOf(":") + 1).trim();
    return { icon: Layers, text: `${stage} stage fit` };
  }
  if (lower.startsWith("role fit:")) {
    const role = trimmed.slice(trimmed.indexOf(":") + 1).trim();
    return { icon: Target, text: `${role} role fit` };
  }
  if (lower.startsWith("same hub:")) {
    const city = trimmed.slice(trimmed.indexOf(":") + 1).trim();
    return { icon: MapPin, text: `Both in ${city}` };
  }
  return { icon: Check, text: trimmed };
}

function splitFactLabel(fact: string): { label?: string; detail: string } {
  const idx = fact.indexOf(": ");
  if (idx > 0 && idx < 32) {
    return {
      label: fact.slice(0, idx),
      detail: fact.slice(idx + 2),
    };
  }
  return { detail: fact };
}

function formatEngineLabel(generatedBy: EmailDraft["generatedBy"]): string {
  switch (generatedBy) {
    case "local-engine":
      return "Local grounded engine";
    case "ollama":
      return "Local Ollama";
    case "byok":
      return "Custom LLM key";
  }
}

export function EmailStudioModal({
  ranked,
  profile,
  existingDraft,
  knownFounderEmails,
  settings,
  onClose,
  onSaveDraft,
  onTestSent,
  onNotify,
}: EmailStudioModalProps) {
  const [tone, setTone] = useState<EmailTone>(existingDraft?.tone ?? "builder");
  const [customNote, setCustomNote] = useState("");
  const [angleOpen, setAngleOpen] = useState(false);
  const [subject, setSubject] = useState(existingDraft?.subject ?? "");
  const [body, setBody] = useState(existingDraft?.body ?? "");
  const [groundedFacts, setGroundedFacts] = useState<GroundedFact[]>(
    existingDraft?.groundedFacts ?? []
  );
  const [generatedBy, setGeneratedBy] = useState<EmailDraft["generatedBy"]>(
    existingDraft?.generatedBy ?? "local-engine"
  );
  const [draftId, setDraftId] = useState<string>(existingDraft?.id ?? "");
  const [createdAt, setCreatedAt] = useState<string>(
    existingDraft?.createdAt ?? ""
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const [testRecipient, setTestRecipient] = useState(
    profile.email || "demo.builder@example.com"
  );
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<{
    mode: "ethereal" | "smtp";
    sentTo: string;
    sentAt: string;
    previewUrl?: string;
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [mobileDossierOpen, setMobileDossierOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const angleInputRef = useRef<HTMLInputElement | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dialogRef = useModalDialog({
    open: Boolean(ranked),
    onClose,
  });

  // Focus dialog surface on open so Copy does not receive an unsolicited focus ring;
  // Tab/Shift+Tab still move seamlessly into and around dialog controls.
  useEffect(() => {
    if (!ranked) return;
    dialogRef.current?.focus();
  }, [ranked, dialogRef]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const baseId = useId();
  const ids = {
    title: `${baseId}-title`,
    customNote: `${baseId}-note`,
    subject: `${baseId}-subject`,
    body: `${baseId}-body`,
    testRecipient: `${baseId}-recipient`,
    context: `${baseId}-context`,
    mobileDossier: `${baseId}-dossier`,
  };

  const generateDraft = useCallback(
    async (targetTone: EmailTone, noteOverride?: string) => {
      if (!ranked) return;
      setIsGenerating(true);
      setGenerateError(null);
      try {
        const response = await fetch("/api/generate-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profile,
            startup: ranked.startup,
            founder: ranked.founder,
            match: ranked.match,
            tone: targetTone,
            customNote: (noteOverride ?? customNote).trim() || undefined,
            llmConfig: toLlmConfigPayload(settings),
          }),
        });
        const data = (await response.json()) as {
          ok: boolean;
          draft?: EmailDraft;
          error?: string;
        };
        if (!response.ok || !data.ok || !data.draft) {
          setGenerateError(data.error ?? "Failed to generate grounded email.");
          return;
        }
        setDraftId(data.draft.id);
        setCreatedAt(data.draft.createdAt);
        setSubject(data.draft.subject);
        setBody(data.draft.body);
        setGroundedFacts(data.draft.groundedFacts);
        setGeneratedBy(data.draft.generatedBy);
        onSaveDraft(data.draft, false);
      } catch {
        setGenerateError("Network error while generating email draft.");
      } finally {
        setIsGenerating(false);
      }
    },
    [ranked, profile, customNote, settings, onSaveDraft]
  );

  // Sync draft state whenever target founder changes
  useEffect(() => {
    if (!ranked) return;
    setSendError(null);
    setSendSuccess(null);
    setGenerateError(null);
    setCopied(false);
    setSavedNotice(false);
    setAngleOpen(false);
    setContextOpen(false);
    setMobileDossierOpen(false);
    setTestRecipient(profile.email || "demo.builder@example.com");

    if (existingDraft && existingDraft.founderId === ranked.founder.id) {
      setTone(existingDraft.tone);
      setSubject(existingDraft.subject);
      setBody(existingDraft.body);
      setGroundedFacts(existingDraft.groundedFacts);
      setGeneratedBy(existingDraft.generatedBy);
      setDraftId(existingDraft.id);
      setCreatedAt(existingDraft.createdAt);
    } else {
      const initialTone: EmailTone = ranked.match.sharedFacts.some(
        (f) =>
          f.toLowerCase().startsWith("shared alma mater:") ||
          f.toLowerCase().startsWith("both worked at")
      )
        ? "alumni"
        : "builder";
      setTone(initialTone);
      setCustomNote("");
      void generateDraft(initialTone, "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranked?.founder.id]);

  // Auto-grow textarea height so the full letter is never clipped (including on viewport resize)
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    let lastWidth = el.clientWidth;
    const resize = () => {
      el.style.height = "auto";
      el.style.height = `${Math.max(260, el.scrollHeight)}px`;
    };
    resize();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== lastWidth) {
        lastWidth = el.clientWidth;
        resize();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [body, ranked?.founder.id, isGenerating]);

  const liveWordCount = useMemo(() => countWords(body), [body]);

  const liveQuality = useMemo(() => {
    if (!ranked) {
      return {
        hasSharedHook: false,
        concise: false,
        noBuzzwords: true,
        clearCta: false,
      };
    }
    return evaluateEmailQuality(
      subject,
      body,
      ranked.match,
      tone,
      ranked.founder,
      ranked.startup
    );
  }, [subject, body, ranked, tone]);

  if (!ranked) return null;

  const { founder, startup, match } = ranked;
  const founderFirstName = founder.name.split(/\s+/)[0] || founder.name;

  const buildCurrentDraft = (): EmailDraft => {
    const now = new Date().toISOString();
    return {
      id: draftId || `draft-${founder.id}-${Date.now()}`,
      founderId: founder.id,
      startupId: startup.id,
      subject: subject.trim() || `Hello from ${profile.name}`,
      body: body.trim() || "Draft body",
      tone,
      wordCount: liveWordCount,
      groundedFacts,
      qualityChecks: liveQuality,
      generatedBy,
      createdAt: createdAt || now,
      updatedAt: now,
    };
  };

  const handleSave = () => {
    const draft = buildCurrentDraft();
    onSaveDraft(draft, true);
    setSavedNotice(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleCopy = async () => {
    const text = `Subject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify?.({
        variant: "info",
        title: "Copied to clipboard",
        description: `Subject and email draft for ${founder.name} copied.`,
      });
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify?.({
        variant: "error",
        title: "Clipboard unavailable",
        description: "Select and copy the email text directly.",
      });
    }
  };

  const recipientMatchesStartupDomain = (() => {
    const trimmed = testRecipient.trim().toLowerCase();
    const domainPart = trimmed.split("@")[1] ?? "";
    const targetDomain = startup.domain.toLowerCase();
    return (
      Boolean(domainPart) &&
      (domainPart === targetDomain || domainPart.endsWith(`.${targetDomain}`))
    );
  })();

  const handleSendTest = async () => {
    setSendError(null);
    setSendSuccess(null);

    const to = testRecipient.trim();
    if (!to || !to.includes("@")) {
      setSendError(
        "Enter your own valid email address to receive the test email."
      );
      return;
    }

    if (!subject.trim() || !body.trim()) {
      setSendError("Subject and email body cannot be empty.");
      return;
    }

    setIsSending(true);
    try {
      const currentDraft = buildCurrentDraft();
      const response = await fetch("/api/send-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to,
          subject: currentDraft.subject,
          body: currentDraft.body,
          founderName: founder.name,
          startupName: startup.name,
          startupDomain: startup.domain,
          founderInferredEmail: founder.inferredEmail,
          knownFounderEmails,
          testMode: true,
          smtpConfig: toSmtpConfigPayload(settings),
        }),
      });

      const data = (await response.json()) as {
        ok: boolean;
        blocked?: boolean;
        mode?: "ethereal" | "smtp";
        previewUrl?: string;
        sentTo?: string;
        sentAt?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        setSendError(
          data.error ??
            "Test email was blocked or failed to deliver. Check your test recipient address."
        );
        return;
      }

      const mode = data.mode ?? "ethereal";
      const sentTo = data.sentTo ?? to;
      const sentAt = data.sentAt ?? new Date().toISOString();

      setSendSuccess({
        mode,
        sentTo,
        sentAt,
        previewUrl: data.previewUrl,
      });

      onTestSent({
        draft: currentDraft,
        sentTo,
        sentAt,
        previewUrl: data.previewUrl,
        mode,
      });
    } catch {
      setSendError("Network error while sending test email.");
    } finally {
      setIsSending(false);
    }
  };

  const userFacts = groundedFacts.filter((f) => f.source === "user");
  const founderFacts = groundedFacts.filter((f) => f.source === "founder");
  const sharedChecklist = match.sharedFacts.slice(0, 5).map(formatSharedFact);

  const qualityChecks = [
    { key: "hasSharedHook", label: "Shared hook", ok: liveQuality.hasSharedHook },
    { key: "concise", label: "Concise", ok: liveQuality.concise },
    { key: "noBuzzwords", label: "No buzzwords", ok: liveQuality.noBuzzwords },
    { key: "clearCta", label: "Clear CTA", ok: liveQuality.clearCta },
  ] as const;

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const container = dialogRef.current;
    if (
      container &&
      e.key === "Tab" &&
      e.shiftKey &&
      document.activeElement === container
    ) {
      e.preventDefault();
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter(
        (el) =>
          !el.hasAttribute("aria-hidden") &&
          (el.offsetWidth > 0 ||
            el.offsetHeight > 0 ||
            el.getClientRects().length > 0)
      );
      focusables[focusables.length - 1]?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={ids.title}
    >
      <div
        className="animate-backdrop-in fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={handleDialogKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in relative z-10 flex h-[100dvh] w-full max-w-[1080px] flex-col overflow-hidden border-border bg-card shadow-[var(--shadow-elevated)] outline-none sm:h-[92dvh] sm:max-h-[860px] sm:rounded-2xl sm:border"
      >
        {/* Slim single-row header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-subtle text-xs font-medium text-foreground"
              aria-hidden="true"
            >
              {getInitials(founder.name)}
            </span>

            <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2.5">
              <h2
                id={ids.title}
                className="truncate text-[15px] font-semibold tracking-[-0.02em] text-foreground"
              >
                {founder.name}
              </h2>
              <span className="truncate text-xs text-muted-foreground sm:text-[13px]">
                {founder.role} · {startup.name}
              </span>
            </div>

            <div className="hidden shrink-0 border-l border-border pl-3 sm:flex">
              <SignalMeter
                score={match.score}
                breakdown={match.breakdown}
                size="sm"
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleCopy()}
              aria-label={copied ? "Copied email draft" : "Copy email draft"}
            >
              {copied ? (
                <Check
                  className="size-3.5 text-success-ink"
                  aria-hidden="true"
                />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {copied ? "Copied" : "Copy"}
              </span>
            </Button>

            <Button variant="secondary" size="sm" onClick={handleSave}>
              {savedNotice ? (
                <Check
                  className="size-3.5 text-success-ink"
                  aria-hidden="true"
                />
              ) : (
                <Save className="size-3.5" aria-hidden="true" />
              )}
              <span>{savedNotice ? "Saved" : "Save draft"}</span>
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close email studio"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </header>

        {/* Body: 60/40 split on desktop, single column with collapsible right pane on mobile */}
        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:overflow-hidden">
          {/* LEFT PANE: Focused letter composer + sticky send-test footer */}
          <div className="flex min-w-0 flex-col lg:min-h-0 lg:border-r lg:border-border">
            <div className="space-y-3.5 px-4 py-4 sm:px-6 sm:py-5 lg:flex-1 lg:overflow-y-auto">
              {/* Compact tone bar + optional angle + regenerate */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedControl
                  value={tone}
                  onChange={(nextTone) => {
                    if (isGenerating) return;
                    setTone(nextTone);
                    void generateDraft(nextTone);
                  }}
                  ariaLabel="Select email tone"
                  options={TONE_OPTIONS}
                  className="max-w-full"
                />

                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={angleOpen}
                    aria-controls={ids.customNote}
                    onClick={() => {
                      setAngleOpen((prev) => {
                        const next = !prev;
                        if (next) {
                          requestAnimationFrame(() =>
                            angleInputRef.current?.focus()
                          );
                        }
                        return next;
                      });
                    }}
                    className={cn(customNote.trim() && "text-foreground")}
                  >
                    <Plus
                      className={cn(
                        "size-3.5 transition-transform duration-150",
                        angleOpen && "rotate-45"
                      )}
                      aria-hidden="true"
                    />
                    <span>Add angle</span>
                    {customNote.trim() && !angleOpen && (
                      <span
                        className="size-1.5 rounded-full bg-brand"
                        aria-hidden="true"
                      />
                    )}
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void generateDraft(tone)}
                    disabled={isGenerating}
                    aria-label="Regenerate draft"
                    title="Regenerate draft"
                  >
                    <RefreshCw
                      className={cn(
                        "size-3.5",
                        isGenerating && "animate-spin"
                      )}
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </div>

              {/* Collapsible inline custom angle input */}
              {angleOpen && (
                <div className="flex items-center gap-2">
                  <label htmlFor={ids.customNote} className="sr-only">
                    Optional custom angle
                  </label>
                  <input
                    ref={angleInputRef}
                    id={ids.customNote}
                    type="text"
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void generateDraft(tone);
                      }
                    }}
                    placeholder="Add a 1-line angle (e.g. Happy to share a 2-min Loom)…"
                    className="reach-input h-10 min-w-0 flex-1 rounded-lg px-3 text-base sm:h-9 sm:text-[13px]"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void generateDraft(tone)}
                    disabled={isGenerating}
                  >
                    Apply
                  </Button>
                </div>
              )}

              {generateError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger-ink"
                >
                  <ShieldAlert
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{generateError}</span>
                </div>
              )}

              {/* Email composer card */}
              <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-card)] transition-colors focus-within:border-border-strong">
                {/* To hairline row */}
                <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-[13px]">
                  <span className="w-14 shrink-0 text-muted-foreground">
                    To
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-foreground">
                    {founder.inferredEmail}
                  </span>
                  <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                    Test-mode safe
                  </span>
                </div>

                {/* Subject hairline row */}
                <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-[13px]">
                  <label
                    htmlFor={ids.subject}
                    className="w-14 shrink-0 text-muted-foreground"
                  >
                    Subject
                  </label>
                  <input
                    id={ids.subject}
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    disabled={isGenerating}
                    placeholder="Concise, concrete subject line"
                    className="min-w-0 flex-1 bg-transparent text-base font-medium text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-[14px]"
                  />
                </div>

                {/* Auto-growing letter body */}
                <div className="relative">
                  {isGenerating && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-card/75 backdrop-blur-[1px]">
                      <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-[var(--shadow-card)]">
                        <Loader2
                          className="size-3.5 animate-spin text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Composing draft…</span>
                      </div>
                    </div>
                  )}
                  <label htmlFor={ids.body} className="sr-only">
                    Email body
                  </label>
                  <textarea
                    ref={textareaRef}
                    id={ids.body}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Write your founder note…"
                    className="block min-h-[260px] w-full resize-none overflow-hidden bg-transparent px-4 py-4 text-base leading-[1.7] text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-[15px]"
                  />
                </div>
              </div>

              {/* Quiet single-line status bar */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-1 text-xs">
                <span className="tabular-data font-mono text-muted-foreground">
                  {liveWordCount} words
                </span>

                <ul
                  aria-label="Draft quality checks"
                  className="flex flex-wrap items-center gap-x-3.5 gap-y-1"
                >
                  {qualityChecks.map((chk) => (
                    <li
                      key={chk.key}
                      className={cn(
                        "inline-flex items-center gap-1",
                        chk.ok ? "text-secondary-fg" : "text-muted-foreground"
                      )}
                    >
                      {chk.ok ? (
                        <Check
                          className="size-3.5 shrink-0 text-success-ink"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="size-3 shrink-0 text-muted-foreground/60"
                          aria-hidden="true"
                        />
                      )}
                      <span>{chk.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Sticky Send-Test Footer */}
            <div className="shrink-0 border-t border-border bg-subtle/75 px-4 py-3.5 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={ids.testRecipient}
                  className="text-xs font-medium text-secondary-fg"
                >
                  Send test to your inbox
                </label>
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  {formatEngineLabel(generatedBy)}
                </span>
              </div>

              <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  id={ids.testRecipient}
                  type="email"
                  autoComplete="email"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="you@domain.com"
                  className="reach-input h-10 min-w-0 flex-1 rounded-lg bg-card px-3 font-mono text-base sm:h-9 sm:text-[13px]"
                />
                <Button
                  variant="primary"
                  size="md"
                  className="w-full sm:w-auto"
                  onClick={() => void handleSendTest()}
                  disabled={isSending || isGenerating}
                >
                  {isSending ? (
                    <>
                      <Loader2
                        className="size-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Sending…</span>
                    </>
                  ) : (
                    <>
                      <Send className="size-3.5" aria-hidden="true" />
                      <span>Send test to myself</span>
                    </>
                  )}
                </Button>
              </div>

              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck
                  className="size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Goes only to your inbox — never to the founder
                  {settings.smtp.enabled
                    ? ` (SMTP · ${startup.domain} blocked)`
                    : ` (${startup.domain} blocked)`}
                  .
                </span>
              </p>

              {recipientMatchesStartupDomain && (
                <div
                  role="alert"
                  className="mt-2.5 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger-ink"
                >
                  <ShieldAlert
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-semibold">{startup.domain}</strong>{" "}
                    is blocked in test mode. Enter your own email address.
                  </span>
                </div>
              )}

              {sendError && (
                <div
                  role="alert"
                  className="mt-2.5 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger-ink"
                >
                  <ShieldAlert
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{sendError}</span>
                </div>
              )}

              {sendSuccess && (
                <div
                  role="status"
                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2 text-xs text-success-ink"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Check className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      Sent via{" "}
                      {sendSuccess.mode === "ethereal"
                        ? "Ethereal preview"
                        : "SMTP"}{" "}
                      to{" "}
                      <span className="font-mono font-medium">
                        {sendSuccess.sentTo}
                      </span>
                    </span>
                  </span>
                  {sendSuccess.previewUrl && (
                    <a
                      href={sendSuccess.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground underline decoration-border-strong underline-offset-2 hover:decoration-foreground"
                    >
                      <span>Open preview</span>
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANE: Quiet "Why this email is true" rail (collapsed under letter on mobile) */}
          <aside className="min-w-0 border-t border-border bg-subtle/55 lg:overflow-y-auto lg:border-t-0">
            {/* Mobile collapse toggle */}
            <button
              type="button"
              aria-expanded={mobileDossierOpen}
              aria-controls={ids.mobileDossier}
              onClick={() => setMobileDossierOpen((prev) => !prev)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left lg:hidden"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
                  Why this email is true
                </span>
                <span className="tabular-data font-mono text-xs text-muted-foreground">
                  {match.score}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                <span>
                  {sharedChecklist.length} shared · {groundedFacts.length} facts
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 transition-transform duration-150",
                    mobileDossierOpen && "rotate-180"
                  )}
                  aria-hidden="true"
                />
              </div>
            </button>

            <div
              id={ids.mobileDossier}
              className={cn(
                "space-y-6 border-t border-border px-4 py-5 sm:px-6 lg:block lg:border-t-0",
                mobileDossierOpen ? "block" : "hidden"
              )}
            >
              {/* (a) Shared ground checklist */}
              <section aria-label="Shared ground">
                <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
                  Shared ground
                </h3>
                {sharedChecklist.length > 0 ? (
                  <ul className="mt-3 space-y-2.5">
                    {sharedChecklist.map((item, idx) => {
                      const Icon = item.icon;
                      return (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-[13px] leading-snug text-foreground"
                        >
                          <Icon
                            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 break-words">
                            {item.text}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
                    No direct overlap — grounded in founder and startup context.
                  </p>
                )}
              </section>

              {/* (b) Facts cited in this draft */}
              <section
                aria-label="Facts cited in this draft"
                className="border-t border-border pt-5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
                    Facts cited in this draft
                  </h3>
                  <span className="tabular-data font-mono text-xs text-muted-foreground">
                    {groundedFacts.length}
                  </span>
                </div>

                {groundedFacts.length > 0 ? (
                  <div className="mt-3.5 space-y-4">
                    {userFacts.length > 0 && (
                      <div>
                        <h4 className="text-xs font-medium text-muted-foreground">
                          From you
                        </h4>
                        <ul className="mt-1.5 space-y-1">
                          {userFacts.map((item, idx) => {
                            const { label, detail } = splitFactLabel(item.fact);
                            return (
                              <li
                                key={`u-${idx}`}
                                className="-mx-2 rounded-md px-2 py-1 text-[13px] leading-relaxed text-secondary-fg transition-colors hover:bg-card hover:text-foreground"
                              >
                                {label && (
                                  <span className="font-medium text-foreground">
                                    {label}:{" "}
                                  </span>
                                )}
                                <span className="break-words">{detail}</span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {founderFacts.length > 0 && (
                      <div>
                        <h4 className="text-xs font-medium text-muted-foreground">
                          From {founderFirstName} / {startup.name}
                        </h4>
                        <ul className="mt-1.5 space-y-1">
                          {founderFacts.map((item, idx) => {
                            const { label, detail } = splitFactLabel(item.fact);
                            return (
                              <li
                                key={`f-${idx}`}
                                className="-mx-2 rounded-md px-2 py-1 text-[13px] leading-relaxed text-secondary-fg transition-colors hover:bg-card hover:text-foreground"
                              >
                                {label && (
                                  <span className="font-medium text-foreground">
                                    {label}:{" "}
                                  </span>
                                )}
                                <span className="break-words">{detail}</span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-2.5 text-[13px] text-muted-foreground">
                    Cited facts appear here once a draft is generated.
                  </p>
                )}
              </section>

              {/* (c) Collapsible Founder & startup context (collapsed by default) */}
              <section
                aria-label="Founder and startup context"
                className="border-t border-border pt-4"
              >
                <button
                  type="button"
                  aria-expanded={contextOpen}
                  aria-controls={ids.context}
                  onClick={() => setContextOpen((prev) => !prev)}
                  className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-semibold tracking-[-0.01em] text-foreground transition-colors hover:bg-card"
                >
                  <span>Founder &amp; startup context</span>
                  <ChevronDown
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
                      contextOpen && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                </button>

                {contextOpen && (
                  <div
                    id={ids.context}
                    className="mt-3 space-y-4 text-[13px] leading-relaxed text-secondary-fg"
                  >
                    <p>{founder.bioSummary}</p>

                    <dl className="space-y-2.5 border-t border-border pt-3 text-xs">
                      {founder.education.length > 0 && (
                        <div>
                          <dt className="font-medium text-muted-foreground">
                            Education
                          </dt>
                          <dd className="mt-0.5 text-[13px] text-foreground">
                            {founder.education.join(" · ")}
                          </dd>
                        </div>
                      )}

                      {founder.pastCompanies.length > 0 && (
                        <div>
                          <dt className="font-medium text-muted-foreground">
                            Past companies
                          </dt>
                          <dd className="mt-0.5 text-[13px] text-foreground">
                            {founder.pastCompanies.join(", ")}
                          </dd>
                        </div>
                      )}

                      <div>
                        <dt className="font-medium text-muted-foreground">
                          {startup.name}
                        </dt>
                        <dd className="mt-0.5 space-y-1 text-[13px] text-foreground">
                          <p>{startup.tagline}</p>
                          <p className="text-xs text-secondary-fg">
                            {startup.stage} · {startup.teamSize} ·{" "}
                            {startup.fundingSummary}
                          </p>
                        </dd>
                      </div>

                      {founder.recentHook && (
                        <div>
                          <dt className="font-medium text-muted-foreground">
                            Founder hook
                          </dt>
                          <dd className="mt-0.5 text-[13px] text-foreground">
                            {founder.recentHook}
                          </dd>
                        </div>
                      )}

                      {startup.recentNewsHook && (
                        <div>
                          <dt className="font-medium text-muted-foreground">
                            News hook
                          </dt>
                          <dd className="mt-0.5 text-[13px] text-foreground">
                            {startup.recentNewsHook}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                )}
              </section>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
