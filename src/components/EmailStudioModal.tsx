"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GraduationCap,
  Loader2,
  Newspaper,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { ToastInput } from "@/components/Toast";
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

const TONE_OPTIONS: Array<{ id: EmailTone; label: string; hint: string }> = [
  { id: "builder", label: "Direct Builder", hint: "Proof + stack" },
  { id: "alumni", label: "Shared Alumni", hint: "College / ex-co" },
  { id: "product-hook", label: "Product Hook", hint: "News hook" },
  { id: "concise", label: "Short & Punchy", hint: "<90 words" },
];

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

  useEffect(() => {
    if (!ranked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ranked, onClose]);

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
    setTimeout(() => setSavedNotice(false), 1800);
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
      setTimeout(() => setCopied(false), 1800);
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
      setSendError("Enter your own valid email address to receive the test email.");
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

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-studio-title"
    >
      <div
        className="animate-modal-in flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-elevated)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Studio Header (Founder title leads the modal) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[11.5px] font-semibold text-[var(--accent-ink)]">
              {getInitials(founder.name)}
            </span>
            <div className="min-w-0">
              <h2
                id="email-studio-title"
                className="truncate text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]"
              >
                Draft to {founder.name} · {founder.role} at {startup.name}
              </h2>
              <p className="text-[11.5px] text-[var(--ink-muted)]">
                Match score{" "}
                <span className="tabular-data font-mono font-semibold text-[var(--accent-ink)]">
                  {match.score}/100
                </span>{" "}
                · Engine:{" "}
                <span className="font-mono text-[var(--ink-secondary)]">
                  {generatedBy}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="pressable hover-border inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--sem-success)]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Email
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="pressable inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
            >
              {savedNotice ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--sem-success)]" />
                  Saved
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  Save Draft
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close email studio"
              className="pressable ml-1 rounded-md p-1.5 text-[var(--ink-muted)] hover-muted hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 2-Column Split-Screen Body */}
        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
          {/* LEFT PANE: block layout prevents flex-shrink crushing the composer & quality strip */}
          <div className="block space-y-4 p-5 lg:col-span-7 lg:overflow-y-auto lg:border-r lg:border-[var(--border-hairline)]">
            {/* Tone Selector + Custom Angle + Regenerate */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Tone &amp; Angle
                </span>
                <button
                  type="button"
                  onClick={() => void generateDraft(tone)}
                  disabled={isGenerating}
                  className="pressable inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)] disabled:opacity-60"
                >
                  <RefreshCw
                    className={cn("h-3 w-3", isGenerating && "animate-spin")}
                  />
                  {isGenerating ? "Drafting..." : "Regenerate"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {TONE_OPTIONS.map((opt) => {
                  const active = tone === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => {
                        setTone(opt.id);
                        void generateDraft(opt.id);
                      }}
                      className={cn(
                        "pressable rounded-lg border px-2.5 py-1.5 text-left",
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : "hover-border border-[var(--border-hairline)] bg-[var(--surface-subtle)]"
                      )}
                    >
                      <div
                        className={cn(
                          "text-[12px] font-semibold leading-tight",
                          active
                            ? "text-[var(--accent-ink)]"
                            : "text-[var(--ink-primary)]"
                        )}
                      >
                        {opt.label}
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-[var(--ink-muted)]">
                        {opt.hint}
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void generateDraft(tone);
                  }
                }}
                placeholder="Optional 1-line custom angle (e.g. 'Happy to share a 2-min Loom') — press Enter to regenerate"
                className="reach-input w-full rounded-lg bg-[var(--surface-subtle)] px-3 py-1.5 text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:bg-[var(--surface-card)]"
              />
            </div>

            {generateError && (
              <div className="flex items-start gap-2 rounded-lg border border-[var(--sem-danger)]/30 bg-[var(--sem-danger-soft)] p-2.5 text-[12px] text-[var(--sem-danger)]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{generateError}</span>
              </div>
            )}

            {/* Plain-Text Email Composer (Real email-client craft) */}
            <div className="shrink-0 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] focus-within:border-[var(--accent)]">
              {/* To Row */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 px-4 py-2 text-[12px]">
                <span className="w-12 shrink-0 font-medium text-[var(--ink-muted)]">
                  To
                </span>
                <span className="font-mono font-medium text-[var(--ink-primary)]">
                  {founder.inferredEmail}
                </span>
                <span className="text-[11.5px] text-[var(--ink-muted)]">
                  · redirected safely to your test inbox
                </span>
              </div>

              {/* Subject Row */}
              <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
                <span className="w-12 shrink-0 text-[12px] font-medium text-[var(--ink-muted)]">
                  Subject
                </span>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={isGenerating}
                  className="w-full bg-transparent text-[13.5px] font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                  placeholder="Concise, concrete subject line"
                />
              </div>

              {/* Body Textarea */}
              <div className="relative">
                {isGenerating && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-[var(--surface-card)]/75 backdrop-blur-[1px]">
                    <div className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-2 text-[12.5px] font-medium text-[var(--ink-primary)] shadow-xs">
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                      Composing grounded draft...
                    </div>
                  </div>
                )}
                <textarea
                  rows={9}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="min-h-[220px] w-full resize-y bg-transparent px-4 py-3.5 text-[14px] leading-[1.65] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                  placeholder="Plain-text founder email body..."
                />
              </div>

              {/* Live Word Count + 4 Quality Checks Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-4 py-2.5 text-[11.5px]">
                <span className="tabular-data font-mono font-medium text-[var(--ink-secondary)]">
                  {liveWordCount} words{" "}
                  <span className="text-[var(--ink-muted)]">
                    ({tone === "concise" ? "target 40–95" : "target 55–145"})
                  </span>
                </span>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "hasSharedHook", label: "Shared Hook", ok: liveQuality.hasSharedHook },
                      { key: "concise", label: "Concise", ok: liveQuality.concise },
                      { key: "noBuzzwords", label: "No Buzzwords", ok: liveQuality.noBuzzwords },
                      { key: "clearCta", label: "Clear CTA", ok: liveQuality.clearCta },
                    ] as const
                  ).map((chk) => (
                    <span
                      key={chk.key}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        chk.ok
                          ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                          : "bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]"
                      )}
                    >
                      {chk.ok ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {chk.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Grounded Facts Audit Strip */}
            <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Grounded Facts Audit (Zero Hallucination Proof)
                </span>
                <span className="tabular-data text-[11px] text-[var(--ink-muted)]">
                  {groundedFacts.length} verified facts cited
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {userFacts.map((item, idx) => (
                  <span
                    key={`u-${idx}`}
                    className="inline-flex max-w-full items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] text-[var(--accent-ink)]"
                  >
                    <strong className="shrink-0 font-semibold">You:</strong>
                    <span className="truncate">{item.fact}</span>
                  </span>
                ))}
                {founderFacts.map((item, idx) => (
                  <span
                    key={`f-${idx}`}
                    className="inline-flex max-w-full items-center gap-1 rounded-md bg-[var(--sem-success-soft)] px-2 py-0.5 text-[11.5px] text-[var(--sem-success)]"
                  >
                    <strong className="shrink-0 font-semibold">Founder:</strong>
                    <span className="truncate">{item.fact}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Safe Test-Send Box (with integrated calm safety pill) */}
            <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    Safe Test-Send to Your Own Inbox
                  </h3>
                  <p className="text-[11.5px] text-[var(--ink-secondary)]">
                    {settings.smtp.enabled
                      ? `Using your personal SMTP (${settings.smtp.host}) · startup domains still blocked.`
                      : "Zero-config Ethereal Email test inbox active — returns a live rendered email preview URL."}
                  </p>
                </div>

                <span
                  title={`Assignment Safety Mode: Test sends go only to your own address. ${startup.domain} is hard-blocked.`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--sem-warning)]/25 bg-[var(--sem-warning-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sem-warning)]"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Safety Mode · {startup.domain} blocked</span>
                </span>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="your.name@gmail.com"
                  aria-label="Your test email address"
                  className="reach-input h-9 flex-1 rounded-lg bg-[var(--surface-subtle)] px-3 text-[13px] text-[var(--ink-primary)] focus:bg-[var(--surface-card)]"
                />
                <button
                  type="button"
                  onClick={() => void handleSendTest()}
                  disabled={isSending || isGenerating}
                  className="pressable inline-flex h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 text-[13px] font-medium text-white shadow-xs hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Sending test...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Send Test Email
                    </>
                  )}
                </button>
              </div>

              {recipientMatchesStartupDomain && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--sem-danger)]/30 bg-[var(--sem-danger-soft)] p-2.5 text-[12px] text-[var(--sem-danger)]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Blocked by safety guardrail: <strong>{startup.domain}</strong> is the target startup domain. Enter your own test email address instead.
                  </span>
                </div>
              )}

              {sendError && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--sem-danger)]/30 bg-[var(--sem-danger-soft)] p-2.5 text-[12px] text-[var(--sem-danger)]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{sendError}</span>
                </div>
              )}

              {sendSuccess && (
                <div className="rounded-lg border border-[var(--sem-success)]/30 bg-[var(--sem-success-soft)] p-3 text-[12.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--sem-success)]">
                      <CheckCircle2 className="h-4 w-4" />
                      Test email delivered via{" "}
                      {sendSuccess.mode === "ethereal"
                        ? "Ethereal Preview Inbox"
                        : "Personal SMTP"}{" "}
                      to {sendSuccess.sentTo}
                    </span>
                    {sendSuccess.previewUrl && (
                      <a
                        href={sendSuccess.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pressable inline-flex items-center gap-1 rounded-md bg-[var(--sem-success)] px-2.5 py-1 text-[12px] font-semibold text-white hover:opacity-90"
                      >
                        Open live rendered email
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                  <p className="mt-1 text-[11.5px] text-[var(--ink-secondary)]">
                    Outreach tracker updated automatically to <strong>Test Sent</strong>.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANE: Live Founder & Shared Context Fact-Check Panel */}
          <aside className="space-y-4 bg-[var(--surface-subtle)] p-5 lg:col-span-5 lg:overflow-y-auto">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                Live Fact-Check Reference
              </div>
              <h3 className="mt-1 text-[16px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
                {founder.name}
              </h3>
              <p className="text-[12.5px] text-[var(--ink-secondary)]">
                {founder.role} · {startup.name} ({startup.stage}) · {founder.location}
              </p>

              {/* Highlighted Shared Connections Right Under Name */}
              {match.sharedFacts.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {match.sharedFacts.map((fact) => (
                    <span
                      key={fact}
                      className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--accent-ink)]"
                    >
                      {fact}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Founder Hook & Bio */}
            <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                Founder Context
              </div>
              <p className="text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                {founder.bioSummary}
              </p>

              {founder.recentHook && (
                <div className="rounded-lg bg-[var(--accent-soft)]/55 p-2.5 text-[12px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-ink)]">
                    <Sparkles className="h-3 w-3" />
                    Founder Hook:
                  </span>{" "}
                  <span className="text-[var(--ink-primary)]">{founder.recentHook}</span>
                </div>
              )}

              <div className="grid gap-2.5 pt-1 text-[12px] sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    <GraduationCap className="h-3 w-3" /> Education
                  </div>
                  <div className="space-y-1">
                    {founder.education.map((edu) => (
                      <div key={edu} className="text-[var(--ink-primary)]">
                        {edu}
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    <Building2 className="h-3 w-3" /> Past Companies
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {founder.pastCompanies.map((co) => (
                      <span
                        key={co}
                        className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11.5px] text-[var(--ink-primary)]"
                      >
                        {co}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Startup Context */}
            <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Startup · {startup.name}
                </span>
                <span className="rounded bg-[var(--sem-info-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--sem-info)]">
                  {startup.stage}
                </span>
              </div>
              <p className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                {startup.tagline}
              </p>
              <p className="text-[12px] text-[var(--ink-secondary)]">
                <strong>Funding:</strong> {startup.fundingSummary} ·{" "}
                <strong>Team:</strong> {startup.teamSize}
              </p>

              <div className="rounded-lg border border-[var(--sem-warning)]/25 bg-[var(--sem-warning-soft)]/70 p-2.5 text-[12px]">
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--sem-warning)]">
                  <Newspaper className="h-3 w-3" />
                  Recent News Hook:
                </span>{" "}
                <span className="text-[var(--ink-primary)]">
                  {startup.recentNewsHook}
                </span>
              </div>

              <div>
                <div className="mb-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                  Tech Stack
                </div>
                <div className="flex flex-wrap gap-1">
                  {startup.techStack.map((tech) => (
                    <span
                      key={tech}
                      className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                  Hiring Focus
                </div>
                <div className="flex flex-wrap gap-1">
                  {startup.hiringFocus.map((role) => (
                    <span
                      key={role}
                      className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[11px] text-[var(--ink-secondary)]"
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Your Cited Proof-of-Work Quick Reference */}
            <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                Your Proof-of-Work Reference
              </div>
              {profile.projects.length > 0 ? (
                <ul className="space-y-1.5 text-[12px] text-[var(--ink-secondary)]">
                  {profile.projects.slice(0, 3).map((proj, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {proj}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] text-[var(--ink-muted)]">
                  Add shipped projects in Background to anchor stronger proof-of-work lines.
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
