"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BackgroundView } from "@/components/BackgroundView";
import { EmailLabView } from "@/components/EmailLabView";
import { EmailStudioModal } from "@/components/EmailStudioModal";
import { FounderProfileDrawer } from "@/components/FounderProfileDrawer";
import { type ActiveTab, Navbar } from "@/components/Navbar";
import { OutreachView } from "@/components/OutreachView";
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

function defaultFollowUpIso(daysFromNow = 7): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  return date.toISOString().slice(0, 10);
}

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

  const [drawerFounderId, setDrawerFounderId] = useState<string | null>(null);
  const [studioFounderId, setStudioFounderId] = useState<string | null>(null);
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
    setDrawerFounderId(null);
    setStudioFounderId(null);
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

  const knownFounderEmails = useMemo(
    () => founders.map((f) => f.inferredEmail),
    [founders]
  );

  const drawerRanked: RankedFounder | null = drawerFounderId
    ? (rankedByFounderId.get(drawerFounderId) ?? null)
    : null;

  const studioRanked: RankedFounder | null = studioFounderId
    ? (rankedByFounderId.get(studioFounderId) ?? null)
    : null;

  const handleSaveDraft = useCallback(
    (draft: EmailDraft, trackAsDraft = true) => {
      setDraftsByFounderId((prev) => ({
        ...prev,
        [draft.founderId]: draft,
      }));

      if (!trackAsDraft) return;

      setOutreachRecords((prev) => {
        const existingIdx = prev.findIndex(
          (r) => r.founderId === draft.founderId
        );
        const now = new Date().toISOString();

        if (existingIdx !== -1) {
          const updated = [...prev];
          const cur = updated[existingIdx];
          updated[existingIdx] = {
            ...cur,
            draftId: draft.id,
            subject: draft.subject,
            body: draft.body,
          };
          return updated;
        }

        const newRecord: OutreachRecord = {
          id: `outreach-${draft.founderId}-${Date.now()}`,
          founderId: draft.founderId,
          startupId: draft.startupId,
          draftId: draft.id,
          subject: draft.subject,
          body: draft.body,
          status: "drafted",
          notes: "",
          history: [
            {
              status: "drafted",
              timestamp: now,
              note: "Saved grounded email draft",
            },
          ],
        };
        return [newRecord, ...prev];
      });
    },
    []
  );

  const handleTestSent = useCallback(
    ({
      draft,
      sentTo,
      sentAt,
      previewUrl,
      mode,
    }: {
      draft: EmailDraft;
      sentTo: string;
      sentAt: string;
      previewUrl?: string;
      mode: "ethereal" | "smtp";
    }) => {
      setDraftsByFounderId((prev) => ({
        ...prev,
        [draft.founderId]: draft,
      }));

      setOutreachRecords((prev) => {
        const existingIdx = prev.findIndex(
          (r) => r.founderId === draft.founderId
        );
        const historyEntry = {
          status: "test_sent" as const,
          timestamp: sentAt,
          note: `Safe test email delivered to ${sentTo} via ${mode === "ethereal" ? "Ethereal preview inbox" : "personal SMTP"}`,
        };

        if (existingIdx !== -1) {
          const updated = [...prev];
          const cur = updated[existingIdx];
          updated[existingIdx] = {
            ...cur,
            draftId: draft.id,
            subject: draft.subject,
            body: draft.body,
            status:
              cur.status === "replied" || cur.status === "interviewing"
                ? cur.status
                : "test_sent",
            testRecipientEmail: sentTo,
            previewUrl: previewUrl ?? cur.previewUrl,
            sentAt,
            followUpDate: cur.followUpDate ?? defaultFollowUpIso(7),
            history: [...cur.history, historyEntry],
          };
          return updated;
        }

        const created: OutreachRecord = {
          id: `outreach-${draft.founderId}-${Date.now()}`,
          founderId: draft.founderId,
          startupId: draft.startupId,
          draftId: draft.id,
          subject: draft.subject,
          body: draft.body,
          status: "test_sent",
          testRecipientEmail: sentTo,
          previewUrl,
          sentAt,
          followUpDate: defaultFollowUpIso(7),
          notes: "",
          history: [historyEntry],
        };
        return [created, ...prev];
      });
    },
    []
  );

  const handleUpdateOutreachRecord = useCallback(
    (recordId: string, updater: (record: OutreachRecord) => OutreachRecord) => {
      setOutreachRecords((prev) =>
        prev.map((rec) => (rec.id === recordId ? updater(rec) : rec))
      );
    },
    []
  );

  const openStudio = (founderId: string) => {
    setDrawerFounderId(null);
    setStudioFounderId(founderId);
  };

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
            onSelectFounder={(item) => setDrawerFounderId(item.founder.id)}
            onDraftEmail={(item) => openStudio(item.founder.id)}
            onEditBackground={() => setActiveTab("background")}
          />
        )}

        {activeTab === "outreach" && (
          <OutreachView
            records={outreachRecords}
            startups={startups}
            founders={founders}
            onUpdateRecord={handleUpdateOutreachRecord}
            onOpenStudioForFounder={(founderId) => openStudio(founderId)}
            onGoToPeople={() => setActiveTab("people")}
          />
        )}

        {activeTab === "email-lab" && (
          <EmailLabView
            startups={startups}
            founders={founders}
            benchmark={verificationBenchmark}
          />
        )}
      </main>

      <FounderProfileDrawer
        ranked={drawerRanked}
        onClose={() => setDrawerFounderId(null)}
        onWriteEmail={(item) => openStudio(item.founder.id)}
      />

      <EmailStudioModal
        ranked={studioRanked}
        profile={profile}
        existingDraft={
          studioRanked ? draftsByFounderId[studioRanked.founder.id] : undefined
        }
        knownFounderEmails={knownFounderEmails}
        settings={settings}
        onClose={() => setStudioFounderId(null)}
        onSaveDraft={handleSaveDraft}
        onTestSent={handleTestSent}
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
