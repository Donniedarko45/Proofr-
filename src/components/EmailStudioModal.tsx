"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SignalMeter } from "@/components/ui/signal-meter";
import { Tray, TrayCard, TrayHeader } from "@/components/ui/tray";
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

  const dialogRef = useModalDialog({
    open: Boolean(ranked),
    onClose,
  });

  const baseId = useId();
  const ids = {
    title: `${baseId}-title`,
    customNote: `${baseId}-note`,
    subject: `${baseId}-subject`,
    body: `${baseId}-body`,
    testRecipient: `${baseId}-recipient`,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={ids.title}
    >
      <div
        className="animate-backdrop-in fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        className="animate-modal-in relative z-10 flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-elevated)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Studio Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-subtle px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-full border border-brand/25 bg-brand-soft text-xs font-semibold text-brand-ink"
              aria-hidden="true"
            >
              {getInitials(founder.name)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id={ids.title}
                  className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground sm:text-[15px]"
                >
                  Draft to {founder.name} · {founder.role} at {startup.name}
                </h2>
                <SignalMeter
                  score={match.score}
                  breakdown={match.breakdown}
                  size="sm"
                  showMax
                />
              </div>
              <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                Engine: <span className="text-secondary-fg">{generatedBy}</span> · Plain-text grounded composer
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCopy()}
            >
              {copied ? (
                <>
                  <Check className="size-3.5 text-success-ink" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3.5" aria-hidden="true" />
                  Copy Email
                </>
              )}
            </Button>

            <Button variant="secondary" size="sm" onClick={handleSave}>
              {savedNotice ? (
                <>
                  <CheckCircle2
                    className="size-3.5 text-success-ink"
                    aria-hidden="true"
                  />
                  Saved
                </>
              ) : (
                <>
                  <Save className="size-3.5" aria-hidden="true" />
                  Save Draft
                </>
              )}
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
        </div>

        {/* 2-Column Split-Screen Body */}
        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
          {/* LEFT PANE: block space-y-4 preserves unclipped composer + live word count + 4 quality checks */}
          <div className="block space-y-4 p-5 lg:col-span-7 lg:overflow-y-auto lg:border-r lg:border-border">
            {/* Tone Selector Tray */}
            <Tray>
              <TrayHeader>
                <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Tone &amp; Angle
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void generateDraft(tone)}
                  disabled={isGenerating}
                >
                  <RefreshCw
                    className={cn("size-3.5", isGenerating && "animate-spin")}
                    aria-hidden="true"
                  />
                  {isGenerating ? "Drafting…" : "Regenerate"}
                </Button>
              </TrayHeader>

              <div className="space-y-2 px-1 pb-1">
                <div
                  role="group"
                  aria-label="Select email tone"
                  className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
                >
                  {TONE_OPTIONS.map((opt) => {
                    const active = tone === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        disabled={isGenerating}
                        onClick={() => {
                          setTone(opt.id);
                          void generateDraft(opt.id);
                        }}
                        className={cn(
                          "pressable min-h-[48px] cursor-pointer rounded-xl border px-3 py-2 text-left disabled:opacity-50",
                          active
                            ? "border-foreground/25 bg-card shadow-[var(--shadow-card)]"
                            : "border-transparent bg-card/55 hover:border-border hover:bg-card"
                        )}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold leading-tight text-foreground">
                            {opt.label}
                          </span>
                          {active && (
                            <span
                              className="size-1.5 shrink-0 rounded-full bg-brand"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {opt.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label htmlFor={ids.customNote} className="sr-only">
                    Optional custom angle note
                  </label>
                  <input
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
                    placeholder="Optional 1-line custom angle (e.g. ‘Happy to share a 2-min Loom’) — press Enter"
                    className="reach-input h-10 w-full rounded-xl px-3 text-base sm:h-9 sm:text-xs"
                  />
                </div>
              </div>
            </Tray>

            {generateError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-xs text-danger-ink"
              >
                <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{generateError}</span>
              </div>
            )}

            {/* Plain-Text Email Composer (Paper-White Sheet inside Tray) */}
            <Tray>
              <TrayCard className="overflow-hidden focus-within:border-ring">
                {/* To Row */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-border bg-subtle/70 px-4 py-2.5 text-xs">
                  <span className="w-14 shrink-0 font-mono uppercase tracking-wider text-muted-foreground">
                    To
                  </span>
                  <span className="font-mono font-semibold text-foreground">
                    {founder.inferredEmail}
                  </span>
                  <span className="text-muted-foreground">
                    · redirected safely to your test inbox
                  </span>
                </div>

                {/* Subject Row */}
                <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
                  <label
                    htmlFor={ids.subject}
                    className="w-14 shrink-0 font-mono text-xs uppercase tracking-wider text-muted-foreground"
                  >
                    Subject
                  </label>
                  <input
                    id={ids.subject}
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    disabled={isGenerating}
                    className="w-full bg-transparent text-base font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-sm"
                    placeholder="Concise, concrete subject line"
                  />
                </div>

                {/* Body Textarea */}
                <div className="relative">
                  {isGenerating && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-card/75 backdrop-blur-[1px]">
                      <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground shadow-[var(--shadow-card)]">
                        <Loader2
                          className="size-4 animate-spin text-brand"
                          aria-hidden="true"
                        />
                        Composing grounded draft…
                      </div>
                    </div>
                  )}
                  <label htmlFor={ids.body} className="sr-only">
                    Email body
                  </label>
                  <textarea
                    id={ids.body}
                    rows={9}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    className="min-h-[220px] w-full resize-y bg-transparent px-4 py-3.5 text-base leading-[1.65] text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-[15px]"
                    placeholder="Plain-text founder email body…"
                  />
                </div>

                {/* Live Word Count + 4 Quality Checks Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-subtle px-4 py-2.5 text-xs">
                  <span className="tabular-data font-mono font-medium text-secondary-fg">
                    {liveWordCount} words{" "}
                    <span className="text-muted-foreground">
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
                      <Badge
                        key={chk.key}
                        variant={chk.ok ? "success" : "warning"}
                      >
                        {chk.ok ? (
                          <Check className="size-3" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="size-3" aria-hidden="true" />
                        )}
                        {chk.label}
                      </Badge>
                    ))}
                  </div>
                </div>
              </TrayCard>
            </Tray>

            {/* Grounded Facts Audit — clean hairline section */}
            <div className="space-y-2 border-t border-border pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Grounded Facts Audit · Zero Hallucination Proof
                </span>
                <span className="tabular-data font-mono text-xs text-muted-foreground">
                  {groundedFacts.length} verified facts cited
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {userFacts.map((item, idx) => (
                  <span
                    key={`u-${idx}`}
                    className="inline-flex max-w-full items-center gap-1 rounded-lg border border-brand/20 bg-brand-soft px-2.5 py-0.5 text-xs text-brand-ink"
                  >
                    <strong className="shrink-0 font-semibold">You:</strong>
                    <span className="truncate">{item.fact}</span>
                  </span>
                ))}
                {founderFacts.map((item, idx) => (
                  <span
                    key={`f-${idx}`}
                    className="inline-flex max-w-full items-center gap-1 rounded-lg border border-success/25 bg-success-soft px-2.5 py-0.5 text-xs text-success-ink"
                  >
                    <strong className="shrink-0 font-semibold">Founder:</strong>
                    <span className="truncate">{item.fact}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Safe Test-Send Tray */}
            <Tray>
              <TrayHeader>
                <div>
                  <h3 className="text-[13px] font-semibold text-foreground">
                    Safe Test-Send to Your Own Inbox
                  </h3>
                  <p className="text-xs text-secondary-fg">
                    {settings.smtp.enabled
                      ? `Using your personal SMTP (${settings.smtp.host}) · startup domains still blocked.`
                      : "Zero-config Ethereal Email test inbox active — returns a live rendered preview URL."}
                  </p>
                </div>

                <Badge
                  variant="warning"
                  dot
                  title={`Assignment Safety Mode: Test sends go only to your own address. ${startup.domain} is hard-blocked.`}
                >
                  <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Safety Mode · {startup.domain} blocked</span>
                </Badge>
              </TrayHeader>

              <TrayCard className="space-y-3 p-4">
                <div>
                  <label
                    htmlFor={ids.testRecipient}
                    className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Your Test Recipient Email
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id={ids.testRecipient}
                      type="email"
                      autoComplete="email"
                      value={testRecipient}
                      onChange={(e) => setTestRecipient(e.target.value)}
                      placeholder="your.name@gmail.com"
                      className="reach-input h-10 flex-1 rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                    />
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => void handleSendTest()}
                      disabled={isSending || isGenerating}
                    >
                      {isSending ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          Sending test…
                        </>
                      ) : (
                        <>
                          <Send className="size-3.5" aria-hidden="true" />
                          Send Test Email
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {recipientMatchesStartupDomain && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger-ink"
                  >
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      Blocked by safety guardrail: <strong>{startup.domain}</strong> is the target startup domain. Enter your own test email address instead.
                    </span>
                  </div>
                )}

                {sendError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger-ink"
                  >
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{sendError}</span>
                  </div>
                )}

                {sendSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-success/30 bg-success-soft p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-success-ink">
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        Delivered via{" "}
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
                          className="pressable inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                        >
                          Open rendered email
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-secondary-fg">
                      Outreach tracker updated automatically to{" "}
                      <strong className="text-foreground">Test Sent</strong>.
                    </p>
                  </div>
                )}
              </TrayCard>
            </Tray>
          </div>

          {/* RIGHT PANE: Calm Hairline-Divided Recipient Signal Dossier */}
          <aside className="bg-tray/65 p-5 lg:col-span-5 lg:overflow-y-auto">
            <TrayCard className="divide-y divide-border overflow-hidden">
              {/* Recipient Header + Signal Meter */}
              <div className="space-y-2.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Recipient Signal Dossier
                  </span>
                  <SignalMeter
                    score={match.score}
                    breakdown={match.breakdown}
                    size="md"
                    showMax
                  />
                </div>
                <div>
                  <h3 className="font-editorial text-[22px] font-medium leading-tight tracking-[-0.02em] text-foreground">
                    {founder.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-secondary-fg">
                    {founder.role} · {startup.name} ({startup.stage}) · {founder.location}
                  </p>
                </div>

                {match.sharedFacts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {match.sharedFacts.map((fact) => (
                      <span
                        key={fact}
                        className="rounded-lg border border-brand/20 bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink"
                      >
                        {fact}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Founder Context */}
              <div className="space-y-3 p-4">
                <div className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Founder Context
                </div>
                <p className="text-xs leading-relaxed text-secondary-fg">
                  {founder.bioSummary}
                </p>

                {founder.recentHook && (
                  <div className="rounded-r-xl border-l-2 border-brand bg-brand-soft/65 py-2 pl-3 pr-3 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-brand-ink">
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      Founder Hook:
                    </span>{" "}
                    <span className="text-foreground">{founder.recentHook}</span>
                  </div>
                )}

                <div className="grid gap-3 pt-0.5 text-xs sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center gap-1 font-semibold text-muted-foreground">
                      <GraduationCap className="size-3.5" aria-hidden="true" />
                      Education
                    </div>
                    <div className="space-y-1 text-foreground">
                      {founder.education.map((edu) => (
                        <div key={edu}>{edu}</div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center gap-1 font-semibold text-muted-foreground">
                      <Building2 className="size-3.5" aria-hidden="true" />
                      Past Companies
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {founder.pastCompanies.map((co) => (
                        <span
                          key={co}
                          className="rounded-lg bg-muted px-2 py-0.5 text-xs text-foreground"
                        >
                          {co}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Startup Context */}
              <div className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Startup · {startup.name}
                  </span>
                  <Badge variant="info" shape="tag">
                    {startup.stage}
                  </Badge>
                </div>
                <p className="text-[13px] font-medium text-foreground">
                  {startup.tagline}
                </p>
                <p className="text-xs text-secondary-fg">
                  <strong className="font-semibold text-foreground">Funding:</strong>{" "}
                  {startup.fundingSummary} ·{" "}
                  <strong className="font-semibold text-foreground">Team:</strong>{" "}
                  {startup.teamSize}
                </p>

                <div className="rounded-r-xl border-l-2 border-warning bg-warning-soft/65 py-2 pl-3 pr-3 text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold text-warning-ink">
                    <Newspaper className="size-3.5" aria-hidden="true" />
                    Recent News Hook:
                  </span>{" "}
                  <span className="text-foreground">{startup.recentNewsHook}</span>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                    Tech Stack
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {startup.techStack.map((tech) => (
                      <span
                        key={tech}
                        className="rounded-lg bg-muted px-2 py-0.5 font-mono text-xs text-foreground"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                    Hiring Focus
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {startup.hiringFocus.map((role) => (
                      <span
                        key={role}
                        className="rounded-lg border border-border px-2 py-0.5 text-xs text-secondary-fg"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Proof-of-Work Reference */}
              <div className="space-y-2 p-4">
                <div className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Your Proof-of-Work Reference
                </div>
                {profile.projects.length > 0 ? (
                  <ul className="space-y-1.5 text-xs text-secondary-fg">
                    {profile.projects.slice(0, 3).map((proj, idx) => (
                      <li key={idx} className="leading-relaxed">
                        <span className="font-mono text-muted-foreground">
                          {String(idx + 1).padStart(2, "0")} ·
                        </span>{" "}
                        {proj}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Add shipped projects in Background to anchor stronger proof-of-work lines.
                  </p>
                )}
              </div>
            </TrayCard>
          </aside>
        </div>
      </div>
    </div>
  );
}
