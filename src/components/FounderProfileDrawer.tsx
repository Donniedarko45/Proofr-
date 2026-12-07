"use client";

import { useEffect, useRef, useState } from "react";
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
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SignalMeter } from "@/components/ui/signal-meter";
import { Tray, TrayCard, TrayHeader } from "@/components/ui/tray";
import { useModalDialog } from "@/components/ui/use-modal-dialog";
import { MATCH_MAX_WEIGHTS } from "@/lib/matcher";
import type { EmailVerificationResult, RankedFounder } from "@/lib/types";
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

function statusBadgeVariant(status: string): BadgeProps["variant"] {
  if (status === "verified_mx") return "success";
  if (status === "risky") return "warning";
  return "danger";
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
  const verifyAbortRef = useRef<AbortController | null>(null);
  const verifySeqRef = useRef(0);

  const dialogRef = useModalDialog({
    open: Boolean(ranked),
    onClose,
  });

  useEffect(() => {
    verifyAbortRef.current?.abort();
    verifyAbortRef.current = null;
    verifySeqRef.current += 1;
    setVerifyResult(null);
    setVerifyError(null);
    setVerifying(false);
  }, [ranked?.founder.id]);

  useEffect(() => {
    return () => {
      verifyAbortRef.current?.abort();
      verifyAbortRef.current = null;
    };
  }, []);

  if (!ranked) return null;

  const { founder, startup, match } = ranked;

  const runLiveDnsVerify = async () => {
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    verifyAbortRef.current = controller;
    const reqSeq = ++verifySeqRef.current;

    setVerifying(true);
    setVerifyError(null);
    try {
      const response = await fetch("/api/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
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
      if (controller.signal.aborted || verifySeqRef.current !== reqSeq) return;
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
      if (controller.signal.aborted || verifySeqRef.current !== reqSeq) return;
      setVerifyError("Network error while verifying domain DNS.");
    } finally {
      if (verifySeqRef.current === reqSeq) {
        setVerifying(false);
      }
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
        className="animate-backdrop-in fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-Over Dossier Sheet */}
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="animate-drawer-in relative z-10 flex h-full w-full max-w-[600px] flex-col border-l border-border bg-card shadow-[var(--shadow-elevated)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Translucent Sticky Header */}
        <div className="surface-translucent sticky top-0 z-20 flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-brand/25 bg-brand-soft text-sm font-semibold text-brand-ink"
              aria-hidden="true"
            >
              {getInitials(founder.name)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id="founder-drawer-title"
                  className="text-[22px] font-semibold leading-[1.15] tracking-[-0.025em] text-foreground"
                >
                  {founder.name}
                </h2>
                <SignalMeter
                  score={match.score}
                  breakdown={match.breakdown}
                  size="md"
                  showMax
                />
              </div>
              <p className="mt-0.5 text-[13px] text-secondary-fg">
                {founder.role} at{" "}
                <strong className="font-semibold text-foreground">
                  {startup.name}
                </strong>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  {founder.location}
                </span>
                {founder.linkedinUrl && (
                  <a
                    href={founder.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-brand-ink hover:underline"
                  >
                    LinkedIn <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                )}
                {founder.twitterHandle && (
                  <a
                    href={`https://x.com/${founder.twitterHandle.replace(/^@/, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-secondary-fg hover:text-foreground hover:underline"
                  >
                    @{founder.twitterHandle.replace(/^@/, "")}
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close founder dossier"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Scrollable Hairline-Divided Dossier Body */}
        <div className="flex-1 divide-y divide-border overflow-y-auto">
          {/* 1. Signal Dossier — Transparent 5-Dimension Breakdown */}
          <section className="px-5 py-5">
            <Tray>
              <TrayHeader>
                <h3 className="text-[13px] font-semibold tracking-[-0.015em] text-foreground">
                  Signal Dossier · 5-Dimension Breakdown
                </h3>
                <span className="tabular-data font-mono text-xs font-semibold text-brand-ink">
                  Total {match.score} / 100
                </span>
              </TrayHeader>

              <TrayCard className="p-4">
                <div className="space-y-3">
                  {BREAKDOWN_DIMENSIONS.map((dim) => {
                    const value = match.breakdown[dim.key];
                    const pct = Math.min(100, Math.round((value / dim.max) * 100));
                    return (
                      <div key={dim.key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-secondary-fg">
                            {dim.label}
                          </span>
                          <span className="tabular-data font-mono text-xs font-semibold text-foreground">
                            {value} / {dim.max}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              value > 0 ? "bg-brand" : "bg-transparent"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {match.reasons.length > 0 && (
                  <div className="mt-5 border-t border-border pt-4">
                    <p className="mb-2 text-xs font-semibold tracking-[-0.01em] text-foreground">
                      Why you match
                    </p>
                    <ul className="divide-y divide-border">
                      {match.reasons.map((reason, i) => (
                        <li
                          key={`${reason.category}-${i}`}
                          className="flex items-start justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-foreground">
                              {reason.label}
                            </div>
                            <p className="mt-0.5 text-xs leading-relaxed text-secondary-fg">
                              {reason.detail}
                            </p>
                          </div>
                          <Badge variant="brand" shape="tag" className="shrink-0 font-mono">
                            +{reason.scoreContribution}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </TrayCard>
            </Tray>
          </section>

          {/* 2. Founder Background */}
          <section className="space-y-4 px-5 py-5">
            <h3 className="text-[13px] font-semibold tracking-[-0.015em] text-foreground">
              Founder Background
            </h3>
            <p className="max-w-[60ch] text-pretty text-sm leading-relaxed text-secondary-fg">
              {founder.bioSummary}
            </p>

            {founder.recentHook && (
              <div className="rounded-r-xl border-l-2 border-brand bg-brand-soft/65 py-2.5 pl-3.5 pr-3.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold tracking-[-0.01em] text-brand-ink">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  Recent Founder Hook
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                  {founder.recentHook}
                </p>
              </div>
            )}

            <div className="grid gap-4 pt-1 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <GraduationCap className="size-3.5" aria-hidden="true" />
                  Education
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {founder.education.length > 0 ? (
                    founder.education.map((edu) => (
                      <span
                        key={edu}
                        className="rounded-lg border border-border bg-subtle px-2.5 py-1 text-xs text-foreground"
                      >
                        {edu}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">Not listed</span>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Building2 className="size-3.5" aria-hidden="true" />
                  Past Companies
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {founder.pastCompanies.length > 0 ? (
                    founder.pastCompanies.map((co) => (
                      <span
                        key={co}
                        className="rounded-lg border border-border bg-subtle px-2.5 py-1 text-xs text-foreground"
                      >
                        {co}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">Not listed</span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                Skills &amp; Domains
              </div>
              <div className="flex flex-wrap gap-1.5">
                {founder.skillsAndDomains.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg bg-muted px-2.5 py-0.5 text-xs font-medium text-secondary-fg"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            {founder.publicInterests.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  Public Interests
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {founder.publicInterests.map((interest) => (
                    <span
                      key={interest}
                      className="rounded-lg border border-border px-2.5 py-0.5 text-xs text-secondary-fg"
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
              <h3 className="text-[13px] font-semibold tracking-[-0.015em] text-foreground">
                Startup Dossier · {startup.name}
              </h3>
              <p className="mt-1 text-sm font-medium leading-snug text-foreground">
                {startup.tagline}
              </p>
            </div>

            {/* Clean 3-col stat bar + full-width Funding row */}
            <div className="divide-y divide-border rounded-xl border border-border bg-subtle text-xs">
              <div className="grid grid-cols-3 divide-x divide-border">
                <div className="px-3.5 py-2.5">
                  <div className="text-xs font-medium text-muted-foreground">
                    Stage
                  </div>
                  <div className="mt-1 font-semibold text-info-ink">
                    {startup.stage}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-xs font-medium text-muted-foreground">
                    Team Size
                  </div>
                  <div className="tabular-data mt-1 inline-flex items-center gap-1 font-medium text-foreground">
                    <Users className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {startup.teamSize}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-xs font-medium text-muted-foreground">
                    Founded
                  </div>
                  <div className="tabular-data mt-1 font-mono font-medium text-foreground">
                    {startup.foundedYear}
                  </div>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-xs font-medium text-muted-foreground">
                  Funding
                </div>
                <div className="mt-1 text-[13px] font-medium leading-snug text-foreground">
                  {startup.fundingSummary}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                Why work here
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-secondary-fg">
                {startup.whyWorkHere}
              </p>
            </div>

            <div className="rounded-r-xl border-l-2 border-warning bg-warning-soft/65 py-2.5 pl-3.5 pr-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold tracking-[-0.01em] text-warning-ink">
                <Newspaper className="size-3.5" aria-hidden="true" />
                Recent Startup News Hook
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                {startup.recentNewsHook}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  Tech Stack
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {startup.techStack.map((tech) => (
                    <span
                      key={tech}
                      className="rounded-lg bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  Hiring Focus
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {startup.hiringFocus.map((role) => (
                    <span
                      key={role}
                      className="rounded-lg border border-border bg-subtle px-2.5 py-0.5 text-xs font-medium text-secondary-fg"
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-[13px]">
              <a
                href={startup.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-brand-ink hover:underline"
              >
                <Globe className="size-3.5" aria-hidden="true" />
                {startup.domain}
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
              {startup.careersUrl && (
                <a
                  href={startup.careersUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-secondary-fg hover:text-foreground hover:underline"
                >
                  Careers page
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </section>

          {/* 4. Live Founder Email & DNS Verification */}
          <section className="space-y-3 px-5 py-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold tracking-[-0.015em] text-foreground">
                Email Pattern &amp; Live DNS Verification
              </h3>
              <Badge variant="warning">Inferred · never emailed</Badge>
            </div>

            <Tray>
              <TrayCard className="p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[13px] font-semibold text-foreground">
                      {founder.inferredEmail}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      Pattern: <code className="font-mono">{founder.emailPattern}</code> · Domain:{" "}
                      <code className="font-mono">{startup.domain}</code>
                    </div>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void runLiveDnsVerify()}
                    disabled={verifying}
                  >
                    {verifying ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        Checking DNS…
                      </>
                    ) : (
                      <>
                        <MailCheck className="size-3.5" aria-hidden="true" />
                        Verify domain DNS live
                      </>
                    )}
                  </Button>
                </div>

                {verifyError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger-ink"
                  >
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{verifyError}</span>
                  </div>
                )}

                {verifyResult && (
                  <div className="mt-3.5 space-y-3 border-t border-border pt-3.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={statusBadgeVariant(verifyResult.verification.status)}
                        dot
                      >
                        {verifyResult.verification.status === "verified_mx" ? (
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="size-3.5" aria-hidden="true" />
                        )}
                        {formatVerificationStatus(verifyResult.verification.status)}
                      </Badge>

                      <Badge variant="info">{verifyResult.provider}</Badge>

                      <Badge
                        variant={verifyResult.verification.hasSpf ? "success" : "neutral"}
                      >
                        SPF: {verifyResult.verification.hasSpf ? "Pass" : "None"}
                      </Badge>

                      <Badge
                        variant={verifyResult.verification.hasDmarc ? "success" : "neutral"}
                      >
                        DMARC: {verifyResult.verification.hasDmarc ? "Pass" : "None"}
                      </Badge>

                      {verifyResult.verification.isCatchAllLikely && (
                        <Badge variant="warning">Catch-all likely</Badge>
                      )}
                    </div>

                    {verifyResult.verification.mxRecords.length > 0 && (
                      <div>
                        <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                          Live MX Records (<span className="tabular-data font-mono">{verifyResult.verification.mxRecords.length}</span>)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {verifyResult.verification.mxRecords.slice(0, 4).map((mx) => (
                            <code
                              key={mx}
                              className="rounded-lg border border-border bg-subtle px-2 py-0.5 font-mono text-xs text-foreground"
                            >
                              {mx}
                            </code>
                          ))}
                        </div>
                      </div>
                    )}

                    {verifyResult.candidates.length > 0 && (
                      <div>
                        <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                          Candidate Work Patterns
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {verifyResult.candidates.slice(0, 4).map((c) => (
                            <span
                              key={c.email}
                              className="rounded-lg border border-border bg-subtle px-2 py-0.5 font-mono text-xs text-secondary-fg"
                            >
                              {c.email}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <p className="flex items-start gap-1.5 leading-relaxed text-secondary-fg">
                      <ShieldCheck
                        className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span>{verifyResult.verification.notes}</span>
                    </p>
                  </div>
                )}
              </TrayCard>
            </Tray>
          </section>
        </div>

        {/* Translucent Sticky Footer CTA */}
        <div className="surface-translucent sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5">
          <div className="text-xs text-muted-foreground">
            Safe Test-Send · blocks{" "}
            <code className="font-mono text-foreground">{startup.domain}</code>
          </div>
          <Button
            variant="primary"
            size="md"
            onClick={() => onWriteEmail(ranked)}
          >
            <span>Write personalised email</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
