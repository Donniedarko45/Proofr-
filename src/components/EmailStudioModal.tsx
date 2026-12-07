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
  ChevronLeft,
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
  Trash2,
  X,
} from "lucide-react";
import type { ToastInput } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SignalMeter } from "@/components/ui/signal-meter";
import { FOCUSABLE_SELECTOR, useModalDialog } from "@/components/ui/use-modal-dialog";
import { pickInitialTone } from "@/lib/draft-queue";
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
import { cn, countWords, getFirstName, getInitials, shortSchoolName } from "@/lib/utils";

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
  /** Present while reviewing a batch of drafts one by one. */
  queue?: ReviewQueueControls;
}

export interface ReviewQueueControls {
  /** Founder ids in review order. */
  ids: string[];
  index: number;
  approvedIds: string[];
  /** Save this draft into Outreach and move to the next one. */
  onApprove: (draft: EmailDraft) => void;
  /** Keep the draft (with any edits) for later and move on. */
  onSkip: (draft: EmailDraft) => void;
  onPrevious: (draft: EmailDraft) => void;
  /** Delete this draft and move on. */
  onDiscard: () => void;
}

function detectApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const uaDataPlatform = (
    navigator as Navigator & { userAgentData?: { platform?: string } }
  ).userAgentData?.platform;
  if (uaDataPlatform) {
    return /macOS|iOS|Mac|iPhone|iPad/i.test(uaDataPlatform);
  }
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

const MOD_KEY_LABEL = detectApplePlatform() ? "⌘" : "Ctrl";

const TONE_OPTIONS: Array<{ value: EmailTone; label: string }> = [
  { value: "builder", label: "Builder" },
  { value: "alumni", label: "Alumni" },
  { value: "product-hook", label: "Product hook" },
  { value: "concise", label: "Short" },
];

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

const TONE_HINTS: Record<EmailTone, string> = {
  builder: "Leads with your stack and their latest move.",
  alumni: "Opens with what you share — a college or a past company.",
  "product-hook": "Opens on their most recent launch or milestone.",
  concise: "Under 85 words, written to be read on a phone.",
};

// ---------------------------------------------------------------------------
// Personal-detail highlighting: find the facts woven into the letter
// ---------------------------------------------------------------------------

type HighlightKind = "shared" | "them" | "you";

interface Highlight {
  start: number;
  end: number;
  kind: HighlightKind;
  label: string;
  note: string;
}

interface Needle {
  texts: string[];
  kind: HighlightKind;
  note: string;
}

const HIGHLIGHT_ORDER: HighlightKind[] = ["shared", "them", "you"];

// No padding on marks: the mirror layer must wrap exactly like the textarea.
// Box-shadow gives the tint a little breathing room without moving text.
const MARK_CLASS: Record<HighlightKind, string> = {
  shared:
    "rounded-[3px] bg-brand-soft text-transparent shadow-[0_0_0_2px_var(--brand-soft)]",
  them: "bg-transparent text-transparent underline decoration-brand decoration-[1.5px] underline-offset-[5px]",
  you: "rounded-[3px] bg-muted text-transparent shadow-[0_0_0_2px_var(--muted)]",
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripEndPunctuation(value: string): string {
  return value.trim().replace(/[.!?]+$/, "");
}

function factValue(fact: string): string {
  return fact.slice(fact.indexOf(":") + 1).trim();
}

function buildNeedles(ranked: RankedFounder, profile: UserProfile): Needle[] {
  const { founder, startup, match } = ranked;
  const first = getFirstName(founder.name) || founder.name;
  const needles: Needle[] = [];

  for (const fact of match.sharedFacts) {
    const lower = fact.toLowerCase();
    if (lower.startsWith("shared alma mater:")) {
      needles.push({ texts: [factValue(fact)], kind: "shared", note: `You and ${first} both studied here` });
    } else if (lower.startsWith("both worked at")) {
      needles.push({
        texts: [fact.replace(/^both worked at\s+/i, "").trim()],
        kind: "shared",
        note: `You and ${first} both worked here`,
      });
    } else if (lower.startsWith("shared stack & domain:")) {
      const items = factValue(fact).split(",").map((i) => i.trim()).filter(Boolean);
      // Prefer the list exactly as the generator writes it; fall back to single items after edits
      const texts = [items.slice(0, 3).join(", "), items.slice(0, 2).join(", "), ...items.slice(0, 3)];
      needles.push({ texts, kind: "shared", note: `In your stack and ${startup.name}'s` });
    }
  }

  const hooks: Array<[string | undefined, string]> = [
    [founder.recentHook, `${first}'s recent work`],
    [startup.recentNewsHook, `${startup.name} news`],
  ];
  for (const [hook, note] of hooks) {
    if (!hook) continue;
    const full = stripEndPunctuation(hook);
    // Fall back to the opening words if the user has edited the rest
    needles.push({ texts: [full, full.split(/\s+/).slice(0, 5).join(" ")], kind: "them", note });
  }

  for (const project of profile.projects) {
    const title = project.split(/\s+[—–-]\s+|\s*\(/)[0]?.trim() ?? "";
    if (title.length >= 3 && title.split(/\s+/).length <= 5) {
      needles.push({ texts: [title], kind: "you", note: "Your project" });
    }
  }
  for (const company of profile.pastCompanies.slice(0, 2)) {
    // The target startup's own name is not a fact about you, even if you interned there
    if (company.toLowerCase() === startup.name.toLowerCase()) continue;
    needles.push({ texts: [company], kind: "you", note: "Where you worked" });
  }
  const education = shortSchoolName(profile.education[0]);
  if (education) needles.push({ texts: [education], kind: "you", note: "Where you studied" });

  return needles;
}

function findHighlights(body: string, needles: Needle[]): Highlight[] {
  const taken: Highlight[] = [];
  for (const needle of needles) {
    for (const text of needle.texts) {
      if (text.length < 2) continue;
      const pattern = new RegExp(`(?<![\\w])${escapeRegExp(text)}(?![\\w])`, "gi");
      // Mark each fact once, at its first free occurrence, so the letter stays calm
      const hit = [...body.matchAll(pattern)].find((m) => {
        const start = m.index ?? 0;
        const end = start + m[0].length;
        return !taken.some((h) => start < h.end && end > h.start);
      });
      if (hit) {
        const start = hit.index ?? 0;
        taken.push({ start, end: start + hit[0].length, kind: needle.kind, label: hit[0], note: needle.note });
        break;
      }
    }
  }
  taken.sort((a, b) => a.start - b.start);

  // Merge lists of the same kind ("Python, PyTorch and TypeScript") into one mark
  const merged: Highlight[] = [];
  for (const h of taken) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.kind === h.kind &&
      /^(?:,\s*|\s+and\s+|,\s*and\s+|\s*\/\s*)$/.test(body.slice(prev.end, h.start))
    ) {
      prev.end = h.end;
      prev.label = body.slice(prev.start, h.end);
      continue;
    }
    merged.push({ ...h });
  }
  return merged;
}

function renderMarkedLetter(body: string, highlights: Highlight[]) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  highlights.forEach((h, idx) => {
    if (h.start > cursor) parts.push(body.slice(cursor, h.start));
    parts.push(
      <mark key={`${h.start}-${idx}`} className={MARK_CLASS[h.kind]}>
        {body.slice(h.start, h.end)}
      </mark>
    );
    cursor = h.end;
  });
  // Trailing newline keeps the mirror's last line the same height as the textarea's
  parts.push(`${body.slice(cursor)}\n`);
  return parts;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function connectionSentence(sharedFacts: string[], first: string, startupName: string): string {
  const find = (prefix: string) =>
    sharedFacts.find((f) => f.toLowerCase().startsWith(prefix));
  const college = find("shared alma mater:");
  if (college) return `You and ${first} both studied at ${factValue(college)}.`;
  const company = find("both worked at");
  if (company) return `You and ${first} both worked at ${company.replace(/^both worked at\s+/i, "")}.`;
  const stack = find("shared stack & domain:");
  if (stack) {
    const items = factValue(stack).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 3);
    return `${startupName} builds with ${joinList(items)} — so do you.`;
  }
  const interest = find("shared interest:");
  if (interest) return `You and ${first} care about the same things: ${factValue(interest)}.`;
  return `No direct overlap yet — this draft leans on ${first}'s recent work.`;
}

function HighlightSwatch({ kind }: { kind: HighlightKind }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block w-4 shrink-0",
        kind === "shared" && "h-3 rounded-[3px] bg-brand-soft ring-1 ring-brand/35",
        kind === "you" && "h-3 rounded-[3px] bg-muted ring-1 ring-border-strong",
        kind === "them" && "h-2 border-b-[1.5px] border-brand"
      )}
    />
  );
}

function PersonBadge({
  initials,
  label,
  variant,
}: {
  initials: string;
  label: string;
  variant: "you" | "them";
}) {
  return (
    <div className="flex w-14 shrink-0 flex-col items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn(
          "flex size-10 items-center justify-center rounded-full text-xs font-semibold tracking-[-0.01em]",
          variant === "you"
            ? "bg-primary text-primary-foreground"
            : "border border-border-strong bg-card text-foreground"
        )}
      >
        {initials}
      </span>
      <span className="w-full truncate text-center text-xs text-muted-foreground">
        {label}
      </span>
    </div>
  );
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
  queue,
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
  const [factsOpen, setFactsOpen] = useState(false);
  const [isRevealing, setIsRevealing] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const angleInputRef = useRef<HTMLInputElement | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealFrameRef = useRef<number | null>(null);
  const revealTargetRef = useRef("");
  const generateAbortRef = useRef<AbortController | null>(null);
  const generateSeqRef = useRef(0);

  // Escape, the backdrop and the close button all go through the latest handleClose.
  const closeRef = useRef(onClose);
  const dialogRef = useModalDialog({
    open: Boolean(ranked),
    onClose: () => closeRef.current(),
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
      if (revealFrameRef.current !== null) cancelAnimationFrame(revealFrameRef.current);
      generateAbortRef.current?.abort();
      generateAbortRef.current = null;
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

  /** Jump straight to the finished letter (user clicked or typed mid-reveal). */
  const finishReveal = useCallback(() => {
    if (revealFrameRef.current !== null) {
      cancelAnimationFrame(revealFrameRef.current);
      revealFrameRef.current = null;
      setBody(revealTargetRef.current);
    }
    setIsRevealing(false);
  }, []);

  /** Stream a fresh draft into the letter word by word, quickly (<= ~0.7s). */
  const revealBody = useCallback((full: string) => {
    if (revealFrameRef.current !== null) cancelAnimationFrame(revealFrameRef.current);
    revealFrameRef.current = null;
    revealTargetRef.current = full;

    const tokens = full.split(/(\s+)/);
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || tokens.length < 6) {
      setBody(full);
      setIsRevealing(false);
      return;
    }

    const duration = Math.min(720, Math.max(360, tokens.length * 3));
    const startedAt = performance.now();
    setIsRevealing(true);

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) * (1 - progress);
      setBody(tokens.slice(0, Math.max(1, Math.ceil(tokens.length * eased))).join(""));
      if (progress < 1) {
        revealFrameRef.current = requestAnimationFrame(step);
      } else {
        revealFrameRef.current = null;
        setBody(full);
        setIsRevealing(false);
      }
    };
    revealFrameRef.current = requestAnimationFrame(step);
  }, []);

  const generateDraft = useCallback(
    async (targetTone: EmailTone, noteOverride?: string) => {
      if (!ranked) return;
      generateAbortRef.current?.abort();
      const controller = new AbortController();
      generateAbortRef.current = controller;
      const reqSeq = ++generateSeqRef.current;

      setIsGenerating(true);
      setGenerateError(null);
      try {
        const response = await fetch("/api/generate-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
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
        if (controller.signal.aborted || generateSeqRef.current !== reqSeq) return;
        if (!response.ok || !data.ok || !data.draft) {
          setGenerateError(data.error ?? "Failed to generate grounded email.");
          return;
        }
        setDraftId(data.draft.id);
        setCreatedAt(data.draft.createdAt);
        setSubject(data.draft.subject);
        revealBody(data.draft.body);
        setGroundedFacts(data.draft.groundedFacts);
        setGeneratedBy(data.draft.generatedBy);
        onSaveDraft(data.draft, false);
      } catch {
        if (controller.signal.aborted || generateSeqRef.current !== reqSeq) return;
        setGenerateError("Network error while generating email draft.");
      } finally {
        if (generateSeqRef.current === reqSeq) {
          setIsGenerating(false);
        }
      }
    },
    [ranked, profile, customNote, settings, onSaveDraft, revealBody]
  );

  // Sync draft state whenever target founder changes
  useEffect(() => {
    generateAbortRef.current?.abort();
    generateAbortRef.current = null;
    generateSeqRef.current += 1;
    setIsGenerating(false);

    if (!ranked) return;
    setSendError(null);
    setSendSuccess(null);
    setGenerateError(null);
    setCopied(false);
    setSavedNotice(false);
    setAngleOpen(false);
    setContextOpen(false);
    setMobileDossierOpen(false);
    setFactsOpen(false);
    setTestRecipient(profile.email || "demo.builder@example.com");

    if (existingDraft && existingDraft.founderId === ranked.founder.id) {
      if (revealFrameRef.current !== null) cancelAnimationFrame(revealFrameRef.current);
      revealFrameRef.current = null;
      setIsRevealing(false);
      setTone(existingDraft.tone);
      setSubject(existingDraft.subject);
      setBody(existingDraft.body);
      setGroundedFacts(existingDraft.groundedFacts);
      setGeneratedBy(existingDraft.generatedBy);
      setDraftId(existingDraft.id);
      setCreatedAt(existingDraft.createdAt);
    } else {
      const initialTone = pickInitialTone(ranked.match);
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
      const minHeight = window.innerWidth < 640 ? 200 : 260;
      el.style.height = "auto";
      el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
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

  const needles = useMemo(
    () => (ranked ? buildNeedles(ranked, profile) : []),
    [ranked, profile]
  );
  const highlights = useMemo(() => findHighlights(body, needles), [body, needles]);
  const letterItems = useMemo(() => {
    const seen = new Set<string>();
    return highlights
      .filter((h) => {
        const key = `${h.kind}:${h.label.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => HIGHLIGHT_ORDER.indexOf(a.kind) - HIGHLIGHT_ORDER.indexOf(b.kind));
  }, [highlights]);

  const buildCurrentDraft = (): EmailDraft | null => {
    if (!ranked) return null;
    const now = new Date().toISOString();
    return {
      id: draftId || `draft-${ranked.founder.id}-${Date.now()}`,
      founderId: ranked.founder.id,
      startupId: ranked.startup.id,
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

  const draftReady = Boolean(body.trim()) && !isGenerating && !isRevealing;

  const handleClose = () => {
    // While reviewing a batch, closing keeps any edits to the current draft.
    if (queue && draftReady) {
      const draft = buildCurrentDraft();
      if (draft) onSaveDraft(draft, false);
    }
    onClose();
  };

  useEffect(() => {
    closeRef.current = handleClose;
  });

  const runQueueAction = (action: (draft: EmailDraft) => void) => {
    if (!draftReady) return;
    const draft = buildCurrentDraft();
    if (draft) action(draft);
  };

  if (!ranked) return null;

  const { founder, startup, match } = ranked;
  const founderFirstName = getFirstName(founder.name) || founder.name;

  const handleSave = () => {
    const draft = buildCurrentDraft();
    if (!draft) return;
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
    const domainPart = (trimmed.split("@")[1] ?? "").replace(/\.+$/, "");
    const targetDomain = startup.domain.toLowerCase().replace(/\.+$/, "");
    return (
      Boolean(domainPart) &&
      (domainPart === targetDomain || domainPart.endsWith(`.${targetDomain}`))
    );
  })();

  const isUsingExternalLlm =
    settings.llm.provider === "ollama" ||
    (settings.llm.provider === "byok" &&
      Boolean(
        settings.llm.byokApiKey.trim() ||
          settings.accountSecrets?.hasByokApiKey
      ));

  const handleSendTest = async () => {
    if (recipientMatchesStartupDomain) return;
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

    const currentDraft = buildCurrentDraft();
    if (!currentDraft) return;

    setIsSending(true);
    try {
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
  const sharedChips = match.sharedFacts
    .filter((f) => !/^(stage fit|role fit|same hub):/i.test(f))
    .slice(0, 3)
    .map(formatSharedFact);
  const connectionLine = connectionSentence(match.sharedFacts, founderFirstName, startup.name);
  const readSeconds = Math.max(5, Math.round(((liveWordCount / 230) * 60) / 5) * 5);
  const isBusy = isGenerating || isRevealing;
  const showSkeleton = isGenerating && !body.trim();
  const kindLabel: Record<HighlightKind, string> = {
    shared: "Shared ground",
    them: `About ${founderFirstName}`,
    you: "About you",
  };

  const qualityChecks = [
    { key: "hasSharedHook", label: "Shared hook", ok: liveQuality.hasSharedHook },
    { key: "concise", label: "Concise", ok: liveQuality.concise },
    { key: "noBuzzwords", label: "No buzzwords", ok: liveQuality.noBuzzwords },
    { key: "clearCta", label: "Clear ask", ok: liveQuality.clearCta },
  ] as const;

  // Shared by the textarea and its highlight mirror so both wrap identically
  const letterTextClass =
    "px-5 py-6 text-base leading-[1.75] whitespace-pre-wrap [overflow-wrap:break-word] sm:px-8 sm:text-[15px]";

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (queue && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      runQueueAction(queue.onApprove);
      return;
    }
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
        onClick={handleClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={handleDialogKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in relative z-10 flex h-[100dvh] w-full max-w-[1120px] flex-col overflow-hidden border-border bg-card shadow-[var(--shadow-elevated)] outline-none sm:h-[92dvh] sm:max-h-[880px] sm:rounded-2xl sm:border"
      >
        {/* Header: who this letter is for, plus document actions */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2.5">
              <h2
                id={ids.title}
                className="truncate text-[15px] font-semibold tracking-[-0.02em] text-foreground"
              >
                Email to {founder.name}
              </h2>
              <span className="truncate text-xs text-muted-foreground sm:text-[13px]">
                {founder.role} · {startup.name}
              </span>
            </div>

            <div className="hidden shrink-0 border-l border-border pl-3 sm:flex">
              <SignalMeter score={match.score} breakdown={match.breakdown} size="sm" />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleCopy()}
              aria-label={copied ? "Copied email draft" : "Copy email draft"}
              className="min-w-[44px] sm:min-w-0"
            >
              {copied ? (
                <Check className="size-3.5 text-success-ink" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
            </Button>

            {!queue && (
              <Button variant="secondary" size="sm" onClick={handleSave}>
                {savedNotice ? (
                  <Check className="size-3.5 text-success-ink" aria-hidden="true" />
                ) : (
                  <Save className="size-3.5" aria-hidden="true" />
                )}
                <span>{savedNotice ? "Saved" : "Save draft"}</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon"
              onClick={handleClose}
              aria-label={queue ? "Close review (keeps your edits)" : "Close email studio"}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </header>

        {/* Body: the letter on a tray (left), why it works (right) */}
        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:overflow-hidden">
          <div className="flex min-w-0 flex-col bg-tray lg:min-h-0 lg:border-r lg:border-border">
            <div className="flex flex-col gap-5 px-4 py-5 sm:px-8 sm:py-6 lg:flex-1 lg:overflow-y-auto">
              {/* You <-> founder: what this letter is built on */}
              <section
                aria-label={`What you share with ${founderFirstName}`}
                className="mx-auto w-full max-w-[640px]"
              >
                <div className="flex items-start gap-2 sm:gap-3">
                  <PersonBadge initials={getInitials(profile.name)} label="You" variant="you" />

                  <div className="relative flex min-h-10 min-w-0 flex-1 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="animate-draw-line absolute inset-x-0 top-5 h-px bg-border-strong"
                    />
                    {sharedChips.length > 0 ? (
                      <ul className="relative flex flex-wrap justify-center gap-1.5 py-1.5">
                        {sharedChips.map((chip, idx) => {
                          const Icon = chip.icon;
                          return (
                            <li
                              key={`${chip.text}-${idx}`}
                              style={{ animationDelay: `${180 + idx * 70}ms` }}
                              className="animate-fade-up inline-flex max-w-[13rem] items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-[var(--shadow-card)]"
                            >
                              <Icon className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
                              <span className="truncate">{chip.text}</span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <span className="relative my-1.5 rounded-full border border-dashed border-border-strong bg-card px-2.5 py-1 text-xs text-muted-foreground">
                        No direct overlap
                      </span>
                    )}
                  </div>

                  <PersonBadge
                    initials={getInitials(founder.name)}
                    label={founderFirstName}
                    variant="them"
                  />
                </div>
                <p className="mt-1 text-balance text-center text-[13px] text-secondary-fg">
                  {connectionLine}
                </p>
              </section>

              {/* Tone */}
              <div className="mx-auto flex w-full max-w-[640px] flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl
                    value={tone}
                    onChange={(nextTone) => {
                      setTone(nextTone);
                      void generateDraft(nextTone);
                    }}
                    ariaLabel="Select email tone"
                    options={TONE_OPTIONS}
                    className="max-w-full bg-card/60"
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
                          if (next) requestAnimationFrame(() => angleInputRef.current?.focus());
                          return next;
                        });
                      }}
                      className={cn(customNote.trim() && "text-foreground")}
                    >
                      <Plus
                        className={cn("size-3.5 transition-transform duration-150", angleOpen && "rotate-45")}
                        aria-hidden="true"
                      />
                      <span>Add angle</span>
                      {customNote.trim() && !angleOpen && (
                        <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
                      )}
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => void generateDraft(tone)}
                      disabled={isGenerating}
                      aria-label="Rewrite draft"
                      title="Rewrite draft"
                    >
                      <RefreshCw
                        className={cn("size-3.5", isGenerating && "animate-spin")}
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </div>

                <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
                  {TONE_HINTS[tone]}
                </p>

                {angleOpen && (
                  <div className="animate-fade-up flex items-center gap-2">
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
                      placeholder={
                        isUsingExternalLlm
                          ? "Prompt angle or line to weave in (e.g. Mention our sub-200ms benchmark)…"
                          : "Optional sentence to include verbatim (or prompt angle with Ollama/BYOK)"
                      }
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
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{generateError}</span>
                  </div>
                )}
              </div>

              {/* The letter */}
              <article
                aria-label={`Email to ${founder.name}`}
                className="mx-auto flex w-full max-w-[640px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-card)] transition-colors focus-within:border-border-strong lg:flex-[1_0_auto]"
              >
                <div className="space-y-2.5 border-b border-border px-5 pb-3.5 pt-4 sm:px-8">
                  <div className="flex items-center gap-3 text-[13px]">
                    <span className="w-14 shrink-0 text-muted-foreground">To</span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium text-foreground">{founder.name}</span>{" "}
                      <span className="font-mono text-xs text-muted-foreground">
                        &lt;{founder.inferredEmail}&gt;
                      </span>
                    </span>
                    {sendSuccess ? (
                      <span className="animate-stamp-in inline-flex shrink-0 items-center gap-1 rounded-full border border-success/30 bg-success-soft px-2 py-0.5 text-xs font-medium text-success-ink">
                        <Check className="size-3" aria-hidden="true" />
                        Test sent
                      </span>
                    ) : (
                      <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
                        <ShieldCheck className="size-3.5" aria-hidden="true" />
                        Test mode
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <label htmlFor={ids.subject} className="w-14 shrink-0 text-[13px] text-muted-foreground">
                      Subject
                    </label>
                    <input
                      id={ids.subject}
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      disabled={isGenerating}
                      placeholder="Short, concrete subject line"
                      className="min-w-0 flex-1 bg-transparent text-base font-semibold tracking-[-0.01em] text-foreground placeholder:font-normal placeholder:text-muted-foreground focus:outline-none sm:text-[15px]"
                    />
                  </div>
                </div>

                {/* Letter body: transparent textarea over a mirror that paints the highlights */}
                <div className="max-h-[34vh] overflow-y-auto sm:max-h-none sm:overflow-visible lg:flex-1">
                  <div
                    className="relative cursor-text"
                    onClick={(e) => {
                      if (e.target === e.currentTarget) textareaRef.current?.focus();
                    }}
                  >
                    {showSkeleton && (
                      <div aria-hidden="true" className="absolute inset-0 space-y-3 px-5 py-7 sm:px-8">
                        {[92, 100, 84, 0, 96, 70].map((w, i) =>
                          w === 0 ? (
                            <div key={i} className="h-3" />
                          ) : (
                            <div
                              key={i}
                              className="h-3 animate-pulse rounded bg-muted"
                              style={{ width: `${w}%` }}
                            />
                          )
                        )}
                      </div>
                    )}

                    <div
                      aria-hidden="true"
                      className={cn(
                        letterTextClass,
                        "pointer-events-none absolute inset-0 select-none text-transparent transition-opacity duration-300",
                        isBusy ? "opacity-0" : "opacity-100"
                      )}
                    >
                      {renderMarkedLetter(body, highlights)}
                    </div>

                    <label htmlFor={ids.body} className="sr-only">
                      Email body
                    </label>
                    <textarea
                      ref={textareaRef}
                      id={ids.body}
                      value={body}
                      readOnly={isRevealing}
                      onChange={(e) => setBody(e.target.value)}
                      onPointerDown={() => {
                        if (isRevealing) finishReveal();
                      }}
                      onKeyDown={() => {
                        if (isRevealing) finishReveal();
                      }}
                      placeholder={showSkeleton ? "" : `Write to ${founderFirstName}…`}
                      className={cn(
                        letterTextClass,
                        "relative block min-h-[200px] w-full resize-none overflow-hidden bg-transparent text-foreground caret-brand transition-opacity duration-200 placeholder:text-muted-foreground focus:outline-none sm:min-h-[280px]",
                        isGenerating && !isRevealing && body.trim() && "opacity-45"
                      )}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-5 py-2.5 text-xs sm:px-8">
                  <ul aria-label="Highlight key" className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-muted-foreground">
                    {HIGHLIGHT_ORDER.map((kind) => (
                      <li key={kind} className="inline-flex items-center gap-1.5">
                        <HighlightSwatch kind={kind} />
                        <span>{kindLabel[kind]}</span>
                      </li>
                    ))}
                  </ul>
                  <span className="tabular-data font-mono text-muted-foreground">
                    {liveWordCount} words · ~{readSeconds}s read
                  </span>
                </div>
              </article>

              {/* Quality checks */}
              <ul
                aria-label="Draft quality checks"
                className="mx-auto flex w-full max-w-[640px] flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs"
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
                      <Check className="size-3.5 shrink-0 text-success-ink" aria-hidden="true" />
                    ) : (
                      <Circle className="size-3 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                    )}
                    <span>{chk.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Send a test to yourself */}
            <div className="shrink-0 border-t border-border bg-card px-4 py-3.5 sm:px-8">
              <div className="mx-auto w-full max-w-[640px]">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={ids.testRecipient} className="text-xs font-medium text-secondary-fg">
                    Send a test to your own inbox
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
                    onChange={(e) => {
                      setTestRecipient(e.target.value);
                      if (sendError) setSendError(null);
                    }}
                    placeholder="you@domain.com"
                    className="reach-input h-11 min-w-0 flex-1 rounded-lg bg-card px-3 font-mono text-base sm:h-9 sm:text-[13px]"
                  />
                  <Button
                    variant={queue ? "secondary" : "primary"}
                    size="md"
                    className="w-full sm:w-auto"
                    onClick={() => void handleSendTest()}
                    disabled={isSending || isBusy || recipientMatchesStartupDomain}
                  >
                    {isSending ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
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
                  <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Goes only to you — never to {founderFirstName}
                    {settings.smtp.enabled ? ` (SMTP · ${startup.domain} blocked)` : ` (${startup.domain} blocked)`}.
                  </span>
                </p>

                {recipientMatchesStartupDomain && (
                  <div
                    role="alert"
                    className="mt-2.5 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger-ink"
                  >
                    <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      <strong className="font-semibold">{startup.domain}</strong> is blocked in test mode.
                      Enter your own email address.
                    </span>
                  </div>
                )}

                {sendError && !recipientMatchesStartupDomain && (
                  <div
                    role="alert"
                    className="mt-2.5 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger-ink"
                  >
                    <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>{sendError}</span>
                  </div>
                )}

                {sendSuccess && (
                  <div
                    role="status"
                    className="animate-fade-up mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2 text-xs text-success-ink"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Check className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Sent via {sendSuccess.mode === "ethereal" ? "Ethereal preview" : "SMTP"} to{" "}
                        <span className="font-mono font-medium">{sendSuccess.sentTo}</span>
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
          </div>

          {/* RIGHT: why this email works (collapsed under the letter on mobile) */}
          <aside className="min-w-0 border-t border-border bg-card lg:overflow-y-auto lg:border-t-0">
            <button
              type="button"
              aria-expanded={mobileDossierOpen}
              aria-controls={ids.mobileDossier}
              onClick={() => setMobileDossierOpen((prev) => !prev)}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left lg:hidden"
            >
              <span className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
                Why this email works
              </span>
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                {letterItems.length} personal details
                <ChevronDown
                  className={cn("size-4 transition-transform duration-150", mobileDossierOpen && "rotate-180")}
                  aria-hidden="true"
                />
              </span>
            </button>

            <div
              id={ids.mobileDossier}
              className={cn(
                "space-y-6 border-t border-border px-4 py-5 sm:px-6 lg:block lg:border-t-0 lg:py-6",
                mobileDossierOpen ? "block" : "hidden"
              )}
            >
              {/* What's personal in this letter, and where it came from */}
              <section aria-labelledby={`${ids.context}-why`}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3
                    id={`${ids.context}-why`}
                    className="text-[13px] font-semibold tracking-[-0.01em] text-foreground"
                  >
                    Why this email works
                  </h3>
                  <span className="tabular-data font-mono text-xs text-muted-foreground">
                    {letterItems.length}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Every highlighted line in the letter traces back to a real fact.
                </p>

                {letterItems.length > 0 ? (
                  <ul className={cn("mt-4 space-y-3.5 transition-opacity duration-300", isBusy && "opacity-40")}>
                    {letterItems.map((item) => (
                      <li key={`${item.kind}-${item.label}`} className="flex items-start gap-3">
                        <span className="mt-1.5 flex">
                          <HighlightSwatch kind={item.kind} />
                        </span>
                        <div className="min-w-0">
                          <p className="line-clamp-2 text-[13px] leading-snug text-foreground">
                            {item.label.charAt(0).toUpperCase() + item.label.slice(1)}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.note}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 rounded-lg border border-dashed border-border-strong px-3 py-3 text-[13px] leading-relaxed text-muted-foreground">
                    {isBusy
                      ? "Writing…"
                      : `Nothing personal in the letter yet. Mention something you share with ${founderFirstName}, or their recent work.`}
                  </p>
                )}
              </section>

              {/* Source facts the engine was given */}
              <section aria-label="Source facts" className="border-t border-border pt-4">
                <button
                  type="button"
                  aria-expanded={factsOpen}
                  aria-controls={`${ids.context}-facts`}
                  onClick={() => setFactsOpen((prev) => !prev)}
                  className="-mx-2 flex min-h-[44px] w-[calc(100%+1rem)] cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-semibold tracking-[-0.01em] text-foreground transition-colors hover:bg-subtle sm:min-h-[36px]"
                >
                  <span>
                    Source facts{" "}
                    <span className="tabular-data font-mono text-xs font-normal text-muted-foreground">
                      {groundedFacts.length}
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
                      factsOpen && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                </button>

                {factsOpen && (
                  <div id={`${ids.context}-facts`} className="mt-3 space-y-4">
                    {userFacts.length > 0 && (
                      <div>
                        <h4 className="text-xs font-medium text-muted-foreground">From you</h4>
                        <ul className="mt-1.5 space-y-1">
                          {userFacts.map((item, idx) => {
                            const { label, detail } = splitFactLabel(item.fact);
                            return (
                              <li key={`u-${idx}`} className="text-[13px] leading-relaxed text-secondary-fg">
                                {label && <span className="font-medium text-foreground">{label}: </span>}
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
                              <li key={`f-${idx}`} className="text-[13px] leading-relaxed text-secondary-fg">
                                {label && <span className="font-medium text-foreground">{label}: </span>}
                                <span className="break-words">{detail}</span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    {groundedFacts.length === 0 && (
                      <p className="text-[13px] text-muted-foreground">
                        Facts appear here once a draft is written.
                      </p>
                    )}
                  </div>
                )}
              </section>

              {/* Founder & startup context */}
              <section aria-label="Founder and startup context" className="border-t border-border pt-4">
                <button
                  type="button"
                  aria-expanded={contextOpen}
                  aria-controls={ids.context}
                  onClick={() => setContextOpen((prev) => !prev)}
                  className="-mx-2 flex min-h-[44px] w-[calc(100%+1rem)] cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-semibold tracking-[-0.01em] text-foreground transition-colors hover:bg-subtle sm:min-h-[36px]"
                >
                  <span>About {founderFirstName} &amp; {startup.name}</span>
                  <ChevronDown
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
                      contextOpen && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                </button>

                {contextOpen && (
                  <div id={ids.context} className="mt-3 space-y-4 text-[13px] leading-relaxed text-secondary-fg">
                    <p>{founder.bioSummary}</p>
                    <dl className="space-y-2.5 border-t border-border pt-3 text-xs">
                      {founder.education.length > 0 && (
                        <div>
                          <dt className="font-medium text-muted-foreground">Education</dt>
                          <dd className="mt-0.5 text-[13px] text-foreground">{founder.education.join(" · ")}</dd>
                        </div>
                      )}
                      {founder.pastCompanies.length > 0 && (
                        <div>
                          <dt className="font-medium text-muted-foreground">Past companies</dt>
                          <dd className="mt-0.5 text-[13px] text-foreground">{founder.pastCompanies.join(", ")}</dd>
                        </div>
                      )}
                      <div>
                        <dt className="font-medium text-muted-foreground">{startup.name}</dt>
                        <dd className="mt-0.5 space-y-1 text-[13px] text-foreground">
                          <p>{startup.tagline}</p>
                          <p className="text-xs text-secondary-fg">
                            {startup.stage} · {startup.teamSize} · {startup.fundingSummary}
                          </p>
                        </dd>
                      </div>
                      {startup.recentNewsHook && (
                        <div>
                          <dt className="font-medium text-muted-foreground">Latest news</dt>
                          <dd className="mt-0.5 text-[13px] text-foreground">{startup.recentNewsHook}</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                )}
              </section>
            </div>
          </aside>
        </div>

        {/* Review queue: approve into Outreach, skip for later, or discard */}
        {queue && (
          <div className="flex shrink-0 items-center gap-2 border-t border-border bg-card px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:gap-3 sm:px-5 sm:pb-2.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={queue.onDiscard}
              disabled={isBusy}
              className="text-danger-ink"
              aria-label={`Discard the draft to ${founder.name}`}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Discard</span>
            </Button>

            <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <p className="text-xs text-secondary-fg" role="status">
                <span className="tabular-data font-medium text-foreground">
                  {queue.index + 1} of {queue.ids.length}
                </span>
                <span className="hidden sm:inline">
                  {" "}
                  · {queue.approvedIds.length} approved
                </span>
                {queue.approvedIds.includes(founder.id) && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5 text-success-ink">
                    <Check className="size-3" aria-hidden="true" />
                    Approved
                  </span>
                )}
              </p>
              <ol aria-hidden="true" className="hidden max-w-full items-center gap-1 sm:flex">
                {queue.ids.map((id, i) => (
                  <li
                    key={id}
                    className={cn(
                      "h-1 w-3 rounded-full transition-colors duration-200 lg:w-4",
                      i === queue.index
                        ? "bg-brand"
                        : queue.approvedIds.includes(id)
                          ? "bg-success"
                          : "bg-border-strong"
                    )}
                  />
                ))}
              </ol>
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => runQueueAction(queue.onPrevious)}
              disabled={queue.index === 0 || !draftReady}
              aria-label="Previous draft"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runQueueAction(queue.onSkip)}
              disabled={!draftReady}
            >
              Skip
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => runQueueAction(queue.onApprove)}
              disabled={!draftReady}
              title={`Approve and add to Outreach (${MOD_KEY_LABEL} + Enter)`}
            >
              <Check className="size-3.5" aria-hidden="true" />
              <span>
                Approve
                <span className="hidden sm:inline">
                  {queue.index < queue.ids.length - 1 ? " & next" : " & finish"}
                </span>
              </span>
              <kbd className="ml-1 hidden rounded border border-primary-foreground/30 px-1 font-mono text-[10px] leading-4 opacity-80 md:inline">
                {MOD_KEY_LABEL}↵
              </kbd>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
