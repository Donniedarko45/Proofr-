"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  KeyRound,
  Lock,
  Mail,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { OptionalSettings } from "@/lib/storage";
import { cn } from "@/lib/utils";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: OptionalSettings;
  onSaveSettings: (next: OptionalSettings) => void;
  onResetWorkspace: () => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onSaveSettings,
  onResetWorkspace,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<OptionalSettings>(settings);
  const [openSection, setOpenSection] = useState<"ollama" | "byok" | "smtp" | null>(
    null
  );
  const [savedToast, setSavedToast] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setDraft(settings);
    setConfirmReset(false);
  }, [settings, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = () => {
    onSaveSettings(draft);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        className="animate-modal-in flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-elevated)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2
              id="settings-modal-title"
              className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]"
            >
              Engine &amp; Delivery Settings
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
              Zero paid API keys required — optional local or BYOK upgrades stay strictly in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="mapped-transition rounded-md p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Active Zero-Key Banner */}
          <div className="rounded-lg border border-[var(--sem-success)]/25 bg-[var(--sem-success-soft)] p-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sem-success)]" />
              <div className="space-y-1 text-[12.5px]">
                <p className="font-semibold text-[var(--sem-success)]">
                  Zero-Key Local Mode Active by Default
                </p>
                <p className="text-[var(--ink-secondary)] leading-relaxed">
                  PDF parsing (`unpdf`), 5-dimension TF-IDF matching, anti-fluff grounded email drafting,
                  live DNS MX/SPF/DMARC verification, and Ethereal Email test previews all work locally
                  with <strong className="font-medium text-[var(--ink-primary)]">$0 cost</strong>.
                </p>
              </div>
            </div>
          </div>

          {/* LLM Provider Selector */}
          <div className="space-y-2">
            <label className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
              Drafting &amp; CV Enhancement Engine
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "none", label: "Local Engine", sub: "Zero-key · Instant" },
                  { id: "ollama", label: "Local Ollama", sub: "Self-hosted LLM" },
                  { id: "byok", label: "Free-Tier BYOK", sub: "Groq / Gemini" },
                ] as const
              ).map((opt) => {
                const selected = draft.llm.provider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({
                        ...prev,
                        llm: { ...prev.llm, provider: opt.id },
                      }));
                      if (opt.id === "ollama") setOpenSection("ollama");
                      if (opt.id === "byok") setOpenSection("byok");
                    }}
                    className={cn(
                      "mapped-transition rounded-lg border px-3 py-2.5 text-left",
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    <div
                      className={cn(
                        "text-[13px] font-semibold",
                        selected ? "text-[var(--accent-ink)]" : "text-[var(--ink-primary)]"
                      )}
                    >
                      {opt.label}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible: Local Ollama */}
          <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() =>
                setOpenSection((cur) => (cur === "ollama" ? null : "ollama"))
              }
              className="flex w-full items-center justify-between bg-[var(--surface-subtle)] px-3.5 py-2.5 text-left text-[13px] font-medium text-[var(--ink-primary)]"
            >
              <span className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                Optional: Local Ollama Configuration
              </span>
              {openSection === "ollama" ? (
                <ChevronDown className="h-4 w-4 text-[var(--ink-muted)]" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
              )}
            </button>
            {openSection === "ollama" && (
              <div className="space-y-3 border-t border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      Ollama Base URL
                    </label>
                    <input
                      type="url"
                      value={draft.llm.ollamaBaseUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, ollamaBaseUrl: e.target.value },
                        }))
                      }
                      placeholder="http://localhost:11434"
                      className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12.5px] text-[var(--ink-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      Model Name
                    </label>
                    <input
                      type="text"
                      value={draft.llm.ollamaModel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, ollamaModel: e.target.value },
                        }))
                      }
                      placeholder="llama3.2"
                      className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12.5px] text-[var(--ink-primary)]"
                    />
                  </div>
                </div>
                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  If Ollama is unreachable, Reach automatically falls back to the deterministic zero-key local engine.
                </p>
              </div>
            )}
          </div>

          {/* Collapsible: Optional Free-Tier BYOK */}
          <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() =>
                setOpenSection((cur) => (cur === "byok" ? null : "byok"))
              }
              className="flex w-full items-center justify-between bg-[var(--surface-subtle)] px-3.5 py-2.5 text-left text-[13px] font-medium text-[var(--ink-primary)]"
            >
              <span className="flex items-center gap-2">
                <KeyRound className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                Optional: Free-Tier BYOK (Groq / Gemini OpenAI-Compatible)
              </span>
              {openSection === "byok" ? (
                <ChevronDown className="h-4 w-4 text-[var(--ink-muted)]" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
              )}
            </button>
            {openSection === "byok" && (
              <div className="space-y-3 border-t border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        llm: {
                          ...prev.llm,
                          provider: "byok",
                          byokBaseUrl: "https://api.groq.com/openai/v1",
                          byokModel: "llama-3.3-70b-versatile",
                        },
                      }))
                    }
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-muted)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    Preset: Groq Free Tier
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        llm: {
                          ...prev.llm,
                          provider: "byok",
                          byokBaseUrl:
                            "https://generativelanguage.googleapis.com/v1beta/openai",
                          byokModel: "gemini-2.0-flash",
                        },
                      }))
                    }
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-muted)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    Preset: Gemini OpenAI-Compat
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      API Base URL
                    </label>
                    <input
                      type="url"
                      value={draft.llm.byokBaseUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, byokBaseUrl: e.target.value },
                        }))
                      }
                      placeholder="https://api.groq.com/openai/v1"
                      className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      Model ID
                    </label>
                    <input
                      type="text"
                      value={draft.llm.byokModel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, byokModel: e.target.value },
                        }))
                      }
                      placeholder="llama-3.3-70b-versatile"
                      className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                    API Key (stored only in your browser localStorage)
                  </label>
                  <input
                    type="password"
                    value={draft.llm.byokApiKey}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        llm: { ...prev.llm, byokApiKey: e.target.value },
                      }))
                    }
                    placeholder="gsk_... or AIza..."
                    className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Collapsible: Optional Personal SMTP */}
          <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() =>
                setOpenSection((cur) => (cur === "smtp" ? null : "smtp"))
              }
              className="flex w-full items-center justify-between bg-[var(--surface-subtle)] px-3.5 py-2.5 text-left text-[13px] font-medium text-[var(--ink-primary)]"
            >
              <span className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                Optional: Personal SMTP (Gmail App Password for real self-test)
                {draft.smtp.enabled && (
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent-ink)]">
                    Enabled
                  </span>
                )}
              </span>
              {openSection === "smtp" ? (
                <ChevronDown className="h-4 w-4 text-[var(--ink-muted)]" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
              )}
            </button>
            {openSection === "smtp" && (
              <div className="space-y-3 border-t border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5">
                <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
                  <input
                    type="checkbox"
                    checked={draft.smtp.enabled}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        smtp: { ...prev.smtp, enabled: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  Use custom SMTP instead of zero-config Ethereal Preview inbox
                </label>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      SMTP Host
                    </label>
                    <input
                      type="text"
                      value={draft.smtp.host}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          smtp: { ...prev.smtp, host: e.target.value },
                        }))
                      }
                      placeholder="smtp.gmail.com"
                      className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      Port
                    </label>
                    <input
                      type="number"
                      value={draft.smtp.port}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          smtp: {
                            ...prev.smtp,
                            port: Number(e.target.value) || 587,
                          },
                        }))
                      }
                      className="tabular-data w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      Username / Email
                    </label>
                    <input
                      type="email"
                      value={draft.smtp.user}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          smtp: { ...prev.smtp, user: e.target.value },
                        }))
                      }
                      placeholder="you@gmail.com"
                      className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[12.5px] text-[var(--ink-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      App Password
                    </label>
                    <input
                      type="password"
                      value={draft.smtp.pass}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          smtp: { ...prev.smtp, pass: e.target.value },
                        }))
                      }
                      placeholder="16-char Gmail App Password"
                      className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)]"
                    />
                  </div>
                </div>

                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  Safe Test-Send guardrails remain hardcoded even with custom SMTP — target startup domains and founder emails are always blocked.
                </p>
              </div>
            )}
          </div>

          {/* Privacy Guarantee */}
          <div className="flex items-start gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3 text-[12px] text-[var(--ink-secondary)]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
            <span>
              All optional keys and SMTP credentials stay exclusively in your browser{" "}
              <code className="font-mono text-[11px]">localStorage</code> and are sent only per-request over local API routes. Nothing is persisted server-side.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-5 py-3">
          <div>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="mapped-transition inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-medium text-[var(--sem-danger)] hover:bg-[var(--sem-danger-soft)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset demo state
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetWorkspace();
                    setConfirmReset(false);
                    onClose();
                  }}
                  className="rounded-md bg-[var(--sem-danger)] px-2.5 py-1 text-[12px] font-medium text-white"
                >
                  Confirm reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--sem-success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Saved locally
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="mapped-transition rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="mapped-transition rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              Save settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
