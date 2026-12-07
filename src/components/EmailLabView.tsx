"use client";

import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Globe,
  Loader2,
  RotateCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import type {
  VerificationBenchmarkDomain,
  VerificationBenchmarkReport,
} from "@/components/ReachWorkspace";
import { Badge } from "@/components/ui/badge";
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

interface VerifyTarget {
  founderName: string;
  domain: string;
  email?: string;
}

type InputMode = "roster" | "custom";

const COMPACT_ROW_COUNT = 6;

const WATERFALL_TIERS = [
  {
    id: "tier-0",
    eyebrow: "Tier 0 · Local DNS",
    tag: "Built-in",
    cost: "$0",
    stack: "Read-only MX / SPF / DMARC + GitHub & press discovery",
    metrics: [
      { value: "100%", label: "domain check" },
      { value: "~65–75%", label: "pattern hit" },
    ],
    caveat: "Domain-level only — no mailbox check.",
    recommended: false,
  },
  {
    id: "tier-1",
    eyebrow: "Tier 1 · Lean Waterfall",
    tag: "Recommended",
    cost: "$5 – $8",
    stack:
      "Free DNS / GitHub → MillionVerifier → BounceBan on ~35% catch-alls",
    metrics: [
      { value: "<3%", label: "bounce incl. Workspace catch-alls" },
    ],
    caveat: "Best unit economics at 1k–100k founder scale.",
    recommended: true,
  },
  {
    id: "tier-2",
    eyebrow: "Tier 2 · Turnkey APIs",
    tag: "Zero-ops",
    cost: "$20 – $28",
    stack: "Prospeo / Findymail / Apollo + re-verification",
    metrics: [
      { value: "~80–85%", label: "coverage" },
      { value: "<3%", label: "bounce" },
    ],
    caveat: "3–4× higher marginal cost per 1,000 founders.",
    recommended: false,
  },
] as const;

// ---------------------------------------------------------------------------
// Client-side helpers (mirrors lib/email-verifier without node:dns)
// ---------------------------------------------------------------------------

function normalizeDomainClient(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^mailto:/, "")
    .replace(/^.*@/, "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:\s]/)[0]
    .replace(/\.+$/, "");
  if (!cleaned || !cleaned.includes(".") || /[^a-z0-9.-]/.test(cleaned)) {
    return "";
  }
  return cleaned;
}

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "prof", "shri", "smt"]);

function deriveCandidates(name: string, domain: string): CandidateItem[] {
  const cleanDomain = normalizeDomainClient(domain);
  const tokens = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/-/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length > 1 && HONORIFICS.has(tokens[0])) tokens.shift();
  if (!cleanDomain || tokens.length === 0) return [];

  const first = tokens[0];
  const last = tokens.length > 1 ? tokens[tokens.length - 1] : "";
  const raw: Array<{ local: string; pattern: string; label: string }> = [
    { local: first, pattern: "first@domain", label: "Most common at Indian startups" },
  ];
  if (last) {
    raw.push(
      { local: `${first}.${last}`, pattern: "first.last@domain", label: "Standard corporate pattern" },
      { local: `${first[0]}${last}`, pattern: "flast@domain", label: "First initial + last name" },
      { local: `${first}${last[0]}`, pattern: "firstl@domain", label: "First name + last initial" }
    );
  }

  const seen = new Set<string>();
  const out: CandidateItem[] = [];
  for (const item of raw) {
    const email = `${item.local}@${cleanDomain}`;
    if (seen.has(email)) continue;
    seen.add(email);
    out.push({ ...item, email, priority: out.length + 1 });
  }
  return out;
}

function formatStatus(status: string): string {
  switch (status) {
    case "verified_mx":
      return "MX Verified";
    case "risky":
      return "Catch-all risk";
    case "invalid":
      return "No MX";
    default:
      return status;
  }
}

function statusDot(status: string): string {
  if (status === "verified_mx") return "bg-success";
  if (status === "risky") return "bg-warning";
  return "bg-danger";
}

function formatPct(count: number, total: number): string {
  if (total <= 0) return "0%";
  const pct = (count / total) * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function providerTone(provider: string): string {
  const p = provider.toLowerCase();
  if (p.includes("google")) return "bg-foreground/80";
  if (p.includes("microsoft")) return "bg-muted-foreground/50";
  return "bg-[oklch(0.80_0.05_75)]";
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// ---------------------------------------------------------------------------
// Small presentational pieces
// ---------------------------------------------------------------------------

function SectionTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="min-w-0">
      <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-foreground">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>
      )}
    </div>
  );
}

function InfraRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-[13px] font-medium text-foreground">
        {children}
      </dd>
    </div>
  );
}

function AuthMark({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1",
        ok ? "text-foreground" : "text-muted-foreground"
      )}
    >
      {ok ? (
        <Check className="size-3.5 text-success" aria-hidden="true" />
      ) : (
        <span aria-hidden="true" className="inline-block w-3.5 text-center">
          –
        </span>
      )}
      <span className="sr-only">
        {label} {ok ? "configured" : "missing"}
      </span>
      <span aria-hidden="true">{label}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Email Lab
// ---------------------------------------------------------------------------

export function EmailLabView({
  startups,
  founders,
  benchmark,
}: EmailLabViewProps) {
  const startupById = useMemo(
    () => new Map(startups.map((s) => [s.id, s])),
    [startups]
  );
  const benchmarkByDomain = useMemo(
    () =>
      new Map(
        benchmark.domains.map((d) => [d.domain.toLowerCase(), d] as const)
      ),
    [benchmark.domains]
  );

  const [inputMode, setInputMode] = useState<InputMode>("roster");
  const [selectedFounderId, setSelectedFounderId] = useState<string>(
    founders[0]?.id ?? ""
  );
  const [customFounderName, setCustomFounderName] = useState("Pratyush Kumar");
  const [customDomain, setCustomDomain] = useState("sarvam.ai");

  const [isChecking, setIsChecking] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [liveResult, setLiveResult] = useState<LiveVerifyResponse | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const [showAllDomains, setShowAllDomains] = useState(false);
  const [domainSearch, setDomainSearch] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);

  const inspectorRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verifyAbortRef = useRef<AbortController | null>(null);
  const verifySeqRef = useRef(0);
  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      verifyAbortRef.current?.abort();
      verifyAbortRef.current = null;
    },
    []
  );

  const baseId = useId();
  const ids = {
    rosterSelect: `${baseId}-roster`,
    customName: `${baseId}-name`,
    customDomain: `${baseId}-domain`,
    domainSearch: `${baseId}-search`,
    notes: `${baseId}-notes`,
  };

  const selectedFounder = founders.find((f) => f.id === selectedFounderId);
  const selectedStartup = selectedFounder
    ? startupById.get(selectedFounder.startupId)
    : undefined;

  const activeName =
    inputMode === "roster" ? selectedFounder?.name ?? "" : customFounderName;
  const activeDomain = normalizeDomainClient(
    inputMode === "roster" ? selectedStartup?.domain ?? "" : customDomain
  );

  const candidates = useMemo(
    () => deriveCandidates(activeName, activeDomain),
    [activeName, activeDomain]
  );

  const snapshot = activeDomain ? benchmarkByDomain.get(activeDomain) : undefined;
  const live =
    liveResult &&
    normalizeDomainClient(liveResult.verification.domain) === activeDomain
      ? liveResult
      : null;

  const runLiveVerification = async (target: VerifyTarget) => {
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    verifyAbortRef.current = controller;
    const reqSeq = ++verifySeqRef.current;

    setVerifyError(null);
    setIsChecking(true);
    const started = performance.now();
    try {
      const response = await fetch("/api/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          email: target.email || undefined,
          founderName: target.founderName.trim() || undefined,
          domain: target.domain.trim() || undefined,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        verification?: EmailVerificationResult;
        provider?: string;
        candidates?: CandidateItem[];
        error?: string;
      };
      if (controller.signal.aborted || verifySeqRef.current !== reqSeq) return;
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
      if (controller.signal.aborted || verifySeqRef.current !== reqSeq) return;
      setVerifyError("Network error while running the live DNS check.");
    } finally {
      if (verifySeqRef.current === reqSeq) {
        setIsChecking(false);
      }
    }
  };

  const verifyCurrent = () => {
    if (inputMode === "roster" && selectedFounder && selectedStartup) {
      void runLiveVerification({
        founderName: selectedFounder.name,
        domain: selectedStartup.domain,
        email: selectedFounder.inferredEmail,
      });
    } else {
      void runLiveVerification({
        founderName: customFounderName,
        domain: customDomain,
      });
    }
  };

  const verifyFromBenchmark = (d: VerificationBenchmarkDomain) => {
    const founder = founders.find((f) => f.startupId === d.startupId);
    if (founder) {
      setInputMode("roster");
      setSelectedFounderId(founder.id);
      void runLiveVerification({
        founderName: founder.name,
        domain: d.domain,
        email: founder.inferredEmail,
      });
    } else {
      setInputMode("custom");
      setCustomDomain(d.domain);
      void runLiveVerification({ founderName: customFounderName, domain: d.domain });
    }
    inspectorRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  };

  const copyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(email);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopiedEmail(null), 1600);
    } catch {
      // Clipboard unavailable (insecure context) — silently ignore.
    }
  };

  // --- Benchmark derived data ------------------------------------------------
  const summary = benchmark.summary;
  const total = Math.max(1, summary.totalDomainsChecked);
  const googleCount = summary.providerCounts["Google Workspace"] ?? 0;

  const providerRows = useMemo(() => {
    return Object.entries(summary.providerCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([provider, count]) => {
        let label = provider;
        if (provider.toLowerCase().includes("custom")) {
          const usesProofpoint = benchmark.domains.some(
            (d) =>
              d.provider === provider &&
              d.mxRecords.some((mx) => /pphosted|proofpoint/i.test(mx))
          );
          label = usesProofpoint ? "Custom (Proofpoint)" : "Custom";
        }
        return {
          provider,
          label,
          count,
          pct: (count / total) * 100,
          pctText: formatPct(count, total),
          tone: providerTone(provider),
        };
      });
  }, [summary.providerCounts, benchmark.domains, total]);

  const metrics = [
    {
      value: `${summary.validMxCount} / ${summary.totalDomainsChecked}`,
      label: "Valid MX",
      detail: formatPct(summary.validMxCount, total),
    },
    {
      value: `${googleCount} / ${summary.totalDomainsChecked}`,
      label: "Google Workspace",
      detail: formatPct(googleCount, total),
    },
    {
      value: `${summary.bothSpfAndDmarcCount} / ${summary.totalDomainsChecked}`,
      label: "SPF & DMARC",
      detail: formatPct(summary.bothSpfAndDmarcCount, total),
    },
    {
      value: `${summary.medianLatencyMs}ms`,
      label: "Median DNS",
      detail: `$${benchmark.methodology.paidApisUsed} API cost`,
    },
  ];

  const authBars = [
    { label: "SPF configured", pct: summary.spfPercent, count: summary.spfCount },
    { label: "DMARC configured", pct: summary.dmarcPercent, count: summary.dmarcCount },
    {
      label: "Both SPF & DMARC",
      pct: summary.bothSpfAndDmarcPercent,
      count: summary.bothSpfAndDmarcCount,
    },
  ];

  const filteredDomains = useMemo(() => {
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

  const isSearching = domainSearch.trim().length > 0;
  const displayedDomains =
    showAllDomains || isSearching
      ? filteredDomains
      : filteredDomains.slice(0, COMPACT_ROW_COUNT);

  // --- Infrastructure panel source --------------------------------------------
  const infra = live
    ? {
        status: live.verification.status,
        hasMx: live.verification.hasMx,
        provider: live.provider,
        hasSpf: live.verification.hasSpf,
        hasDmarc: live.verification.hasDmarc,
        latencyMs: live.elapsedMs,
        catchAll: live.verification.isCatchAllLikely,
      }
    : snapshot
      ? {
          status: snapshot.status,
          hasMx: snapshot.hasMx,
          provider: snapshot.provider,
          hasSpf: snapshot.hasSpf,
          hasDmarc: snapshot.hasDmarc,
          latencyMs: snapshot.latencyMs,
          catchAll: snapshot.isCatchAllLikely,
        }
      : null;

  const isInvalidDomain = Boolean(
    infra && (!infra.hasMx || infra.status === "invalid")
  );

  return (
    <div className="animate-fade-up mx-auto max-w-[1040px] space-y-6">
      {/* Page header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.03em] text-balance text-foreground sm:text-[32px]">
            Email Lab
          </h1>
          <p className="mt-1.5 max-w-[60ch] text-pretty text-[14px] text-muted-foreground">
            Inspect founder email patterns, run live read-only DNS checks, and
            compare verification economics per 1,000 founders.
          </p>
        </div>
        <div className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-border bg-card px-3 py-1.5 text-[13px] text-secondary-fg shadow-[var(--shadow-card)] sm:self-auto">
          <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
          <span className="tabular-data font-mono">
            {summary.validMxCount}/{summary.totalDomainsChecked} MX ·{" "}
            {summary.medianLatencyMs}ms median · ${benchmark.methodology.paidApisUsed}
          </span>
        </div>
      </header>

      {/* 1. Live DNS & Pattern Inspector */}
      <Tray ref={inspectorRef} className="scroll-mt-6">
        <TrayHeader>
          <SectionTitle title="Live DNS & Pattern Inspector" />
          <SegmentedControl
            value={inputMode}
            onChange={setInputMode}
            ariaLabel="Choose inspector input"
            options={[
              { value: "roster", label: `From ${founders.length} Founders` },
              { value: "custom", label: "Custom Domain" },
            ]}
          />
        </TrayHeader>

        <TrayCard className="overflow-hidden">
          {/* Control row */}
          <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-end sm:p-5">
            {inputMode === "roster" ? (
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={ids.rosterSelect}
                  className="mb-1.5 block text-xs font-medium text-secondary-fg"
                >
                  Founder
                </label>
                <div className="relative">
                  <select
                    id={ids.rosterSelect}
                    value={selectedFounderId}
                    onChange={(e) => setSelectedFounderId(e.target.value)}
                    className="reach-select h-10 w-full appearance-none truncate rounded-lg pl-3 pr-9 text-base sm:text-sm"
                  >
                    {founders.map((f) => {
                      const st = startupById.get(f.startupId);
                      return (
                        <option key={f.id} value={f.id}>
                          {f.name} — {st?.name ?? f.startupId} ({st?.domain ?? ""})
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
            ) : (
              <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={ids.customName}
                    className="mb-1.5 block text-xs font-medium text-secondary-fg"
                  >
                    Founder name
                  </label>
                  <input
                    id={ids.customName}
                    type="text"
                    autoComplete="off"
                    value={customFounderName}
                    onChange={(e) => setCustomFounderName(e.target.value)}
                    placeholder="Nikhil Kamath"
                    className="reach-input h-10 w-full rounded-lg px-3 text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor={ids.customDomain}
                    className="mb-1.5 block text-xs font-medium text-secondary-fg"
                  >
                    Company domain
                  </label>
                  <input
                    id={ids.customDomain}
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    value={customDomain}
                    onChange={(e) => setCustomDomain(e.target.value)}
                    placeholder="zerodha.com"
                    className="reach-input h-10 w-full rounded-lg px-3 font-mono text-base sm:text-sm"
                  />
                </div>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              className="w-full sm:w-auto"
              onClick={verifyCurrent}
              disabled={isChecking || !activeDomain}
            >
              {isChecking ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Globe className="size-4" aria-hidden="true" />
              )}
              {isChecking ? "Querying DNS…" : "Verify DNS live"}
            </Button>
          </div>

          {verifyError && (
            <div
              role="alert"
              className="flex items-start gap-2 border-b border-border bg-danger-soft px-4 py-3 text-[13px] text-danger-ink sm:px-5"
            >
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{verifyError}</span>
            </div>
          )}

          {/* Inspection panel — always populated */}
          <div className="grid lg:grid-cols-12">
            {/* Candidates */}
            <section
              aria-labelledby={`${baseId}-candidates`}
              className="min-w-0 p-4 sm:p-5 lg:col-span-7"
            >
              <div className="mb-3 flex items-baseline justify-between gap-2">
                <h3
                  id={`${baseId}-candidates`}
                  className="text-[13px] font-semibold tracking-[-0.01em] text-foreground"
                >
                  Ranked email candidates
                </h3>
                <span className="truncate text-xs text-muted-foreground">
                  {activeName.trim() || "—"}
                </span>
              </div>

              {isInvalidDomain && (
                <div
                  role="alert"
                  className="mb-3 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger-ink"
                >
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>
                    Domain has no MX records — addresses below are undeliverable.
                  </span>
                </div>
              )}

              {candidates.length > 0 ? (
                <ol
                  className={cn(
                    "divide-y divide-border rounded-xl border border-border",
                    isInvalidDomain && "opacity-55"
                  )}
                >
                  {candidates.map((cand) => {
                    const copied = copiedEmail === cand.email;
                    return (
                      <li
                        key={cand.email}
                        className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:py-2.5"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center sm:gap-3">
                          <span className="tabular-data mt-0.5 w-4 shrink-0 font-mono text-xs text-muted-foreground sm:mt-0">
                            {cand.priority}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="break-all font-mono text-[13px] font-medium text-foreground sm:truncate sm:break-normal">
                                {cand.email}
                              </span>
                              {cand.priority === 1 && !isInvalidDomain && (
                                <Badge shape="tag" className="hidden shrink-0 sm:inline-flex">
                                  Primary
                                </Badge>
                              )}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {cand.pattern.replace("@domain", "@")} · {cand.label}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pl-6 sm:justify-end sm:pl-0">
                          {cand.priority === 1 && !isInvalidDomain ? (
                            <Badge shape="tag" className="shrink-0 sm:hidden">
                              Primary
                            </Badge>
                          ) : (
                            <span className="sm:hidden" />
                          )}
                          <button
                            type="button"
                            onClick={() => void copyEmail(cand.email)}
                            aria-label={`Copy ${cand.email}`}
                            className="pressable inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-subtle px-3 text-xs font-medium text-secondary-fg hover-muted hover:text-foreground sm:min-h-[32px] sm:border-transparent sm:bg-transparent sm:px-2.5"
                          >
                            {copied ? (
                              <Check className="size-3.5 text-success" aria-hidden="true" />
                            ) : (
                              <Copy className="size-3.5" aria-hidden="true" />
                            )}
                            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
                  Enter a founder name and a valid domain to derive candidates.
                </p>
              )}
            </section>

            {/* Mail infrastructure summary */}
            <section
              aria-labelledby={`${baseId}-infra`}
              aria-live="polite"
              className="min-w-0 border-t border-border bg-subtle/60 p-4 sm:p-5 lg:col-span-5 lg:border-l lg:border-t-0"
            >
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <h3
                  id={`${baseId}-infra`}
                  className="text-[13px] font-semibold tracking-[-0.01em] text-foreground"
                >
                  Mail infrastructure
                </h3>
                <span className="truncate font-mono text-xs text-muted-foreground">
                  {activeDomain || "—"}
                </span>
              </div>

              <dl className="divide-y divide-border">
                <InfraRow label="Status">
                  {infra ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={cn("size-1.5 rounded-full", statusDot(infra.status))}
                        aria-hidden="true"
                      />
                      {formatStatus(infra.status)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Not yet queried</span>
                  )}
                </InfraRow>
                <InfraRow label="Provider">
                  {infra?.provider ?? <span className="text-muted-foreground">—</span>}
                </InfraRow>
                <InfraRow label="SPF">
                  {infra ? (
                    infra.hasSpf ? "Configured" : <span className="text-muted-foreground">Missing</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </InfraRow>
                <InfraRow label="DMARC">
                  {infra ? (
                    infra.hasDmarc ? "Configured" : <span className="text-muted-foreground">Missing</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </InfraRow>
                <InfraRow label="Latency">
                  {infra ? (
                    <span className="tabular-data font-mono">{infra.latencyMs}ms</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </InfraRow>
              </dl>

              {live && (
                <div className="mt-3">
                  <div className="mb-1.5 text-xs text-muted-foreground">
                    MX hostnames
                  </div>
                  {live.verification.mxRecords.length > 0 ? (
                    <ul className="space-y-1">
                      {live.verification.mxRecords.slice(0, 5).map((mx) => (
                        <li
                          key={mx}
                          className="truncate font-mono text-xs text-secondary-fg"
                        >
                          {mx}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-danger-ink">No MX records found</p>
                  )}
                </div>
              )}

              {infra?.catchAll && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Catch-all likely — route through a verifier before sending.
                </p>
              )}

              <p className="mt-4 flex items-center gap-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
                {isChecking ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    Querying DNS…
                  </>
                ) : live ? (
                  <>
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        statusDot(live.verification.status)
                      )}
                      aria-hidden="true"
                    />
                    Live DNS query ·{" "}
                    <span className="tabular-data font-mono">{live.elapsedMs}ms</span>
                  </>
                ) : snapshot ? (
                  <>Benchmark snapshot · Click Verify DNS live to query now</>
                ) : (
                  <>No snapshot for this domain · Click Verify DNS live</>
                )}
              </p>
            </section>
          </div>
        </TrayCard>
      </Tray>

      {/* 2. Measured benchmark */}
      <Tray className="space-y-1.5">
        <TrayHeader>
          <SectionTitle
            title={`Measured Benchmark · ${summary.totalDomainsChecked} Indian Startups`}
          />
          <Badge variant="mono">
            Sweep {(summary.totalElapsedMs / 1000).toFixed(2)}s
          </Badge>
        </TrayHeader>

        {/* Hairline metric strip */}
        <TrayCard>
          <dl className="grid grid-cols-2 lg:grid-cols-4">
            {metrics.map((m, i) => (
              <div
                key={m.label}
                className={cn(
                  "px-4 py-4 sm:px-5",
                  i % 2 === 1 && "border-l border-border",
                  i >= 2 && "border-t border-border lg:border-t-0",
                  i === 2 && "lg:border-l"
                )}
              >
                <dt className="text-xs text-muted-foreground">
                  {m.label} · {m.detail}
                </dt>
                <dd className="tabular-data mt-1.5 font-mono text-[22px] font-semibold leading-none tracking-[-0.02em] text-foreground">
                  {m.value}
                </dd>
              </div>
            ))}
          </dl>
        </TrayCard>

        <div className="grid grid-cols-1 gap-1.5 lg:grid-cols-2">
          {/* Provider distribution */}
          <TrayCard className="p-4 sm:p-5">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
              Mail Provider Distribution
            </h3>
            <div
              role="img"
              aria-label={providerRows
                .map((r) => `${r.label} ${r.pctText}`)
                .join(", ")}
              className="mt-4 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted"
            >
              {providerRows.map((r) => (
                <div
                  key={r.provider}
                  className={cn("h-full first:rounded-l-full last:rounded-r-full", r.tone)}
                  style={{ width: `${r.pct}%` }}
                />
              ))}
            </div>
            <table className="mt-4 w-full text-[13px]">
              <caption className="sr-only">Mail provider distribution</caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">Provider</th>
                  <th scope="col">Domains</th>
                  <th scope="col">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {providerRows.map((r) => (
                  <tr key={r.provider}>
                    <th scope="row" className="py-2 text-left font-normal text-foreground">
                      <span className="inline-flex items-center gap-2">
                        <span className={cn("size-2 rounded-full", r.tone)} aria-hidden="true" />
                        {r.label}
                      </span>
                    </th>
                    <td className="tabular-data py-2 text-right font-mono text-secondary-fg">
                      {r.count}
                    </td>
                    <td className="tabular-data w-16 py-2 text-right font-mono text-muted-foreground">
                      {r.pctText}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TrayCard>

          {/* Authentication hygiene */}
          <TrayCard className="p-4 sm:p-5">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
              Authentication Hygiene
            </h3>
            <ul className="mt-4 space-y-4">
              {authBars.map((bar) => (
                <li key={bar.label}>
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="text-foreground">{bar.label}</span>
                    <span className="tabular-data font-mono">
                      <span className="text-foreground">{bar.pct.toFixed(1)}%</span>{" "}
                      <span className="text-muted-foreground">
                        ({bar.count}/{summary.totalDomainsChecked})
                      </span>
                    </span>
                  </div>
                  <div
                    role="img"
                    aria-label={`${bar.label}: ${bar.pct}% (${bar.count} of ${summary.totalDomainsChecked} domains)`}
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-foreground/75"
                      style={{ width: `${Math.min(100, bar.pct)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </TrayCard>
        </div>

        {/* Domain table */}
        <TrayCard className="overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <label htmlFor={ids.domainSearch} className="sr-only">
                Search benchmarked startups
              </label>
              <input
                id={ids.domainSearch}
                type="text"
                role="searchbox"
                value={domainSearch}
                onChange={(e) => setDomainSearch(e.target.value)}
                placeholder="Search startup, domain…"
                className="reach-input h-11 w-full rounded-lg pl-8 pr-3 text-base sm:h-9 sm:text-sm"
              />
            </div>
            {!isSearching && filteredDomains.length > COMPACT_ROW_COUNT && (
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showAllDomains}
                onClick={() => setShowAllDomains((prev) => !prev)}
                className="self-start sm:self-auto"
              >
                {showAllDomains ? "Show fewer" : `Show all ${filteredDomains.length}`}
                <ChevronDown
                  className={cn(
                    "size-3.5 transition-transform duration-200",
                    showAllDomains && "rotate-180"
                  )}
                  aria-hidden="true"
                />
              </Button>
            )}
          </div>

          <table className="w-full table-fixed border-collapse text-left text-[13px]">
            <caption className="sr-only">
              Measured DNS results for {summary.totalDomainsChecked} Indian startup domains
            </caption>
            <thead>
              <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                <th scope="col" className="py-2.5 pl-4 pr-2 font-medium">
                  Startup
                </th>
                <th scope="col" className="hidden w-[24%] px-2 py-2.5 font-medium md:table-cell">
                  Domain
                </th>
                <th scope="col" className="hidden w-[17%] px-2 py-2.5 font-medium md:table-cell">
                  Provider
                </th>
                <th scope="col" className="hidden w-[16%] px-2 py-2.5 font-medium lg:table-cell">
                  Auth (SPF / DMARC)
                </th>
                <th scope="col" className="hidden w-[14%] px-2 py-2.5 font-medium sm:table-cell">
                  Status
                </th>
                <th scope="col" className="w-[72px] px-2 py-2.5 text-right font-medium">
                  Latency
                </th>
                <th scope="col" className="w-[108px] py-2.5 pl-2 pr-4 text-right font-medium">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {displayedDomains.map((d) => (
                <tr key={d.startupId} className="hover-surface">
                  <th scope="row" className="py-2.5 pl-4 pr-2 text-left font-medium text-foreground">
                    <div className="truncate">{d.startupName}</div>
                    <div className="truncate font-mono text-xs font-normal text-muted-foreground md:hidden">
                      {d.domain}
                    </div>
                  </th>
                  <td className="hidden truncate px-2 py-2.5 font-mono text-secondary-fg md:table-cell">
                    {d.domain}
                  </td>
                  <td className="hidden truncate px-2 py-2.5 text-secondary-fg md:table-cell">
                    {d.provider}
                  </td>
                  <td className="hidden px-2 py-2.5 text-xs lg:table-cell">
                    <span className="inline-flex items-center gap-2.5">
                      <AuthMark ok={d.hasSpf} label="SPF" />
                      <AuthMark ok={d.hasDmarc} label="DMARC" />
                    </span>
                  </td>
                  <td className="hidden px-2 py-2.5 sm:table-cell">
                    <span className="inline-flex items-center gap-1.5 text-secondary-fg">
                      <span
                        className={cn("size-1.5 shrink-0 rounded-full", statusDot(d.status))}
                        aria-hidden="true"
                      />
                      <span className="truncate">{formatStatus(d.status)}</span>
                    </span>
                  </td>
                  <td className="tabular-data px-2 py-2.5 text-right font-mono text-muted-foreground">
                    {d.latencyMs}ms
                  </td>
                  <td className="py-2 pl-2 pr-4 text-right">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => verifyFromBenchmark(d)}
                      disabled={isChecking}
                      aria-label={`Verify ${d.domain} live`}
                    >
                      <RotateCw className="size-3.5" aria-hidden="true" />
                      Verify
                    </Button>
                  </td>
                </tr>
              ))}
              {displayedDomains.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[13px] text-muted-foreground">
                    No startups match “{domainSearch.trim()}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </TrayCard>
      </Tray>

      {/* 3. Production cost waterfall */}
      <Tray className="space-y-1.5">
        <TrayHeader>
          <SectionTitle
            title="Production Email-Finding Waterfall"
            subtitle="Cost & accuracy per 1,000 Indian startup founders"
          />
        </TrayHeader>

        <div className="grid grid-cols-1 gap-3 p-1 lg:grid-cols-3">
          {WATERFALL_TIERS.map((tier) => (
            <TrayCard
              key={tier.id}
              className={cn(
                "flex flex-col p-4 sm:p-5",
                tier.recommended &&
                  "border-foreground/30 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-12px_rgb(0_0_0/0.18)]"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
                  {tier.eyebrow}
                </h3>
                <Badge shape="tag" variant={tier.recommended ? "neutral" : "mono"} className={tier.recommended ? "text-foreground" : "font-sans"}>
                  {tier.tag}
                </Badge>
              </div>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="tabular-data font-mono text-[26px] font-semibold leading-none tracking-[-0.03em] text-foreground">
                  {tier.cost}
                </span>
                <span className="text-[13px] text-muted-foreground">/ 1,000</span>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-secondary-fg">
                {tier.stack}
              </p>
              <dl className="mt-4 space-y-1.5 border-t border-border pt-3">
                {tier.metrics.map((m) => (
                  <div key={m.label} className="flex items-baseline gap-2 text-[13px]">
                    <dt className="sr-only">{m.label}</dt>
                    <dd className="tabular-data font-mono font-medium text-foreground">
                      {m.value}
                    </dd>
                    <span className="text-muted-foreground" aria-hidden="true">
                      {m.label}
                    </span>
                  </div>
                ))}
              </dl>
              <p className="mt-auto pt-4 text-xs text-muted-foreground">
                {tier.caveat}
              </p>
            </TrayCard>
          ))}
        </div>

        {/* Engineering notes */}
        <TrayCard className="overflow-hidden">
          <button
            type="button"
            aria-expanded={notesOpen}
            aria-controls={ids.notes}
            onClick={() => setNotesOpen((v) => !v)}
            className="pressable flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-[13px] font-medium text-foreground hover-surface sm:px-5"
          >
            <span>Engineering notes: Catch-all domains &amp; why Reach never probes Port 25</span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                notesOpen && "rotate-180"
              )}
              aria-hidden="true"
            />
          </button>
          {notesOpen && (
            <div
              id={ids.notes}
              className="grid gap-5 border-t border-border px-4 py-4 text-[13px] leading-relaxed text-secondary-fg sm:px-5 md:grid-cols-2"
            >
              <div>
                <h4 className="font-semibold text-foreground">The catch-all wall</h4>
                <p className="mt-1">
                  {formatPct(googleCount, total)} of benchmarked startups run Google
                  Workspace, and many enable accept-all routing or security gateways
                  (Proofpoint on Porter) that answer <code className="font-mono text-foreground">250 OK</code> to
                  every <code className="font-mono text-foreground">RCPT TO</code>. Routing only the
                  ~35–40% catch-alls to BounceBan cuts cost ~70% versus turnkey APIs.
                </p>
              </div>
              <div>
                <h4 className="font-semibold text-foreground">Why no Port 25 probing</h4>
                <p className="mt-1">
                  SMTP probes from local or cloud IPs hit Port 25 blocks and Google&apos;s{" "}
                  <code className="font-mono text-foreground">4.7.28</code> rate limits — false
                  negatives and blacklisted IPs. Read-only DNS plus a safe test-send keeps
                  Reach fast and harmless out of the box.
                </p>
              </div>
            </div>
          )}
        </TrayCard>
      </Tray>
    </div>
  );
}
