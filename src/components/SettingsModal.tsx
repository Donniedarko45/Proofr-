"use client";

import { useEffect, useId, useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tray, TrayCard } from "@/components/ui/tray";
import { useModalDialog } from "@/components/ui/use-modal-dialog";
import type { OptionalSettings } from "@/lib/storage";
import { cn } from "@/lib/utils";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: OptionalSettings;
  onSaveSettings: (
    next: OptionalSettings,
    options?: { clearByokApiKey?: boolean; clearSmtpPass?: boolean }
  ) => void;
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
  const [clearByokApiKey, setClearByokApiKey] = useState(false);
  const [clearSmtpPass, setClearSmtpPass] = useState(false);
  // Signed in: secrets live encrypted in the account and are never shown again.
  const account = settings.accountSecrets;

  const dialogRef = useModalDialog({ open, onClose });
  const baseId = useId();
  const ids = {
    title: `${baseId}-title`,
    ollamaPanel: `${baseId}-ollama-panel`,
    ollamaUrl: `${baseId}-ollama-url`,
    ollamaModel: `${baseId}-ollama-model`,
    byokPanel: `${baseId}-byok-panel`,
    byokUrl: `${baseId}-byok-url`,
    byokModel: `${baseId}-byok-model`,
    byokKey: `${baseId}-byok-key`,
    smtpPanel: `${baseId}-smtp-panel`,
    smtpEnabled: `${baseId}-smtp-enabled`,
    smtpHost: `${baseId}-smtp-host`,
    smtpPort: `${baseId}-smtp-port`,
    smtpUser: `${baseId}-smtp-user`,
    smtpPass: `${baseId}-smtp-pass`,
  };

  useEffect(() => {
    setDraft(settings);
    setConfirmReset(false);
    setClearByokApiKey(false);
    setClearSmtpPass(false);
  }, [settings, open]);

  if (!open) return null;

  const handleSave = () => {
    onSaveSettings(draft, { clearByokApiKey, clearSmtpPass });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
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
        className="animate-modal-in relative z-10 flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-elevated)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2
              id={ids.title}
              className="text-[20px] font-semibold leading-[1.15] tracking-[-0.02em] text-foreground"
            >
              Engine &amp; Delivery Settings
            </h2>
            <p className="mt-1 text-xs text-secondary-fg">
              {account
                ? "Saved to your account. Keys and passwords are encrypted and never shown again."
                : "Zero paid API keys required — optional local or BYOK upgrades stay strictly in your browser."}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Active Zero-Key Banner */}
          <div className="rounded-xl border border-success/25 bg-success-soft p-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className="mt-0.5 size-4 shrink-0 text-success-ink"
                aria-hidden="true"
              />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-success-ink">
                  Zero-Key Local Mode Active by Default
                </p>
                <p className="leading-relaxed text-secondary-fg">
                  PDF parsing (<code className="font-mono">unpdf</code>), 5-dimension TF-IDF matching, anti-fluff grounded email drafting, live DNS MX/SPF/DMARC verification, and Ethereal Email test previews all work locally at{" "}
                  <strong className="font-semibold text-foreground">$0 cost</strong>.
                </p>
              </div>
            </div>
          </div>

          {/* LLM Provider Selector */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold tracking-[-0.01em] text-foreground">
              Drafting &amp; CV Enhancement Engine
            </legend>
            <Tray>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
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
                      aria-pressed={selected}
                      onClick={() => {
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, provider: opt.id },
                        }));
                        if (opt.id === "ollama") setOpenSection("ollama");
                        if (opt.id === "byok") setOpenSection("byok");
                      }}
                      className={cn(
                        "pressable min-h-[56px] cursor-pointer rounded-xl border px-3 py-2.5 text-left",
                        selected
                          ? "border-foreground/25 bg-card shadow-[var(--shadow-card)] ring-1 ring-brand/30"
                          : "border-transparent bg-transparent hover:bg-card/60"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-foreground">
                          {opt.label}
                        </span>
                        {selected && (
                          <span
                            className="size-2 rounded-full bg-brand"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Tray>
          </fieldset>

          {/* Collapsible: Local Ollama */}
          <TrayCard className="overflow-hidden">
            <button
              type="button"
              aria-expanded={openSection === "ollama"}
              aria-controls={ids.ollamaPanel}
              onClick={() =>
                setOpenSection((cur) => (cur === "ollama" ? null : "ollama"))
              }
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between bg-subtle px-3.5 py-2.5 text-left text-[13px] font-medium text-foreground hover:bg-muted/60"
            >
              <span className="flex items-center gap-2">
                <Cpu className="size-4 text-muted-foreground" aria-hidden="true" />
                Optional: Local Ollama Configuration
              </span>
              {openSection === "ollama" ? (
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
            </button>
            {openSection === "ollama" && (
              <div
                id={ids.ollamaPanel}
                className="space-y-3 border-t border-border bg-card p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={ids.ollamaUrl}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      Ollama Base URL
                    </label>
                    <input
                      id={ids.ollamaUrl}
                      type="url"
                      autoComplete="url"
                      value={draft.llm.ollamaBaseUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, ollamaBaseUrl: e.target.value },
                        }))
                      }
                      placeholder="http://localhost:11434"
                      className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={ids.ollamaModel}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      Model Name
                    </label>
                    <input
                      id={ids.ollamaModel}
                      type="text"
                      autoComplete="off"
                      value={draft.llm.ollamaModel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, ollamaModel: e.target.value },
                        }))
                      }
                      placeholder="llama3.2"
                      className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  If Ollama is unreachable, Reach automatically falls back to the deterministic zero-key local engine.
                </p>
              </div>
            )}
          </TrayCard>

          {/* Collapsible: Optional Free-Tier BYOK */}
          <TrayCard className="overflow-hidden">
            <button
              type="button"
              aria-expanded={openSection === "byok"}
              aria-controls={ids.byokPanel}
              onClick={() =>
                setOpenSection((cur) => (cur === "byok" ? null : "byok"))
              }
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between bg-subtle px-3.5 py-2.5 text-left text-[13px] font-medium text-foreground hover:bg-muted/60"
            >
              <span className="flex items-center gap-2">
                <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                Optional: Free-Tier BYOK (Groq / Gemini)
              </span>
              {openSection === "byok" ? (
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
            </button>
            {openSection === "byok" && (
              <div
                id={ids.byokPanel}
                className="space-y-3 border-t border-border bg-card p-4"
              >
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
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
                  >
                    Preset: Groq Free Tier
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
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
                  >
                    Preset: Gemini OpenAI-Compat
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={ids.byokUrl}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      API Base URL
                    </label>
                    <input
                      id={ids.byokUrl}
                      type="url"
                      autoComplete="url"
                      value={draft.llm.byokBaseUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, byokBaseUrl: e.target.value },
                        }))
                      }
                      placeholder="https://api.groq.com/openai/v1"
                      className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={ids.byokModel}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      Model ID
                    </label>
                    <input
                      id={ids.byokModel}
                      type="text"
                      autoComplete="off"
                      value={draft.llm.byokModel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          llm: { ...prev.llm, byokModel: e.target.value },
                        }))
                      }
                      placeholder="llama-3.3-70b-versatile"
                      className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor={ids.byokKey}
                    className="mb-1.5 block text-xs font-medium text-secondary-fg"
                  >
                    {account
                      ? "API Key (encrypted in your account)"
                      : "API Key (stored only in your browser localStorage)"}
                  </label>
                  <input
                    id={ids.byokKey}
                    type="password"
                    autoComplete="off"
                    value={draft.llm.byokApiKey}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        llm: { ...prev.llm, byokApiKey: e.target.value },
                      }))
                    }
                    placeholder={
                      account?.hasByokApiKey && !clearByokApiKey
                        ? "Saved — type a new key to replace it"
                        : "gsk_... or AIza..."
                    }
                    className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                  />
                  {account?.hasByokApiKey && (
                    <label className="mt-2 flex items-center gap-2 text-xs text-secondary-fg">
                      <input
                        type="checkbox"
                        checked={clearByokApiKey}
                        onChange={(e) => setClearByokApiKey(e.target.checked)}
                      />
                      Remove the saved key
                    </label>
                  )}
                </div>
              </div>
            )}
          </TrayCard>

          {/* Collapsible: Optional Personal SMTP */}
          <TrayCard className="overflow-hidden">
            <button
              type="button"
              aria-expanded={openSection === "smtp"}
              aria-controls={ids.smtpPanel}
              onClick={() =>
                setOpenSection((cur) => (cur === "smtp" ? null : "smtp"))
              }
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between bg-subtle px-3.5 py-2.5 text-left text-[13px] font-medium text-foreground hover:bg-muted/60"
            >
              <span className="flex flex-wrap items-center gap-2">
                <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>Optional: Personal SMTP (Gmail App Password)</span>
                {draft.smtp.enabled && (
                  <Badge variant="brand" dot>
                    Enabled
                  </Badge>
                )}
              </span>
              {openSection === "smtp" ? (
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
            </button>
            {openSection === "smtp" && (
              <div
                id={ids.smtpPanel}
                className="space-y-3 border-t border-border bg-card p-4"
              >
                <label
                  htmlFor={ids.smtpEnabled}
                  className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground"
                >
                  <input
                    id={ids.smtpEnabled}
                    type="checkbox"
                    checked={draft.smtp.enabled}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        smtp: { ...prev.smtp, enabled: e.target.checked },
                      }))
                    }
                    className="size-4 rounded accent-[var(--brand)]"
                  />
                  Use custom SMTP instead of zero-config Ethereal Preview inbox
                </label>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor={ids.smtpHost}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      SMTP Host
                    </label>
                    <input
                      id={ids.smtpHost}
                      type="text"
                      autoComplete="off"
                      value={draft.smtp.host}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          smtp: { ...prev.smtp, host: e.target.value },
                        }))
                      }
                      placeholder="smtp.gmail.com"
                      className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={ids.smtpPort}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      Port
                    </label>
                    <input
                      id={ids.smtpPort}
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
                      className="reach-input tabular-data h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={ids.smtpUser}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      Username / Email
                    </label>
                    <input
                      id={ids.smtpUser}
                      type="email"
                      autoComplete="email"
                      value={draft.smtp.user}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          smtp: { ...prev.smtp, user: e.target.value },
                        }))
                      }
                      placeholder="you@gmail.com"
                      className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={ids.smtpPass}
                      className="mb-1.5 block text-xs font-medium text-secondary-fg"
                    >
                      App Password
                    </label>
                    <input
                      id={ids.smtpPass}
                      type="password"
                      autoComplete="current-password"
                      value={draft.smtp.pass}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          smtp: { ...prev.smtp, pass: e.target.value },
                        }))
                      }
                      placeholder={
                      account?.hasSmtpPass && !clearSmtpPass
                        ? "Saved — type to replace it"
                        : "16-char Gmail App Password"
                    }
                      className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:h-9 sm:text-sm"
                    />
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  Test emails through your SMTP account only go to that account&apos;s own address, and founder domains are always blocked.
                </p>
                {account?.hasSmtpPass && (
                  <label className="flex items-center gap-2 text-xs text-secondary-fg">
                    <input
                      type="checkbox"
                      checked={clearSmtpPass}
                      onChange={(e) => setClearSmtpPass(e.target.checked)}
                    />
                    Remove the saved app password
                  </label>
                )}
              </div>
            )}
          </TrayCard>

          {/* Privacy Guarantee */}
          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-subtle p-3.5 text-xs text-secondary-fg">
            <Lock
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {account ? (
              <span className="leading-relaxed">
                Your API key and SMTP password are encrypted (AES-256-GCM) before they are saved,
                are only decrypted on the server for your own requests, and are never sent back to
                the browser. Deleting your account removes them.
              </span>
            ) : (
              <span className="leading-relaxed">
                All optional keys and SMTP credentials stay exclusively in your browser{" "}
                <code className="font-mono text-foreground">localStorage</code> and are sent only per-request over local API routes. Nothing is persisted server-side.
              </span>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-subtle px-5 py-3.5">
          <div>
            {!confirmReset ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmReset(true)}
                className="text-danger-ink hover:bg-danger-soft hover:text-danger-ink"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset demo state
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    onResetWorkspace();
                    setConfirmReset(false);
                    onClose();
                  }}
                >
                  Confirm reset
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-success-ink">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Saved locally
              </span>
            )}
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button variant="primary" size="sm" onClick={handleSave}>
              Save settings
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
