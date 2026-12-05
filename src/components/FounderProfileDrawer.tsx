"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  GraduationCap,
  Loader2,
  MailCheck,
  MapPin,
  Newspaper,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { MATCH_MAX_WEIGHTS } from "@/lib/matcher";
import type {
  EmailVerificationResult,
  RankedFounder,
} from "@/lib/types";
import { cn, getInitials } from "@/lib/utils";

interface VerificationCandidate {
  email: string;
  pattern: string;
  label: string;
  priority: number;
}

interface LiveVerificationState {
  verification: EmailVerificationResult;
  provider: string;
  candidates: VerificationCandidate[];
}

interface FounderProfileDrawerProps {
  ranked: RankedFounder | null;
  onClose: () => void;
  onWriteEmail: (ranked: RankedFounder) => void;
}

const BREAKDOWN_DIMENSIONS: Array<{
  key: keyof typeof MATCH_MAX_WEIGHTS;
  label: string;
  max: number;
}> = [
  { key: "education", label: "Education", max: MATCH_MAX_WEIGHTS.education },
  { key: "company", label: "Past Company", max: MATCH_MAX_WEIGHTS.company },
  { key: "skills", label: "Skills & Stack", max: MATCH_MAX_WEIGHTS.skills },
  { key: "interests", label: "Interests", max: MATCH_MAX_WEIGHTS.interests },
  { key: "roleFit", label: "Role & Stage Fit", max: MATCH_MAX_WEIGHTS.roleFit },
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

export function FounderProfileDrawer({
  ranked,
  onClose,
  onWriteEmail,
}: FounderProfileDrawerProps) {
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<LiveVerificationState | null>(
    null
  );

  useEffect(() => {
    setVerifyResult(null);
    setVerifyError(null);
    setVerifying(false);
  }, [ranked?.founder.id]);

  useEffect(() => {
    if (!ranked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ranked, onClose]);

  if (!ranked) return null;

  const { founder, startup, match } = ranked;

  const runLiveDnsVerify = async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const response = await fetch("/api/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: founder.inferredEmail,
          founderName: founder.name,
          domain: startup.domain,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        verification?: EmailVerificationResult;
        provider?: string;
        candidates?: VerificationCandidate[];
        error?: string;
      };
      if (!response.ok || !data.ok || !data.verification) {
        setVerifyError(data.error ?? "DNS verification failed.");
        return;
      }
      setVerifyResult({
        verification: data.verification,
        provider: data.provider ?? "Unknown",
        candidates: data.candidates ?? [],
      });
    } catch {
      setVerifyError("Network error while verifying domain DNS.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="founder-drawer-title"
    >
      {/* Separate Backdrop Opacity Fade */}
      <div
        className="animate-backdrop-in fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Apple-Curve Slide-Over Sheet */}
      <div
        className="animate-drawer-in relative z-10 flex h-full w-full max-w-[580px] flex-col border-l border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-elevated)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Translucent Sticky Header */}
        <div className="surface-translucent sticky top-0 z-20 flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--accent-soft)] text-[14px] font-semibold text-[var(--accent-ink)]">
              {getInitials(founder.name)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="founder-drawer-title"
                  className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]"
                >
                  {founder.name}
                </h2>
                <span className="tabular-data rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[12px] font-semibold text-[var(--accent-ink)]">
                  {match.score}/100
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
                {founder.role} at{" "}
                <strong className="font-semibold text-[var(--ink-primary)]">
                  {startup.name}
                </strong>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[12px] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {founder.location}
                </span>
                {founder.linkedinUrl && (
                  <a
                    href={founder.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline"
                  >
                    LinkedIn <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {founder.twitterHandle && (
                  <a
                    href={`https://x.com/${founder.twitterHandle.replace(/^@/, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
                  >
                    @{founder.twitterHandle.replace(/^@/, "")}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close founder dossier"
            className="pressable rounded-md p-1.5 text-[var(--ink-muted)] hover-muted hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Full-Bleed Hairline Dossier Content */}
        <div className="flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto">
          {/* 1. Transparent 5-Dimension Match Breakdown */}
          <section className="px-5 py-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                Transparent 5-Dimension Match Breakdown
              </h3>
              <span className="tabular-data font-mono text-[12px] font-semibold text-[var(--accent-ink)]">
                Total {match.score} / 100
              </span>
            </div>

            <div className="mt-3.5 space-y-2.5">
              {BREAKDOWN_DIMENSIONS.map((dim) => {
                const value = match.breakdown[dim.key];
                const pct = Math.min(100, Math.round((value / dim.max) * 100));
                return (
                  <div key={dim.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--ink-secondary)]">
                        {dim.label}
                      </span>
                      <span className="tabular-data font-mono text-[11.5px] font-semibold text-[var(--ink-primary)]">
                        {value} / {dim.max}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          value > 0 ? "bg-[var(--accent)]" : "bg-transparent"
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Why you match — clean hairline list instead of nested boxes */}
            {match.reasons.length > 0 && (
              <div className="mt-5 pt-4 border-t border-[var(--border-hairline)]">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                  Why you match
                </p>
                <ul className="divide-y divide-[var(--border-hairline)]">
                  {match.reasons.map((reason, i) => (
                    <li
                      key={`${reason.category}-${i}`}
                      className="flex items-start justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                          {reason.label}
                        </div>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
                          {reason.detail}
                        </p>
                      </div>
                      <span className="tabular-data shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-ink)]">
                        +{reason.scoreContribution}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* 2. Founder Background */}
          <section className="space-y-4 px-5 py-5">
            <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
              Founder Background
            </h3>
            <p className="text-[13px] leading-[1.6] text-[var(--ink-secondary)]">
              {founder.bioSummary}
            </p>

            {/* Tinted callout reserved for Recent Founder Hook */}
            {founder.recentHook && (
              <div className="rounded-lg border border-[var(--accent)]/20 bg-[var(--accent-soft)]/55 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--accent-ink)]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Recent Founder Hook
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-primary)]">
                  {founder.recentHook}
                </p>
              </div>
            )}

            <div className="grid gap-4 pt-1 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                  <GraduationCap className="h-3.5 w-3.5" />
                  Education
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {founder.education.length > 0 ? (
                    founder.education.map((edu) => (
                      <span
                        key={edu}
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[12px] text-[var(--ink-primary)]"
                      >
                        {edu}
                      </span>
                    ))
                  ) : (
                    <span className="text-[12px] text-[var(--ink-muted)]">
                      Not listed
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                  <Building2 className="h-3.5 w-3.5" />
                  Past Companies
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {founder.pastCompanies.length > 0 ? (
                    founder.pastCompanies.map((co) => (
                      <span
                        key={co}
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[12px] text-[var(--ink-primary)]"
                      >
                        {co}
                      </span>
                    ))
                  ) : (
                    <span className="text-[12px] text-[var(--ink-muted)]">
                      Not listed
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                Skills &amp; Domains
              </div>
              <div className="flex flex-wrap gap-1.5">
                {founder.skillsAndDomains.map((skill) => (
                  <span
                    key={skill}
                    className="rounded bg-[var(--surface-muted)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            {founder.publicInterests.length > 0 && (
              <div>
                <div className="mb-1.5 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                  Public Interests
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {founder.publicInterests.map((interest) => (
                    <span
                      key={interest}
                      className="rounded border border-[var(--border-hairline)] px-2 py-0.5 text-[11.5px] text-[var(--ink-secondary)]"
                    >
                      {interest}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 3. Startup Dossier */}
          <section className="space-y-4 px-5 py-5">
            <div>
              <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                Startup Dossier · {startup.name}
              </h3>
              <p className="mt-1 text-[13.5px] font-medium leading-snug text-[var(--ink-primary)]">
                {startup.tagline}
              </p>
            </div>

            {/* Clean 3-col stat row (Stage, Team Size, Founded) + full-width Funding row below */}
            <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[12px]">
              <div className="grid grid-cols-3 divide-x divide-[var(--border-hairline)]">
                <div className="px-3 py-2.5">
                  <div className="text-[11px] text-[var(--ink-muted)]">Stage</div>
                  <div className="mt-0.5 font-semibold text-[var(--sem-info)]">
                    {startup.stage}
                  </div>
                </div>
                <div className="px-3 py-2.5">
                  <div className="text-[11px] text-[var(--ink-muted)]">Team Size</div>
                  <div className="tabular-data mt-0.5 inline-flex items-center gap-1 font-medium text-[var(--ink-primary)]">
                    <Users className="h-3 w-3 text-[var(--ink-muted)]" />
                    {startup.teamSize}
                  </div>
                </div>
                <div className="px-3 py-2.5">
                  <div className="text-[11px] text-[var(--ink-muted)]">Founded</div>
                  <div className="tabular-data mt-0.5 font-mono font-medium text-[var(--ink-primary)]">
                    {startup.foundedYear}
                  </div>
                </div>
              </div>
              <div className="px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">Funding</div>
                <div className="mt-0.5 font-medium leading-snug text-[var(--ink-primary)]">
                  {startup.fundingSummary}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                Why work here
              </div>
              <p className="mt-1 text-[12.5px] leading-[1.6] text-[var(--ink-secondary)]">
                {startup.whyWorkHere}
              </p>
            </div>

            {/* Tinted callout reserved for Recent Startup News Hook */}
            <div className="rounded-lg border border-[var(--sem-warning)]/25 bg-[var(--sem-warning-soft)]/70 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--sem-warning)]">
                <Newspaper className="h-3.5 w-3.5" />
                Recent Startup News Hook
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-primary)]">
                {startup.recentNewsHook}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1.5 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                  Tech Stack
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {startup.techStack.map((tech) => (
                    <span
                      key={tech}
                      className="rounded bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-primary)]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                  Hiring Focus
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {startup.hiringFocus.map((role) => (
                    <span
                      key={role}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)]"
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-[12.5px]">
              <a
                href={startup.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline"
              >
                <Globe className="h-3.5 w-3.5" />
                {startup.domain}
                <ExternalLink className="h-3 w-3" />
              </a>
              {startup.careersUrl && (
                <a
                  href={startup.careersUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
                >
                  Careers page
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </section>

          {/* 4. Live Founder Email & DNS Verification */}
          <section className="space-y-3 px-5 py-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                Email Pattern &amp; Live DNS Verification
              </h3>
              <span className="rounded bg-[var(--sem-warning-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--sem-warning)]">
                Inferred pattern · never emailed in demo
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="truncate font-mono text-[13px] font-semibold text-[var(--ink-primary)]">
                  {founder.inferredEmail}
                </div>
                <div className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                  Pattern: <code className="font-mono">{founder.emailPattern}</code> · Domain:{" "}
                  <code className="font-mono">{startup.domain}</code>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void runLiveDnsVerify()}
                disabled={verifying}
                className="pressable inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)] disabled:opacity-60"
              >
                {verifying ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Checking DNS...
                  </>
                ) : (
                  <>
                    <MailCheck className="h-3.5 w-3.5" />
                    Verify domain DNS live
                  </>
                )}
              </button>
            </div>

            {verifyError && (
              <div className="flex items-start gap-2 rounded-lg border border-[var(--sem-danger)]/30 bg-[var(--sem-danger-soft)] p-2.5 text-[12px] text-[var(--sem-danger)]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{verifyError}</span>
              </div>
            )}

            {verifyResult && (
              <div className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3.5 text-[12px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                      verifyResult.verification.status === "verified_mx"
                        ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                        : verifyResult.verification.status === "risky"
                          ? "bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]"
                          : "bg-[var(--sem-danger-soft)] text-[var(--sem-danger)]"
                    )}
                  >
                    {verifyResult.verification.status === "verified_mx" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {formatVerificationStatus(verifyResult.verification.status)}
                  </span>

                  <span className="rounded-full bg-[var(--sem-info-soft)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--sem-info)]">
                    {verifyResult.provider}
                  </span>

                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      verifyResult.verification.hasSpf
                        ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                        : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                    )}
                  >
                    SPF: {verifyResult.verification.hasSpf ? "Pass" : "None"}
                  </span>

                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      verifyResult.verification.hasDmarc
                        ? "bg-[var(--sem-success-soft)] text-[var(--sem-success)]"
                        : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                    )}
                  >
                    DMARC: {verifyResult.verification.hasDmarc ? "Pass" : "None"}
                  </span>

                  {verifyResult.verification.isCatchAllLikely && (
                    <span className="rounded-full bg-[var(--sem-warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sem-warning)]">
                      Catch-all likely
                    </span>
                  )}
                </div>

                {verifyResult.verification.mxRecords.length > 0 && (
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                      Live MX Records ({verifyResult.verification.mxRecords.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {verifyResult.verification.mxRecords.slice(0, 4).map((mx) => (
                        <code
                          key={mx}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]"
                        >
                          {mx}
                        </code>
                      ))}
                    </div>
                  </div>
                )}

                {verifyResult.candidates.length > 0 && (
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                      Candidate Work Patterns
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {verifyResult.candidates.slice(0, 4).map((c) => (
                        <span
                          key={c.email}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]"
                        >
                          {c.email}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <p className="flex items-start gap-1.5 leading-relaxed text-[var(--ink-secondary)]">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                  <span>{verifyResult.verification.notes}</span>
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Translucent Sticky Footer CTA */}
        <div className="surface-translucent sticky bottom-0 z-20 flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] px-5 py-3.5">
          <div className="text-[12px] text-[var(--ink-secondary)]">
            Safe Test-Send active · never emails{" "}
            <span className="font-mono text-[11.5px] text-[var(--ink-primary)]">
              {startup.domain}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onWriteEmail(ranked)}
            className="pressable inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 text-[13px] font-medium text-white shadow-xs hover:bg-[var(--accent-hover)]"
          >
            <span>Write personalised email</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
