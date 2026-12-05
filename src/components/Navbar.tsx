"use client";

import {
  FileText,
  FlaskConical,
  Moon,
  Send,
  Settings2,
  Sun,
  Users,
} from "lucide-react";
import type { OptionalSettings, ThemeMode } from "@/lib/storage";
import { cn } from "@/lib/utils";

export type ActiveTab = "background" | "people" | "outreach" | "email-lab";

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  rankedCount: number;
  outreachCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  settings: OptionalSettings;
  onOpenSettings: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: typeof FileText;
}> = [
  { id: "background", label: "Background", shortLabel: "Background", icon: FileText },
  { id: "people", label: "People", shortLabel: "People", icon: Users },
  { id: "outreach", label: "Outreach", shortLabel: "Outreach", icon: Send },
  { id: "email-lab", label: "Email Lab", shortLabel: "Email Lab", icon: FlaskConical },
];

export function Navbar({
  activeTab,
  onTabChange,
  rankedCount,
  outreachCount,
  theme,
  onToggleTheme,
  settings,
  onOpenSettings,
}: NavbarProps) {
  const modeLabel =
    settings.llm.provider === "ollama"
      ? "Local Ollama"
      : settings.llm.provider === "byok" && settings.llm.byokApiKey
        ? "BYOK Mode"
        : "Zero-Key Mode";

  return (
    <>
      <header className="surface-translucent sticky top-0 z-40 h-14 border-b border-[var(--border-hairline)]">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Brand Mark */}
          <button
            type="button"
            onClick={() => onTabChange("background")}
            className="pressable group flex items-center gap-2.5 text-left focus-visible:rounded-md"
          >
            <span
              className="mapped-transition flex h-7 w-7 items-center justify-center rounded-[7px] bg-[var(--accent)] text-white shadow-xs group-hover:bg-[var(--accent-hover)]"
              aria-hidden="true"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <circle cx="4" cy="11.5" r="2" fill="currentColor" />
                <circle cx="12" cy="4.5" r="2" fill="currentColor" />
                <path
                  d="M5.5 10.2L10.5 5.8"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                <path
                  d="M4 4.5H7.2"
                  stroke="currentColor"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <path
                  d="M8.8 11.5H12"
                  stroke="currentColor"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                Reach
              </span>
              <span className="hidden text-[11.5px] font-medium text-[var(--ink-muted)] sm:inline">
                Indian Startup Outreach
              </span>
            </div>
          </button>

          {/* Desktop Navigation Tabs */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badge =
                item.id === "people"
                  ? rankedCount
                  : item.id === "outreach"
                    ? outreachCount
                    : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={cn(
                    "pressable relative inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13.5px] font-medium tracking-[-0.01em]",
                    isActive
                      ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      : "hover-muted text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                  <span>{item.label}</span>
                  {badge !== null && badge > 0 && (
                    <span
                      className={cn(
                        "tabular-data ml-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold leading-none",
                        isActive
                          ? "bg-[var(--accent)]/12 text-[var(--accent-ink)]"
                          : "bg-[var(--surface-muted)] text-[var(--ink-secondary)]"
                      )}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="pressable hover-border inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              title="Configure optional Ollama, BYOK, or SMTP settings"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--sem-success)]" />
              <span className="hidden sm:inline">{modeLabel}</span>
              <Settings2 className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              className="pressable hover-border inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="surface-translucent fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-hairline)] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid grid-cols-4 px-2 py-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badge =
              item.id === "people"
                ? rankedCount
                : item.id === "outreach"
                  ? outreachCount
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={cn(
                  "pressable relative flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium",
                  isActive
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "text-[var(--ink-secondary)]"
                )}
              >
                <div className="relative flex h-4 w-4 items-center justify-center">
                  <Icon className="h-4 w-4" strokeWidth={1.9} />
                  {badge !== null && badge > 0 && (
                    <span className="tabular-data absolute -right-4 -top-1.5 min-w-[16px] rounded-full bg-[var(--accent)] px-1 py-0.5 text-center text-[9px] font-semibold leading-none text-white ring-2 ring-[var(--surface-card)]">
                      {badge}
                    </span>
                  )}
                </div>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
