"use client";

import { MATCH_MAX_WEIGHTS } from "@/lib/matcher";
import type { MatchBreakdown } from "@/lib/types";
import { cn } from "@/lib/utils";

const DIMENSIONS: Array<{
  key: keyof MatchBreakdown;
  label: string;
  shortLabel: string;
  max: number;
}> = [
  { key: "education", label: "Education", shortLabel: "Edu", max: MATCH_MAX_WEIGHTS.education },
  { key: "company", label: "Company", shortLabel: "Co", max: MATCH_MAX_WEIGHTS.company },
  { key: "skills", label: "Skills", shortLabel: "Stack", max: MATCH_MAX_WEIGHTS.skills },
  { key: "interests", label: "Interests", shortLabel: "Int", max: MATCH_MAX_WEIGHTS.interests },
  { key: "roleFit", label: "Role Fit", shortLabel: "Role", max: MATCH_MAX_WEIGHTS.roleFit },
];

interface SignalMeterProps {
  score: number;
  breakdown: MatchBreakdown;
  size?: "sm" | "md";
  showScore?: boolean;
  showMax?: boolean;
  align?: "left" | "right";
  className?: string;
}

export function SignalMeter({
  score,
  breakdown,
  size = "sm",
  showScore = true,
  showMax = false,
  align = "left",
  className,
}: SignalMeterProps) {
  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const summaryParts = DIMENSIONS.map(
    (d) => `${d.label} ${Math.round(breakdown[d.key])}/${d.max}`
  );
  const fullSummary = `Match score ${clampedScore} of 100 — ${summaryParts.join(", ")}`;

  const scoreTone =
    clampedScore >= 70
      ? "text-brand-ink"
      : clampedScore >= 45
        ? "text-foreground"
        : "text-muted-foreground";

  return (
    <div
      role="img"
      aria-label={fullSummary}
      title={fullSummary}
      className={cn(
        "inline-flex items-center gap-2",
        align === "right" && "justify-end",
        className
      )}
    >
      {showScore && (
        <span
          className={cn(
            "tabular-data font-mono font-semibold leading-none tracking-tight",
            size === "md" ? "text-sm" : "text-[13px]",
            scoreTone
          )}
        >
          {clampedScore}
          {showMax && (
            <span className="font-normal text-muted-foreground">/100</span>
          )}
        </span>
      )}

      <span
        className={cn(
          "inline-flex items-center",
          size === "md" ? "gap-1" : "gap-[3px]"
        )}
        aria-hidden="true"
      >
        {DIMENSIONS.map((dim) => {
          const val = Math.max(0, breakdown[dim.key]);
          const ratio = Math.min(1, val / dim.max);
          const fillPct = val > 0 ? Math.max(28, Math.round(ratio * 100)) : 0;

          return (
            <span
              key={dim.key}
              title={`${dim.label}: ${Math.round(val)}/${dim.max}`}
              className={cn(
                "relative block overflow-hidden rounded-full bg-muted",
                size === "md" ? "h-2 w-4" : "h-1.5 w-3"
              )}
            >
              {fillPct > 0 && (
                <span
                  className="block h-full rounded-full bg-brand"
                  style={{ width: `${fillPct}%` }}
                />
              )}
            </span>
          );
        })}
      </span>
    </div>
  );
}
