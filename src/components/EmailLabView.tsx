"use client";

import { useId, useMemo, useState } from "react";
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
import type {
  VerificationBenchmarkDomain,
  VerificationBenchmarkReport,
} from "@/components/ReachWorkspace";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tray, TrayCard, TrayHeader } from "@/components/ui/tray";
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
    method:
      "Pattern Gen + Read-Only DNS (MX / SPF / DMARC) + Public GitHub/Press",
    costPer1k: "$0.00",
    accuracy: "~65–75% pattern hit; 100% mail-infra check",
    caveat:
      "Proves domain receives mail; cannot confirm individual mailbox without SMTP/verifier",
    recommended: false,
  },
  {
    tier: "Tier 1 · Lean Hybrid Waterfall (Recommended)",
    method:
      "Free DNS/GitHub → MillionVerifier ($1.49–$3.90/1k) → BounceBan on ~35% catch-alls",
    costPer1k: "$5 – $8",
    accuracy: "<3% bounce rate incl. Google Workspace catch-alls",
    caveat:
      "Best unit economics for Indian startup outreach at 1k–100k founder scale",
    recommended: true,
  },
  {
    tier: "Tier 2 · Turnkey Commercial APIs",
    method: "Prospeo / Findymail / Apollo.io + BounceBan re-verification",
    costPer1k: "$20 – $28",
    accuracy: "~80–85% coverage at <3% bounce rate",
    caveat:
      "Zero infrastructure maintenance, 3–4× higher marginal cost per 1,000 founders",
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

function statusBadgeVariant(status: string): BadgeProps["variant"] {
  if (status === "verified_mx") return "success";
  if (status === "risky") return "warning";
  return "danger";
}

function formatPct(count: number, total: number): string {
  if (total <= 0) return "0%";
  const pct = (count / total) * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function dotToneForDomain(d: VerificationBenchmarkDomain): string {
  if (!d.hasMx || d.status === "invalid") return "bg-danger";
  const prov = d.provider.toLowerCase();
  if (prov.includes("google")) return "bg-brand";
  if (prov.includes("microsoft")) return "bg-info";
  return "bg-warning";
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
  const [activeMatrixDomainId, setActiveMatrixDomainId] = useState<string>(
    benchmark.domains[0]?.startupId ?? ""
  );

  const baseId = useId();
  const ids = {
    rosterSelect: `${baseId}-roster`,
    customName: `${baseId}-name`,
    customDomain: `${baseId}-domain`,
    customEmail: `${baseId}-email`,
    domainSearch: `${baseId}-search`,
  };

  const selectedFounder = founders.find((f) => f.id === selectedFounderId);
  const selectedStartup = selectedFounder
    ? startupById.get(selectedFounder.startupId)
    : undefined;

  const activeMatrixDomain =
    benchmark.domains.find((d) => d.startupId === activeMatrixDomainId) ??
    benchmark.domains[0] ??
    null;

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

  const providerLegend = useMemo(() => {
    const entries = Object.entries(benchmark.summary.providerCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);

    return entries.map(([provider, count]) => {
      const lower = provider.toLowerCase();
      const dotClass = lower.includes("google")
        ? "bg-brand"
        : lower.includes("microsoft")
          ? "bg-info"
          : "bg-warning";
      const label = lower.includes("custom") ? "Custom" : provider;
      return {
        provider,
        label,
        count,
        pctText: formatPct(count, totalChecked),
        dotClass,
      };
    });
  }, [benchmark.summary.providerCounts, totalChecked]);

  return (
    <div className="animate-fade-up space-y-6">
      {/* Editorial Header */}
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-editorial text-[28px] font-medium leading-tight tracking-[-0.02em] text-balance text-foreground">
            Email Verification Lab
          </h1>
          <Badge variant="success" dot>
            $0 Read-Only Live DNS
          </Badge>
        </div>
        <p className="mt-1 max-w-[65ch] text-pretty text-[13px] text-secondary-fg">
          Test live read-only MX, SPF, and DMARC DNS checks on any curated Indian startup founder or custom domain — zero SMTP probing, zero paid API keys, plus real benchmark telemetry and waterfall unit economics.
        </p>
      </div>

      {/* 1. Interactive Live DNS Email Verifier */}
      <Tray>
        <TrayHeader>
          <div className="flex items-center gap-2">
            <FlaskConical className="size-4 text-brand-ink" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              Live DNS &amp; Pattern Verifier
            </h2>
          </div>

          <SegmentedControl
            value={inputMode}
            onChange={setInputMode}
            ariaLabel="Choose DNS verification input mode"
            options={[
              { value: "roster", label: `Pick from ${founders.length} Founders` },
              { value: "custom", label: "Custom Name & Domain" },
            ]}
          />
        </TrayHeader>

        <TrayCard className="space-y-4 p-5">
          {inputMode === "roster" ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor={ids.rosterSelect}
                  className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Select Curated Founder ({founders.length} across {startups.length} startups)
                </label>
                <div className="relative">
                  <select
                    id={ids.rosterSelect}
                    value={selectedFounderId}
                    onChange={(e) => setSelectedFounderId(e.target.value)}
                    className="reach-select h-10 w-full appearance-none rounded-lg pl-3 pr-9 text-base font-medium sm:text-sm"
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
                  <ChevronDown
                    className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <Button
                variant="primary"
                size="lg"
                onClick={() => void runLiveVerification()}
                disabled={isChecking}
              >
                {isChecking ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Querying DNS…
                  </>
                ) : (
                  <>
                    <Globe className="size-4" aria-hidden="true" />
                    Verify Domain DNS Live
                  </>
                )}
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-3">
                <label
                  htmlFor={ids.customName}
                  className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Founder Name
                </label>
                <input
                  id={ids.customName}
                  type="text"
                  value={customFounderName}
                  onChange={(e) => setCustomFounderName(e.target.value)}
                  placeholder="Nikhil Kamath"
                  className="reach-input h-10 w-full rounded-lg px-3 text-base sm:text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label
                  htmlFor={ids.customDomain}
                  className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Company Domain
                </label>
                <input
                  id={ids.customDomain}
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="zerodha.com"
                  className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label
                  htmlFor={ids.customEmail}
                  className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Direct Email (Optional)
                </label>
                <input
                  id={ids.customEmail}
                  type="email"
                  value={customEmail}
                  onChange={(e) => setCustomEmail(e.target.value)}
                  placeholder="founder@startup.in"
                  className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => void runLiveVerification()}
                  disabled={isChecking}
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Checking…
                    </>
                  ) : (
                    <>
                      <Globe className="size-4" aria-hidden="true" />
                      Verify Live
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {verifyError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-xs text-danger-ink"
            >
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{verifyError}</span>
            </div>
          )}

          {liveResult && (
            <div className="grid gap-4 rounded-xl border border-border bg-subtle p-4 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-[13px] font-semibold text-foreground">
                    {liveResult.verification.email}
                  </code>
                  <Badge
                    variant={statusBadgeVariant(liveResult.verification.status)}
                    dot
                  >
                    {liveResult.verification.status === "verified_mx" ? (
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="size-3.5" aria-hidden="true" />
                    )}
                    {formatVerificationStatus(liveResult.verification.status)} (
                    {liveResult.verification.confidence})
                  </Badge>
                  <span className="tabular-data font-mono text-xs text-muted-foreground">
                    {liveResult.elapsedMs}ms
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Badge variant="info" shape="tag">
                    <Server className="size-3.5" aria-hidden="true" />
                    {liveResult.provider}
                  </Badge>
                  <Badge
                    variant={liveResult.verification.hasSpf ? "success" : "neutral"}
                    shape="tag"
                  >
                    SPF: {liveResult.verification.hasSpf ? "Configured" : "Missing"}
                  </Badge>
                  <Badge
                    variant={
                      liveResult.verification.hasDmarc ? "success" : "neutral"
                    }
                    shape="tag"
                  >
                    DMARC:{" "}
                    {liveResult.verification.hasDmarc ? "Configured" : "Missing"}
                  </Badge>
                  {liveResult.verification.isCatchAllLikely && (
                    <Badge variant="warning" shape="tag">
                      Catch-All Heuristic
                    </Badge>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 font-mono text-xs uppercase tracking-wider text-muted-foreground">
                    Resolved MX Hostnames ({liveResult.verification.mxRecords.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {liveResult.verification.mxRecords.length > 0 ? (
                      liveResult.verification.mxRecords.map((mx) => (
                        <code
                          key={mx}
                          className="rounded-lg border border-border bg-card px-2 py-0.5 font-mono text-xs text-foreground"
                        >
                          {mx}
                        </code>
                      ))
                    ) : (
                      <span className="text-xs text-danger-ink">
                        No MX records found
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-secondary-fg">
                  {liveResult.verification.notes}
                </p>
              </div>

              {/* Ranked Candidate Patterns */}
              <div className="space-y-2 border-t border-border pt-3 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                <div className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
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
                            "pressable flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left",
                            active
                              ? "border-brand/40 bg-brand-soft"
                              : "hover-border border-border bg-card"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono text-xs font-semibold text-foreground">
                              {cand.email}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {cand.label}
                            </div>
                          </div>
                          <span className="tabular-data shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-secondary-fg">
                            #{cand.priority}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Enter a founder name + domain to generate ranked work-email permutations.
                  </p>
                )}
              </div>
            </div>
          )}
        </TrayCard>
      </Tray>

      {/* 2. Measured Live DNS Benchmark — Telemetry Showcase */}
      <Tray className="space-y-2">
        <TrayHeader>
          <div>
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Measured Live DNS Benchmark — All {benchmark.summary.totalDomainsChecked} Indian Startups
            </h2>
            <p className="mt-0.5 text-xs text-secondary-fg">
              Captured directly via{" "}
              <code className="font-mono text-foreground">npm run verify:emails</code> (
              {benchmark.methodology.mode} · {benchmark.methodology.emailsSent} emails sent · $
              {benchmark.methodology.paidApisUsed} spent).
            </p>
          </div>
          <Badge variant="mono">
            Sweep {(benchmark.summary.totalElapsedMs / 1000).toFixed(2)}s
          </Badge>
        </TrayHeader>

        {/* 4 Benchmark KPI Cards */}
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
          <TrayCard className="p-4">
            <div className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
              Valid MX
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="tabular-data font-mono text-[24px] font-semibold leading-none text-success-ink">
                {benchmark.summary.validMxCount}/{benchmark.summary.totalDomainsChecked}
              </span>
              <span className="text-xs text-muted-foreground">
                {benchmark.summary.validMxPercent}% reachable
              </span>
            </div>
          </TrayCard>

          <TrayCard className="p-4">
            <div className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
              Google Workspace
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="tabular-data font-mono text-[24px] font-semibold leading-none text-brand-ink">
                {googlePct}%
              </span>
              <span className="text-xs text-muted-foreground">
                {googleCount} of {benchmark.summary.totalDomainsChecked} domains
              </span>
            </div>
          </TrayCard>

          <TrayCard className="p-4">
            <div className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
              Median DNS Latency
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="tabular-data font-mono text-[24px] font-semibold leading-none text-foreground">
                {benchmark.summary.medianLatencyMs}ms
              </span>
              <span className="tabular-data font-mono text-xs text-muted-foreground">
                p95 {benchmark.summary.p95LatencyMs}ms
              </span>
            </div>
          </TrayCard>

          <TrayCard className="p-4">
            <div className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
              API Cost
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="tabular-data font-mono text-[24px] font-semibold leading-none text-success-ink">
                $0
              </span>
              <span className="text-xs text-muted-foreground">
                Zero paid keys
              </span>
            </div>
          </TrayCard>
        </div>

        {/* Signature Micro-Visualisations: 40-Dot Live MX Matrix + Hatched SPF/DMARC Auth Bars */}
        <div className="grid gap-1.5 lg:grid-cols-12">
          {/* 40-Dot Live MX Matrix */}
          <TrayCard className="space-y-3.5 p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                40-Dot Live MX Matrix · Interactive Startup Map
              </span>
              <span className="tabular-data font-mono text-xs text-muted-foreground">
                1 dot = 1 curated domain
              </span>
            </div>

            <div
              role="group"
              aria-label="40-domain live MX matrix — select or hover any startup dot to inspect DNS telemetry"
              className="grid grid-cols-10 gap-2 py-1"
            >
              {benchmark.domains.map((d) => {
                const isSelected = activeMatrixDomain?.startupId === d.startupId;
                return (
                  <button
                    key={d.startupId}
                    type="button"
                    onMouseEnter={() => setActiveMatrixDomainId(d.startupId)}
                    onFocus={() => setActiveMatrixDomainId(d.startupId)}
                    onClick={() => setActiveMatrixDomainId(d.startupId)}
                    title={`${d.startupName} (${d.domain}) — ${d.provider} · ${formatVerificationStatus(d.status)} · ${d.latencyMs}ms`}
                    aria-label={`${d.startupName}, ${d.domain}, ${d.provider}, ${formatVerificationStatus(d.status)}, ${d.latencyMs} milliseconds`}
                    aria-pressed={isSelected}
                    className={cn(
                      "pressable flex h-7 w-full cursor-pointer items-center justify-center rounded-lg border transition-colors",
                      isSelected
                        ? "border-foreground/35 bg-subtle shadow-[var(--shadow-card)]"
                        : "border-transparent hover:bg-subtle"
                    )}
                  >
                    <span
                      className={cn(
                        "size-3 rounded-full",
                        dotToneForDomain(d),
                        isSelected && "ring-2 ring-ring ring-offset-2 ring-offset-card"
                      )}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>

            {/* Active Dot Live Readout Strip */}
            {activeMatrixDomain && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-subtle px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      dotToneForDomain(activeMatrixDomain)
                    )}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-foreground">
                    {activeMatrixDomain.startupName}
                  </span>
                  <code className="font-mono text-secondary-fg">
                    {activeMatrixDomain.domain}
                  </code>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-secondary-fg">
                    {activeMatrixDomain.provider}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <Badge
                    variant={statusBadgeVariant(activeMatrixDomain.status)}
                    shape="tag"
                  >
                    {formatVerificationStatus(activeMatrixDomain.status)}
                  </Badge>
                  <span className="tabular-data text-muted-foreground">
                    {activeMatrixDomain.latencyMs}ms
                  </span>
                </div>
              </div>
            )}

            {/* Provider Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              {providerLegend.map((seg) => (
                <div key={seg.provider} className="inline-flex items-center gap-1.5">
                  <span
                    className={cn("size-2.5 rounded-full", seg.dotClass)}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-foreground">{seg.label}</span>
                  <span className="tabular-data font-mono text-secondary-fg">
                    {seg.pctText}
                  </span>
                  <span className="tabular-data text-muted-foreground">
                    ({seg.count})
                  </span>
                </div>
              ))}
            </div>
          </TrayCard>

          {/* Hatched SPF / DMARC Auth Bars */}
          <TrayCard className="flex flex-col justify-between space-y-4 p-4 lg:col-span-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Email Auth Posture · SPF &amp; DMARC
                </span>
                <Badge variant="success">Verified Live</Badge>
              </div>

              <div className="space-y-4">
                {[
                  {
                    label: "SPF Configured",
                    pct: benchmark.summary.spfPercent,
                    count: benchmark.summary.spfCount,
                    barClass: "bg-success hatch",
                  },
                  {
                    label: "DMARC Configured",
                    pct: benchmark.summary.dmarcPercent,
                    count: benchmark.summary.dmarcCount,
                    barClass: "bg-brand hatch",
                  },
                  {
                    label: "Both SPF & DMARC",
                    pct: benchmark.summary.bothSpfAndDmarcPercent,
                    count: benchmark.summary.bothSpfAndDmarcCount,
                    barClass: "bg-info hatch",
                  },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-foreground">
                        {bar.label}
                      </span>
                      <span className="tabular-data font-mono">
                        <strong className="font-semibold text-foreground">
                          {bar.pct}%
                        </strong>{" "}
                        <span className="text-muted-foreground">
                          ({bar.count}/{benchmark.summary.totalDomainsChecked})
                        </span>
                      </span>
                    </div>
                    <div
                      role="img"
                      aria-label={`${bar.label}: ${bar.pct}% (${bar.count} of ${benchmark.summary.totalDomainsChecked} domains)`}
                      className="h-3 w-full overflow-hidden rounded-full bg-muted"
                    >
                      <div
                        className={cn("h-full rounded-full", bar.barClass)}
                        style={{ width: `${Math.min(100, bar.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-3 font-mono text-xs text-muted-foreground">
              {benchmark.summary.highConfidenceCount}/{benchmark.summary.totalDomainsChecked} domains pass high-confidence DNS hygiene ({benchmark.summary.highConfidencePercent}%)
            </div>
          </TrayCard>
        </div>

        {/* Searchable 40-Domain Table */}
        <TrayCard className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <label htmlFor={ids.domainSearch} className="sr-only">
                Filter benchmarked startup domains
              </label>
              <input
                id={ids.domainSearch}
                type="search"
                value={domainSearch}
                onChange={(e) => setDomainSearch(e.target.value)}
                placeholder="Filter 40 benchmarked domains…"
                className="reach-input h-9 w-full rounded-lg pl-8 pr-3 text-base sm:text-xs"
              />
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAllDomains((prev) => !prev)}
              className="text-brand-ink hover:text-brand-ink"
            >
              {showAllDomains ? (
                <>
                  Show compact view{" "}
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  Show all {filteredBenchmarkDomains.length} domains{" "}
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                </>
              )}
            </Button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <caption className="sr-only">
                Live DNS benchmark results for 40 Indian startup domains
              </caption>
              <thead>
                <tr className="border-b border-border bg-subtle font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-3.5 pr-2">
                    Startup
                  </th>
                  <th scope="col" className="px-2 py-2.5">
                    Domain
                  </th>
                  <th scope="col" className="px-2 py-2.5">
                    Provider
                  </th>
                  <th scope="col" className="px-2 py-2.5">
                    Auth
                  </th>
                  <th scope="col" className="px-2 py-2.5">
                    Status
                  </th>
                  <th scope="col" className="py-2.5 pl-2 pr-3.5 text-right">
                    Latency
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {displayedDomains.map((d) => (
                  <tr key={d.startupId} className="hover-surface">
                    <th
                      scope="row"
                      className="py-2.5 pl-3.5 pr-2 text-left font-medium text-foreground"
                    >
                      {d.startupName}
                    </th>
                    <td className="px-2 py-2.5 font-mono text-secondary-fg">
                      {d.domain}
                    </td>
                    <td className="px-2 py-2.5 text-secondary-fg">
                      {d.provider}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs">
                      <span
                        className={
                          d.hasSpf ? "text-success-ink" : "text-muted-foreground"
                        }
                      >
                        SPF {d.hasSpf ? "✓" : "–"}
                      </span>{" "}
                      ·{" "}
                      <span
                        className={
                          d.hasDmarc
                            ? "text-success-ink"
                            : "text-muted-foreground"
                        }
                      >
                        DMARC {d.hasDmarc ? "✓" : "–"}
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <Badge variant={statusBadgeVariant(d.status)} dot>
                        {formatVerificationStatus(d.status)}
                      </Badge>
                    </td>
                    <td className="tabular-data py-2.5 pl-2 pr-3.5 text-right font-mono text-muted-foreground">
                      {d.latencyMs}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TrayCard>
      </Tray>

      {/* 3. Production Email-Finding & Verification Waterfall */}
      <Tray>
        <TrayHeader>
          <div>
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Production Email-Finding &amp; Verification Waterfall (Cost per 1,000 Founders)
            </h2>
            <p className="mt-0.5 text-xs text-secondary-fg">
              How to scale from Reach’s $0 local DNS hygiene check to &lt;3% bounce rates across catch-all Indian startup domains.
            </p>
          </div>
        </TrayHeader>

        <TrayCard className="space-y-4 p-4">
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <caption className="sr-only">
                Cost per 1,000 founders email-finding and verification waterfall comparison
              </caption>
              <thead>
                <tr className="border-b border-border bg-subtle font-mono text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <th scope="col" className="py-3 pl-4 pr-3">
                    Architecture Tier
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Stack / Pipeline
                  </th>
                  <th scope="col" className="whitespace-nowrap px-3 py-3">
                    Cost / 1,000
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Expected Accuracy
                  </th>
                  <th scope="col" className="py-3 pl-3 pr-4">
                    Key Trade-Off
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {WATERFALL_TIERS.map((row) => (
                  <tr
                    key={row.tier}
                    className={cn(
                      row.recommended
                        ? "bg-brand-soft/45 shadow-[inset_3px_0_0_var(--brand)]"
                        : "hover-surface"
                    )}
                  >
                    <th
                      scope="row"
                      className="py-3 pl-4 pr-3 text-left font-semibold text-foreground"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{row.tier}</span>
                        {row.recommended && (
                          <Badge variant="brand" shape="tag">
                            Best ROI
                          </Badge>
                        )}
                      </div>
                    </th>
                    <td className="px-3 py-3 text-secondary-fg">{row.method}</td>
                    <td className="tabular-data whitespace-nowrap px-3 py-3 font-mono font-semibold text-foreground">
                      {row.costPer1k}
                    </td>
                    <td className="px-3 py-3 text-secondary-fg">
                      {row.accuracy}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-secondary-fg">
                      {row.caveat}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-subtle p-3.5 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <ShieldCheck
                  className="size-4 text-brand-ink"
                  aria-hidden="true"
                />
                The Catch-All Wall (30–50% of Indian Startups)
              </div>
              <p className="mt-1.5 leading-relaxed text-secondary-fg">
                90% of our curated Indian startups run on Google Workspace. Many enable Accept-All routing or security gateways (like Proofpoint on Porter) that return{" "}
                <code className="font-mono text-foreground">250 OK</code> to every SMTP{" "}
                <code className="font-mono text-foreground">RCPT TO</code> probe — routing only those ~35–40% catch-alls to BounceBan cuts cost by 70% vs. turnkey APIs.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-subtle p-3.5 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <AlertTriangle
                  className="size-4 text-warning-ink"
                  aria-hidden="true"
                />
                Why Reach Never Probes Port 25 Directly
              </div>
              <p className="mt-1.5 leading-relaxed text-secondary-fg">
                Direct SMTP probing from local/cloud IPs hits Port 25 blocks and Google Workspace{" "}
                <code className="font-mono text-foreground">4.7.28</code> rate-limiting, causing false negatives and IP blacklisting. Read-only DNS + Safe Test-Send keeps the app 100% safe and fast out of the box.
              </p>
            </div>
          </div>
        </TrayCard>
      </Tray>
    </div>
  );
}
