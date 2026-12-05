"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  ariaLabel: string;
  mode?: "group" | "tablist";
  fullWidth?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  mode = "group",
  fullWidth = false,
  className,
}: SegmentedControlProps<T>) {
  const isTablist = mode === "tablist";

  return (
    <div
      role={isTablist ? "tablist" : "group"}
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-xl border border-border/70 bg-muted p-1",
        fullWidth && "grid w-full",
        className
      )}
      style={
        fullWidth
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role={isTablist ? "tab" : undefined}
            aria-selected={isTablist ? active : undefined}
            aria-pressed={isTablist ? undefined : active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "pressable inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium sm:min-h-[30px] sm:text-[13px]",
              active
                ? "bg-card text-foreground shadow-[var(--shadow-card)]"
                : "text-secondary-fg hover:text-foreground"
            )}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {typeof opt.count === "number" && (
              <span
                className={cn(
                  "tabular-data rounded-full px-1.5 py-0.5 font-mono text-xs leading-none",
                  active
                    ? "bg-muted text-foreground"
                    : "bg-card/60 text-muted-foreground"
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
