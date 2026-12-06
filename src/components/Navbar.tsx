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
import type { ReactNode } from "react";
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
  /** Sign-in button or account menu (only when accounts are enabled). */
  accountSlot?: ReactNode;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: typeof FileText;
}> = [
  { id: "background", label: "Background", shortLabel: "Profile", icon: FileText },
  { id: "people", label: "People", shortLabel: "People", icon: Users },
  { id: "outreach", label: "Outreach", shortLabel: "Outreach", icon: Send },
  { id: "email-lab", label: "Email Lab", shortLabel: "Lab", icon: FlaskConical },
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
  accountSlot,
}: NavbarProps) {
  const modeLabel =
    settings.llm.provider === "ollama"
      ? "Local Ollama"
      : settings.llm.provider === "byok" &&
          (settings.llm.byokApiKey || settings.accountSecrets?.hasByokApiKey)
        ? "BYOK"
        : "Zero-Key";

  return (
    <>
      <header className="surface-translucent sticky top-0 z-40 h-14 border-b border-border">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand Mark */}
          <button
            type="button"
            onClick={() => onTabChange("background")}
            className="pressable group flex min-h-[44px] cursor-pointer items-center gap-2.5 text-left focus-visible:rounded-lg sm:min-h-0"
          >
            <span
              className="mapped-transition flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-[var(--shadow-card)] group-hover:bg-primary-hover"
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
                <circle cx="12" cy="4.5" r="2.2" fill="var(--brand)" />
                <path
                  d="M5.5 10.2L10.3 6"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                <path
                  d="M4 4.5H7.2"
                  stroke="currentColor"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <path
                  d="M8.8 11.5H12"
                  stroke="currentColor"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-[-0.02em] text-foreground">
                Reach
              </span>
              <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
                Signal Dossier
              </span>
            </div>
          </button>

          {/* Desktop Navigation Tabs — calm monochrome segmented pill rail */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-0.5 rounded-xl border border-border/70 bg-muted/85 p-1 md:flex"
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
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onTabChange(item.id)}
                  className={cn(
                    "pressable relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium tracking-[-0.01em]",
                    isActive
                      ? "bg-card text-foreground shadow-[var(--shadow-card)]"
                      : "text-secondary-fg hover:text-foreground"
                  )}
                >
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0",
                      isActive ? "text-brand-ink" : "text-muted-foreground"
                    )}
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                  {badge !== null && badge > 0 && (
                    <span
                      className={cn(
                        "tabular-data ml-0.5 rounded-full px-1.5 py-0.5 font-mono text-xs font-medium leading-none",
                        isActive
                          ? "bg-brand-soft text-brand-ink"
                          : "bg-card/70 text-muted-foreground"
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
            {accountSlot}
            <button
              type="button"
              onClick={onOpenSettings}
              className="pressable hover-border inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium text-secondary-fg shadow-[var(--shadow-card)] hover:text-foreground sm:h-8 sm:px-2.5"
              title="Configure optional Ollama, BYOK, or SMTP settings"
              aria-label={`Engine and delivery settings (${modeLabel})`}
            >
              <span
                className="size-1.5 shrink-0 rounded-full bg-success"
                aria-hidden="true"
              />
              <span className="hidden tracking-[-0.008em] sm:inline">
                {modeLabel}
              </span>
              <Settings2
                className="size-4 text-muted-foreground sm:size-3.5"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              className="pressable hover-border inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-secondary-fg shadow-[var(--shadow-card)] hover:text-foreground sm:size-8"
            >
              <Sun className="hidden size-4 dark:block" aria-hidden="true" />
              <Moon className="block size-4 dark:hidden" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar — opaque bg-background, >=48px touch targets, >=12px readable floor */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid grid-cols-4 gap-1 px-2 py-1.5">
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
                aria-current={isActive ? "page" : undefined}
                onClick={() => onTabChange(item.id)}
                className={cn(
                  "pressable relative flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-xs font-medium",
                  isActive
                    ? "bg-card text-foreground shadow-[var(--shadow-card)] ring-1 ring-border"
                    : "text-secondary-fg"
                )}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon
                    className={cn(
                      "size-4",
                      isActive ? "text-brand-ink" : "text-muted-foreground"
                    )}
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  {badge !== null && badge > 0 && (
                    <span
                      className="tabular-data ml-1 rounded-full bg-brand-soft px-1.5 font-mono text-xs font-semibold leading-tight text-brand-ink"
                      aria-label={`${badge} items`}
                    >
                      {badge}
                    </span>
                  )}
                </span>
                <span className="leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
