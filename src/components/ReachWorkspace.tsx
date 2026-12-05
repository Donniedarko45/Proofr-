"use client";

import { useEffect, useMemo, useState } from "react";
import { BackgroundView } from "@/components/BackgroundView";
import { FounderProfileDrawer } from "@/components/FounderProfileDrawer";
import { type ActiveTab, Navbar } from "@/components/Navbar";
import { PeopleView } from "@/components/PeopleView";
import { SettingsModal } from "@/components/SettingsModal";
import type { DatasetStats } from "@/lib/data-loader";
import { rankFounders } from "@/lib/matcher";
import { SAMPLE_PROFILES } from "@/lib/sample-profiles";
import {
  DEFAULT_OPTIONAL_SETTINGS,
  loadDraftsByFounderId,
  loadOptionalSettings,
  loadOutreachRecords,
  loadTheme,
  loadUserProfile,
  type OptionalSettings,
  resetAllWorkspaceStorage,
  saveDraftsByFounderId,
  saveOptionalSettings,
  saveOutreachRecords,
  saveTheme,
  saveUserProfile,
  type ThemeMode,
} from "@/lib/storage";
import type {
  EmailDraft,
  Founder,
  OutreachRecord,
  RankedFounder,
  Startup,
  UserProfile,
} from "@/lib/types";

export interface VerificationBenchmarkDomain {
  startupId: string;
  startupName: string;
  domain: string;
  sector: string;
  stage: string;
  hasMx: boolean;
  mxRecords: string[];
  provider: string;
  hasSpf: boolean;
  hasDmarc: boolean;
  isCatchAllLikely: boolean;
  confidence: string;
  status: string;
  latencyMs: number;
  checkedAt: string;
  notes: string;
}

export interface VerificationBenchmarkReport {
  generatedAt: string;
  methodology: {
    mode: string;
    smtpProbing: boolean;
    emailsSent: number;
    paidApisUsed: number;
    concurrency: number;
    timeoutMs: number;
  };
  summary: {
    totalDomainsChecked: number;
    validMxCount: number;
    validMxPercent: number;
    spfCount: number;
    spfPercent: number;
    dmarcCount: number;
    dmarcPercent: number;
    bothSpfAndDmarcCount: number;
    bothSpfAndDmarcPercent: number;
    highConfidenceCount: number;
    highConfidencePercent: number;
    statusCounts: {
      verified_mx: number;
      risky: number;
      invalid: number;
    };
    providerCounts: Record<string, number>;
    averageLatencyMs: number;
    medianLatencyMs: number;
    p95LatencyMs: number;
    totalElapsedMs: number;
  };
  domains: VerificationBenchmarkDomain[];
}

interface ReachWorkspaceProps {
  startups: Startup[];
  founders: Founder[];
  stats: DatasetStats;
  verificationBenchmark: VerificationBenchmarkReport;
}

const DEFAULT_PROFILE = SAMPLE_PROFILES[0].profile;

export function ReachWorkspace({
  startups,
  founders,
  stats,
  verificationBenchmark,
}: ReachWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("background");
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [outreachRecords, setOutreachRecords] = useState<OutreachRecord[]>([]);
  const [draftsByFounderId, setDraftsByFounderId] = useState<
    Record<string, EmailDraft>
  >({});
  const [settings, setSettings] = useState<OptionalSettings>(
    DEFAULT_OPTIONAL_SETTINGS
  );
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedFounderId, setSelectedFounderId] = useState<string | null>(
    null
  );
  const [hydrated, setHydrated] = useState(false);

  // Hydrate persisted browser state once after mount
  useEffect(() => {
    const storedProfile = loadUserProfile();
    if (storedProfile) setProfile(storedProfile);

    const storedOutreach = loadOutreachRecords();
    if (storedOutreach.length > 0) setOutreachRecords(storedOutreach);

    const storedDrafts = loadDraftsByFounderId();
    if (Object.keys(storedDrafts).length > 0) setDraftsByFounderId(storedDrafts);

    setSettings(loadOptionalSettings());
    const storedTheme = loadTheme();
    setTheme(storedTheme);
    saveTheme(storedTheme);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveUserProfile(profile);
  }, [profile, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveOutreachRecords(outreachRecords);
  }, [outreachRecords, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveDraftsByFounderId(draftsByFounderId);
  }, [draftsByFounderId, hydrated]);

  const handleSaveSettings = (next: OptionalSettings) => {
    setSettings(next);
    saveOptionalSettings(next);
  };

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    saveTheme(next);
  };

  const handleResetWorkspace = () => {
    resetAllWorkspaceStorage();
    setProfile(DEFAULT_PROFILE);
    setOutreachRecords([]);
    setDraftsByFounderId({});
    setSettings(DEFAULT_OPTIONAL_SETTINGS);
    setSelectedFounderId(null);
    setActiveTab("background");
  };

  const rankedFounders = useMemo(
    () => rankFounders(profile, startups, founders),
    [profile, startups, founders]
  );

  const rankedByFounderId = useMemo(
    () => new Map(rankedFounders.map((r) => [r.founder.id, r])),
    [rankedFounders]
  );

  const outreachByFounderId = useMemo(
    () => new Map(outreachRecords.map((r) => [r.founderId, r])),
    [outreachRecords]
  );

  const draftedFounderIds = useMemo(
    () => new Set(Object.keys(draftsByFounderId)),
    [draftsByFounderId]
  );

  const selectedRanked: RankedFounder | null = selectedFounderId
    ? (rankedByFounderId.get(selectedFounderId) ?? null)
    : null;

  void verificationBenchmark;

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        rankedCount={rankedFounders.length}
        outreachCount={outreachRecords.length}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        settings={settings}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6">
        {activeTab === "background" && (
          <BackgroundView
            profile={profile}
            onProfileChange={setProfile}
            onContinueToPeople={() => setActiveTab("people")}
            rankedCount={rankedFounders.length}
            startupCount={stats.startupCount}
            topMatchScore={rankedFounders[0]?.match.score}
            settings={settings}
          />
        )}

        {activeTab === "people" && (
          <PeopleView
            profile={profile}
            startups={startups}
            founders={founders}
            stats={stats}
            outreachByFounderId={outreachByFounderId}
            draftedFounderIds={draftedFounderIds}
            onSelectFounder={(item) => setSelectedFounderId(item.founder.id)}
            onDraftEmail={(item) => setSelectedFounderId(item.founder.id)}
            onEditBackground={() => setActiveTab("background")}
          />
        )}

        {(activeTab === "outreach" || activeTab === "email-lab") && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 text-center">
            <p className="text-[14px] font-medium text-[var(--ink-primary)]">
              Workspace view initializing...
            </p>
          </div>
        )}
      </main>

      <FounderProfileDrawer
        ranked={selectedRanked}
        onClose={() => setSelectedFounderId(null)}
        onWriteEmail={(item) => setSelectedFounderId(item.founder.id)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
        onResetWorkspace={handleResetWorkspace}
      />
    </div>
  );
}
