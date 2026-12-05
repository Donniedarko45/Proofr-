"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Globe,
  Loader2,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { VerificationBenchmarkReport } from "@/components/ReachWorkspace";
import type {
  EmailVerificationResult,
  Founder,
  Startup,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface CandidateItem {
  email: string;
  pattern: string;
  label: string;
  priority: number;
}

interface LiveVerifyResponse {
  verification: EmailVerificationResult;
  provider: string;
  candidates: CandidateItem[];
  elapsedMs: number;
}

interface EmailLabViewProps {
  startups: Startup[];
  founders: Founder[];
  benchmark: VerificationBenchmarkReport;
}

const WATERFALL_TIERS = [
  {
    tier: "Tier 0 · Local Free (Built into Reach)",
    method: "Pattern Gen + Read-Only DNS (MX / SPF / DMARC) + Public GitHub/Press",
    costPer1k: "$0.00",
    accuracy: "~65–75% pattern hit; 100% mail-infra check",
    caveat: "Proves domain receives mail; cannot confirm individual mailbox without SMTP/verifier",
    recommended: false,
  },
  {
    tier: "Tier 1 · Lean Hybrid Waterfall (Recommended)",
    method: "Free DNS/GitHub → MillionVerifier ($1.49–$3.90/1k) → BounceBan on ~35% catch-alls",
    costPer1k: "$5 – $8",
    accuracy: "<3% bounce rate incl. Google Workspace catch-alls",
    caveat: "Best unit economics for Indian startup outreach at 1k–100k founder scale",
    recommended: true,
  },
  {
    tier: "Tier 2 · Turnkey Commercial APIs",
    method: "Prospeo / Findymail / Apollo.io + BounceBan re-verification",
    costPer1k: "$20 – $28",
    accuracy: "~80–85% coverage at <3% bounce rate",
    caveat: "Zero infrastructure maintenance, 3–4x higher marginal cost per 1,000 founders",
    recommended: false,
  },
];

function formatVerificationStatus(status: string): string {
  switch (status) {
    case "verified_mx":
      return "MX Verified";
    case "risky":
      return "Risky / Catch-All";
    case "invalid":
      return "Invalid";
    default:
      return status;
  }
}

function formatPct(count: number, total: number): string {
  if (total <= 0) return "0%";
  const pct = (count / total) * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

export function EmailLabView({
  startups,
  founders,
  benchmark,
}: EmailLabViewProps) {
  const startupById = useMemo(
    () => new Map(startups.map((s) => [s.id, s])),
    [startups]
  );

  const [inputMode, setInputMode] = useState<"roster" | "custom">("roster");
  const [selectedFounderId, setSelectedFounderId] = useState<string>(
    founders[0]?.id ?? ""
  );
  const [customFounderName, setCustomFounderName] = useState("Pratyush Kumar");
  const [customDomain, setCustomDomain] = useState("sarvam.ai");
  const [customEmail, setCustomEmail] = useState("");

  const [isChecking, setIsChecking] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [liveResult, setLiveResult] = useState<LiveVerifyResponse | null>(null);

  const [showAllDomains, setShowAllDomains] = useState(false);
  const [domainSearch, setDomainSearch] = useState("");

  const selectedFounder = founders.find((f) => f.id === selectedFounderId);
  const selectedStartup = selectedFounder
    ? startupById.get(selectedFounder.startupId)
    : undefined;

  const runLiveVerification = async (overrideEmail?: string) => {
    setVerifyError(null);
    setIsChecking(true);

    const payload =
      inputMode === "roster" && selectedFounder && selectedStartup
        ? {
            email: overrideEmail || selectedFounder.inferredEmail,
            founderName: selectedFounder.name,
            domain: selectedStartup.domain,
          }
        : {
            email: overrideEmail || customEmail.trim() || undefined,
            founderName: customFounderName.trim() || undefined,
            domain: customDomain.trim() || undefined,
          };

    const started = performance.now();
    try {
      const response = await fetch("/api/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as {
        ok: boolean;
        verification?: EmailVerificationResult;
        provider?: string;
        candidates?: CandidateItem[];
        error?: string;
      };
      const elapsedMs = Math.round(performance.now() - started);

      if (!response.ok || !data.ok || !data.verification) {
        setVerifyError(data.error ?? "DNS verification failed.");
        return;
      }

      setLiveResult({
        verification: data.verification,
        provider: data.provider ?? "Unknown",
        candidates: data.candidates ?? [],
        elapsedMs,
      });
    } catch {
      setVerifyError("Network error while running live DNS check.");
    } finally {
      setIsChecking(false);
    }
  };

  const filteredBenchmarkDomains = useMemo(() => {
    const q = domainSearch.trim().toLowerCase();
    if (!q) return benchmark.domains;
    return benchmark.domains.filter(
      (d) =>
        d.startupName.toLowerCase().includes(q) ||
        d.domain.toLowerCase().includes(q) ||
        d.provider.toLowerCase().includes(q) ||
        d.sector.toLowerCase().includes(q)
    );
  }, [benchmark.domains, domainSearch]);

  const displayedDomains = showAllDomains
    ? filteredBenchmarkDomains
    : filteredBenchmarkDomains.slice(0, 8);

  const totalChecked = Math.max(1, benchmark.summary.totalDomainsChecked);
  const googleCount = benchmark.summary.providerCounts["Google Workspace"] ?? 0;
  const googlePct = Math.round((googleCount / totalChecked) * 100);

  const providerSegments = useMemo(() => {
    const entries = Object.entries(benchmark.summary.providerCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);

    const colorForProvider = (name: string, idx: number): string => {
      if (name.toLowerCase().includes("google")) return "bg-[var(--accent)]";
      if (name.toLowerCase().includes("microsoft")) return "bg-[var(--sem-info)]";
      if (idx === 0) return "bg-[var(--accent)]";
      if (idx === 1) return "bg-[var(--sem-info)]";
      return "bg-[var(--sem-warning)]";
    };

    const labelForProvider = (name: string): string => {
      if (name.toLowerCase().includes("custom")) return "Custom";
      return name;
    };

    return entries.map(([provider, count], idx) => ({
      provider,
      label: labelForProvider(provider),
      count,
      pctText: formatPct(count, totalChecked),
      widthPct: (count / totalChecked) * 100,
      colorClass: colorForProvider(provider, idx),
    }));
  }, [benchmark.summary.providerCounts, totalChecked]);

  return (
    <div className="animate-fade-up space-y-6 pb-20 md:pb-12">
      {/* Header */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            Email Verification Lab
          </h1>
          <span className="rounded-full bg-[var(--sem-success-soft)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--sem-success)]">
            $0 Read-Only Live DNS
          </span>
        </div>
        <p className="mt-1 max-w-3xl text-[13px] text-[var(--ink-secondary)]">
          Test live read-only MX, SPF, and DMARC DNS checks on any curated Indian startup founder or custom domain — zero SMTP probing, zero paid API keys, plus real benchmark metrics and production waterfall economics.
        </p>
      </div>

      {/* 1. Interactive Live DNS Email Verifier */}
      <section className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-5 py-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-[var(--accent-ink)]" />
            <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Live DNS &amp; Pattern Verifier
            </h2>
          </div>

          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
            <button
              type="button"
              onClick={() => setInputMode("roster")}
              className={cn(
                "pressable rounded px-2.5 py-1 text-[12px] font-medium",
                inputMode === "roster"
                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              )}
            >
              Pick from {founders.length} Founders
            </button>
            <button
              type="button"
              onClick={() => setInputMode("custom")}
              className={cn(
                "pressable rounded px-2.5 py-1 text-[12px] font-medium",
                inputMode === "custom"
                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              )}
            >
              Custom Name &amp; Domain
            </button>
          </div>
        </div>

        <div className="space-y-4 p-5">
          {inputMode === "roster" ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Select Curated Founder ({founders.length} across {startups.length} startups)
                </label>
                <div className="relative">
                  <select
                    value={selectedFounderId}
                    onChange={(e) => setSelectedFounderId(e.target.value)}
                    className="reach-select h-10 w-full appearance-none rounded-lg bg-[var(--surface-card)] pl-3 pr-9 text-[13px] font-medium text-[var(--ink-primary)]"
                  >
                    {founders.map((f) => {
                      const st = startupById.get(f.startupId);
                      return (
                        <option key={f.id} value={f.id}>
                          {f.name} — {st?.name ?? f.startupId} ({st?.domain ?? ""}) ·{" "}
                          {f.inferredEmail}
                        </option>
                      );
                    })}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                </div>
              </div>
              <button
                type="button"
                onClick={() => void runLiveVerification()}
                disabled={isChecking}
                className="pressable inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {isChecking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Querying DNS...
                  </>
                ) : (
                  <>
                    <Globe className="h-4 w-4" />
                    Verify Domain DNS Live
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Founder Name
                </label>
                <input
                  type="text"
                  value={customFounderName}
                  onChange={(e) => setCustomFounderName(e.target.value)}
                  placeholder="Nikhil Kamath"
                  className="reach-input h-10 w-full rounded-lg bg-[var(--surface-card)] px-3 text-[13px] text-[var(--ink-primary)]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Company Domain
                </label>
                <input
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="zerodha.com"
                  className="reach-input h-10 w-full rounded-lg bg-[var(--surface-card)] px-3 font-mono text-[12.5px] text-[var(--ink-primary)]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Or Direct Email (Optional)
                </label>
                <input
                  type="email"
                  value={customEmail}
                  onChange={(e) => setCustomEmail(e.target.value)}
                  placeholder="founder@startup.in"
                  className="reach-input h-10 w-full rounded-lg bg-[var(--surface-subtle)] px-3 font-mono text-[12.5px] text-[var(--ink-primary)] focus:bg-[var(--surface-card)]"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="button"
                  onClick={() => void runLiveVerification()}
                  disabled={isChecking}
                  className="pressable inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Checking...
                    </>
                  ) : (
                    <>
                      <Globe className="h-4 w-4" />
                      Verify Live
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {verifyError && (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--sem-danger)]/30 bg-[var(--sem-danger-soft)] p-3 text-[12.5px] text-[var(--sem-danger)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{verifyError}</span>
            </div>
          )}

          {liveResult && (
            <div className="grid gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[13px] font-semibold text-[var(--ink-primary)]">
                    {liveResult.verification.email}
                  </code>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                      liveResult.verification.status === "verified_mx"
                        ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                        : liveResult.verification.status === "risky"
                          ? "bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]"
                          : "bg-[var(--sem-danger-soft)] text-[var(--sem-danger)]"
                    )}
                  >
                    {liveResult.verification.status === "verified_mx" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {formatVerificationStatus(liveResult.verification.status)} ({liveResult.verification.confidence})
                  </span>
                  <span className="tabular-data font-mono text-[11.5px] text-[var(--ink-muted)]">
                    {liveResult.elapsedMs}ms
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 text-[12px]">
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--sem-info-soft)] px-2.5 py-1 font-semibold text-[var(--sem-info)]">
                    <Server className="h-3.5 w-3.5" />
                    {liveResult.provider}
                  </span>
                  <span
                    className={cn(
                      "rounded-md px-2.5 py-1 font-semibold",
                      liveResult.verification.hasSpf
                        ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                        : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                    )}
                  >
                    SPF: {liveResult.verification.hasSpf ? "Configured" : "Missing"}
                  </span>
                  <span
                    className={cn(
                      "rounded-md px-2.5 py-1 font-semibold",
                      liveResult.verification.hasDmarc
                        ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                        : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                    )}
                  >
                    DMARC: {liveResult.verification.hasDmarc ? "Configured" : "Missing"}
                  </span>
                  {liveResult.verification.isCatchAllLikely && (
                    <span className="rounded-md bg-[var(--sem-warning-soft)] px-2.5 py-1 font-semibold text-[var(--sem-warning)]">
                      Catch-All Heuristic Triggered
                    </span>
                  )}
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                    Resolved MX Hostnames ({liveResult.verification.mxRecords.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {liveResult.verification.mxRecords.length > 0 ? (
                      liveResult.verification.mxRecords.map((mx) => (
                        <code
                          key={mx}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-primary)]"
                        >
                          {mx}
                        </code>
                      ))
                    ) : (
                      <span className="text-[12px] text-[var(--sem-danger)]">
                        No MX records found
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-[12px] leading-relaxed text-[var(--ink-secondary)]">
                  {liveResult.verification.notes}
                </p>
              </div>

              {/* Ranked Candidate Patterns */}
              <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  Generated Candidate Patterns
                </div>
                {liveResult.candidates.length > 0 ? (
                  <div className="space-y-1.5">
                    {liveResult.candidates.map((cand) => {
                      const active =
                        cand.email.toLowerCase() ===
                        liveResult.verification.email.toLowerCase();
                      return (
                        <button
                          key={cand.email}
                          type="button"
                          onClick={() => void runLiveVerification(cand.email)}
                          className={cn(
                            "pressable flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left",
                            active
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "hover-border border-[var(--border-hairline)] bg-[var(--surface-card)]"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono text-[12px] font-semibold text-[var(--ink-primary)]">
                              {cand.email}
                            </div>
                            <div className="truncate text-[10.5px] text-[var(--ink-muted)]">
                              {cand.label}
                            </div>
                          </div>
                          <span className="tabular-data shrink-0 rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                            #{cand.priority}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[12px] text-[var(--ink-muted)]">
                    Enter a founder name + domain to generate ranked work-email permutations.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. Real Measured Benchmark Card (from docs/verification-sample.json) */}
      <section className="space-y-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
              Measured Live DNS Benchmark — All {benchmark.summary.totalDomainsChecked} Indian Startups
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
              Captured directly via <code className="font-mono text-[11.5px]">npm run verify:emails</code> ({benchmark.methodology.mode} ·{" "}
              {benchmark.methodology.emailsSent} emails sent · ${benchmark.methodology.paidApisUsed} spent).
            </p>
          </div>
          <span className="tabular-data rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--ink-secondary)]">
            Total sweep: {(benchmark.summary.totalElapsedMs / 1000).toFixed(2)}s
          </span>
        </div>

        {/* Benchmark Stat Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: "Valid MX",
              value: `${benchmark.summary.validMxCount}/${benchmark.summary.totalDomainsChecked}`,
              sub: `${benchmark.summary.validMxPercent}% reachable`,
              tone: "success",
            },
            {
              label: "Google Workspace",
              value: `${googlePct}%`,
              sub: `${googleCount} of ${benchmark.summary.totalDomainsChecked} domains`,
              tone: "accent",
            },
            {
              label: "SPF Configured",
              value: `${benchmark.summary.spfPercent}%`,
              sub: `${benchmark.summary.spfCount}/${benchmark.summary.totalDomainsChecked} domains`,
              tone: "neutral",
            },
            {
              label: "DMARC Configured",
              value: `${benchmark.summary.dmarcPercent}%`,
              sub: `${benchmark.summary.dmarcCount}/${benchmark.summary.totalDomainsChecked} domains`,
              tone: "neutral",
            },
            {
              label: "Median Latency",
              value: `${benchmark.summary.medianLatencyMs}ms`,
              sub: `p95: ${benchmark.summary.p95LatencyMs}ms`,
              tone: "neutral",
            },
            {
              label: "API Cost",
              value: "$0",
              sub: "Zero paid keys",
              tone: "success",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3"
            >
              <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                {stat.label}
              </div>
              <div
                className={cn(
                  "tabular-data mt-1 font-mono text-[19px] font-semibold leading-tight",
                  stat.tone === "success"
                    ? "text-[var(--sem-success)]"
                    : stat.tone === "accent"
                      ? "text-[var(--accent-ink)]"
                      : "text-[var(--ink-primary)]"
                )}
              >
                {stat.value}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {stat.sub}
              </div>
            </div>
          ))}
        </div>

        {/* Crisp 8px Segmented Mail Provider Proportional Bar + Legend */}
        {providerSegments.length > 0 && (
          <div className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <span className="font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                Mail Infrastructure Breakdown
              </span>
              <span className="tabular-data font-mono text-[11px] text-[var(--ink-muted)]">
                {benchmark.summary.totalDomainsChecked} verified startup domains
              </span>
            </div>

            <div
              role="img"
              aria-label={`Mail providers: ${providerSegments
                .map((s) => `${s.label} ${s.pctText}`)
                .join(", ")}`}
              className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--surface-muted)]"
            >
              {providerSegments.map((seg) => (
                <div
                  key={seg.provider}
                  title={`${seg.label}: ${seg.count} domains (${seg.pctText})`}
                  className={cn("h-full first:rounded-l-full last:rounded-r-full", seg.colorClass)}
                  style={{ width: `${seg.widthPct}%` }}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
              {providerSegments.map((seg) => (
                <div key={seg.provider} className="inline-flex items-center gap-1.5">
                  <span className={cn("h-2 w-2 rounded-full", seg.colorClass)} />
                  <span className="font-medium text-[var(--ink-primary)]">
                    {seg.label}
                  </span>
                  <span className="tabular-data font-mono text-[11.5px] text-[var(--ink-secondary)]">
                    {seg.pctText}
                  </span>
                  <span className="tabular-data text-[11px] text-[var(--ink-muted)]">
                    ({seg.count})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Searchable Domain Table */}
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                type="text"
                value={domainSearch}
                onChange={(e) => setDomainSearch(e.target.value)}
                placeholder="Filter 40 benchmarked domains..."
                className="reach-input h-8 w-full rounded-md bg-[var(--surface-subtle)] pl-8 pr-3 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:bg-[var(--surface-card)]"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAllDomains((prev) => !prev)}
              className="pressable inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-ink)] hover:underline"
            >
              {showAllDomains ? (
                <>
                  Show compact view <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Show all {filteredBenchmarkDomains.length} domains{" "}
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--border-hairline)]">
            <table className="w-full min-w-[680px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-muted)]/75 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                  <th className="py-2 pl-3 pr-2">Startup</th>
                  <th className="px-2 py-2">Domain</th>
                  <th className="px-2 py-2">Provider</th>
                  <th className="px-2 py-2">Auth</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="py-2 pl-2 pr-3 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {displayedDomains.map((d) => (
                  <tr key={d.startupId} className="hover-surface">
                    <td className="py-2 pl-3 pr-2 font-medium text-[var(--ink-primary)]">
                      {d.startupName}
                    </td>
                    <td className="px-2 py-2 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      {d.domain}
                    </td>
                    <td className="px-2 py-2 text-[var(--ink-secondary)]">
                      {d.provider}
                    </td>
                    <td className="px-2 py-2 font-mono text-[11px]">
                      <span
                        className={
                          d.hasSpf
                            ? "text-[var(--sem-success)]"
                            : "text-[var(--ink-muted)]"
                        }
                      >
                        SPF {d.hasSpf ? "✓" : "–"}
                      </span>{" "}
                      ·{" "}
                      <span
                        className={
                          d.hasDmarc
                            ? "text-[var(--sem-success)]"
                            : "text-[var(--ink-muted)]"
                        }
                      >
                        DMARC {d.hasDmarc ? "✓" : "–"}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <span
                        className={cn(
                          "whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                          d.status === "verified_mx"
                            ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                            : d.status === "risky"
                              ? "bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]"
                              : "bg-[var(--sem-danger-soft)] text-[var(--sem-danger)]"
                        )}
                      >
                        {formatVerificationStatus(d.status)}
                      </span>
                    </td>
                    <td className="tabular-data py-2 pl-2 pr-3 text-right font-mono text-[11.5px] text-[var(--ink-muted)]">
                      {d.latencyMs}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. Cost per 1,000 Founders Waterfall Comparison */}
      <section className="space-y-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)]">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Production Email-Finding &amp; Verification Waterfall (Cost per 1,000 Founders)
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
            How to scale from Reach&apos;s $0 local DNS hygiene check to &lt;3% bounce rates across catch-all Indian startup domains.
          </p>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[var(--border-hairline)]">
          <table className="w-full min-w-[740px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-muted)]/75 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                <th className="py-2.5 pl-4 pr-3">Architecture Tier</th>
                <th className="px-3 py-2.5">Stack / Pipeline</th>
                <th className="whitespace-nowrap px-3 py-2.5">Cost / 1,000</th>
                <th className="px-3 py-2.5">Expected Accuracy</th>
                <th className="py-2.5 pl-3 pr-4">Key Trade-Off</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {WATERFALL_TIERS.map((row) => (
                <tr
                  key={row.tier}
                  className={cn(
                    row.recommended
                      ? "bg-[var(--accent-soft)]/35"
                      : "hover-surface"
                  )}
                >
                  <td className="py-3 pl-4 pr-3 font-semibold text-[var(--ink-primary)]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{row.tier}</span>
                      {row.recommended && (
                        <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Best ROI
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[var(--ink-secondary)]">
                    {row.method}
                  </td>
                  <td className="tabular-data whitespace-nowrap px-3 py-3 font-mono font-semibold text-[var(--ink-primary)]">
                    {row.costPer1k}
                  </td>
                  <td className="px-3 py-3 text-[var(--ink-secondary)]">
                    {row.accuracy}
                  </td>
                  <td className="py-3 pl-3 pr-4 text-[12px] text-[var(--ink-secondary)]">
                    {row.caveat}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3.5 text-[12px]">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
              <ShieldCheck className="h-4 w-4 text-[var(--accent-ink)]" />
              The Catch-All Wall (30–50% of Indian Startups)
            </div>
            <p className="mt-1 leading-relaxed text-[var(--ink-secondary)]">
              90% of our curated Indian startups run on Google Workspace. Many enable Accept-All routing or security gateways (like Proofpoint on Porter) that return{" "}
              <code className="font-mono text-[11px]">250 OK</code> to every SMTP{" "}
              <code className="font-mono text-[11px]">RCPT TO</code> probe — routing only those ~35–40% catch-alls to BounceBan cuts cost by 70% vs. turnkey APIs.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3.5 text-[12px]">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
              <AlertTriangle className="h-4 w-4 text-[var(--sem-warning)]" />
              Why Reach Never Probes Port 25 Directly
            </div>
            <p className="mt-1 leading-relaxed text-[var(--ink-secondary)]">
              Direct SMTP probing from local/cloud IPs hits Port 25 blocks and Google Workspace{" "}
              <code className="font-mono text-[11px]">4.7.28</code> rate-limiting, causing false negatives and IP blacklisting. Read-only DNS + Safe Test-Send keeps the app 100% safe and fast out of the box.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
