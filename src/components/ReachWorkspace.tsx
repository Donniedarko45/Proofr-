"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { AuthDialog } from "@/components/AuthDialog";
import { BackgroundView } from "@/components/BackgroundView";
import { EmailLabView } from "@/components/EmailLabView";
import { EmailStudioModal, type ReviewQueueControls } from "@/components/EmailStudioModal";
import { FounderProfileDrawer } from "@/components/FounderProfileDrawer";
import { type ActiveTab, Navbar } from "@/components/Navbar";
import { OutreachView } from "@/components/OutreachView";
import { PeopleView } from "@/components/PeopleView";
import { SettingsModal } from "@/components/SettingsModal";
import { SignalField } from "@/components/SignalField";
import {
  type ToastInput,
  type ToastItem,
  ToastStack,
} from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { FloatingBar } from "@/components/ui/floating-bar";
import { type SettingsSaveOptions, useAccountWorkspace } from "@/components/useAccountWorkspace";
import { useDraftBatch } from "@/components/useDraftBatch";
import type { WorkspaceSnapshot } from "@/lib/account-types";
import type { DatasetStats } from "@/lib/data-loader";
import { inRankOrder, pendingReviewIds } from "@/lib/draft-queue";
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
  /** The server has a database, so visitors can sign in and save to an account. */
  accountsEnabled?: boolean;
}

const DEFAULT_PROFILE = SAMPLE_PROFILES[0].profile;

interface ReviewQueueState {
  ids: string[];
  index: number;
  approvedIds: string[];
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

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
  accountsEnabled = false,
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
  const [authOpen, setAuthOpen] = useState(false);

  const [drawerFounderId, setDrawerFounderId] = useState<string | null>(null);
  const [studioFounderId, setStudioFounderId] = useState<string | null>(null);
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const batch = useDraftBatch();

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const toastDurationsRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = toastTimersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      toastTimersRef.current.delete(id);
    }
    toastDurationsRef.current.delete(id);
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, exiting: true } : t))
    );
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 190);
  }, []);

  const scheduleToastDismiss = useCallback(
    (id: string, durationMs: number) => {
      const existing = toastTimersRef.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const pauseToast = useCallback((id: string) => {
    const existing = toastTimersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const resumeToast = useCallback(
    (id: string) => {
      const duration = toastDurationsRef.current.get(id);
      if (duration) {
        scheduleToastDismiss(id, Math.max(2500, Math.round(duration * 0.6)));
      }
    },
    [scheduleToastDismiss]
  );

  const showToast = useCallback(
    (input: ToastInput) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const variant = input.variant ?? "info";
      // Errors and toasts with an action stay longer, so there is time to act.
      const durationMs =
        input.durationMs ?? (variant === "error" ? 7500 : input.action ? 8000 : 5200);
      const item: ToastItem = {
        id,
        title: input.title,
        description: input.description,
        variant,
        action: input.action,
        durationMs,
      };
      setToasts((prev) => [...prev.slice(-2), item]);
      toastDurationsRef.current.set(id, durationMs);
      scheduleToastDismiss(id, durationMs);
    },
    [scheduleToastDismiss]
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  // Hydrate persisted browser state once after mount
  useEffect(() => {
    const storedProfile = loadUserProfile();
    if (storedProfile) setProfile(storedProfile);

    const storedOutreach = loadOutreachRecords();
    if (storedOutreach.length > 0) setOutreachRecords(storedOutreach);

    const storedDrafts = loadDraftsByFounderId();
    if (Object.keys(storedDrafts).length > 0) setDraftsByFounderId(storedDrafts);

    setSettings(loadOptionalSettings());
    const resolvedTheme = loadTheme();
    setTheme(resolvedTheme);
    if (resolvedTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    setHydrated(true);
  }, []);

  // ---- Account mode: signed-in users save to the server instead of this browser
  const workspaceState = useMemo(
    () => ({ profile, drafts: draftsByFounderId, outreach: outreachRecords }),
    [profile, draftsByFounderId, outreachRecords]
  );

  const handleSnapshot = useCallback(
    (snapshot: WorkspaceSnapshot, nextSettings: OptionalSettings) => {
      if (snapshot.profile) setProfile(snapshot.profile);
      setDraftsByFounderId(snapshot.drafts);
      setOutreachRecords(snapshot.outreach);
      setSettings(nextSettings);
    },
    []
  );

  const handleSignedOut = useCallback(() => {
    setProfile(DEFAULT_PROFILE);
    setOutreachRecords([]);
    setDraftsByFounderId({});
    setSettings(DEFAULT_OPTIONAL_SETTINGS);
    setDrawerFounderId(null);
    setStudioFounderId(null);
    setReviewQueue(null);
    batch.cancel();
  }, [batch.cancel]);

  const account = useAccountWorkspace({
    enabled: accountsEnabled,
    hydrated,
    state: workspaceState,
    defaultProfile: DEFAULT_PROFILE,
    onSnapshot: handleSnapshot,
    onSignedOut: handleSignedOut,
    notify: showToast,
  });

  // Guests keep their workspace in this browser; signed-in users never write it here.
  const persistLocally =
    hydrated && account.status !== "ready" && account.status !== "entering";

  useEffect(() => {
    if (!persistLocally) return;
    saveUserProfile(profile);
  }, [profile, persistLocally]);

  useEffect(() => {
    if (!persistLocally) return;
    saveOutreachRecords(outreachRecords);
  }, [outreachRecords, persistLocally]);

  useEffect(() => {
    if (!persistLocally) return;
    saveDraftsByFounderId(draftsByFounderId);
  }, [draftsByFounderId, persistLocally]);

  const handleSaveSettings = async (
    next: OptionalSettings,
    options?: SettingsSaveOptions
  ): Promise<{ ok: boolean; error?: string }> => {
    if (account.signedIn) {
      try {
        setSettings(await account.saveSettings(next, options));
        showToast({
          variant: "success",
          title: "Settings saved",
          description: "Saved to your account. Keys are stored encrypted.",
        });
        return { ok: true };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Please try again.";
        showToast({
          variant: "error",
          title: "Settings not saved",
          description: message,
        });
        return { ok: false, error: message };
      }
    }
    setSettings(next);
    saveOptionalSettings(next);
    showToast({
      variant: "success",
      title: "Settings saved",
      description: "Optional model and SMTP preferences updated locally.",
    });
    return { ok: true };
  };

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    saveTheme(next);
  };

  const handleResetWorkspace = () => {
    if (!account.signedIn) {
      resetAllWorkspaceStorage();
      setSettings(DEFAULT_OPTIONAL_SETTINGS);
    }
    // Signed in, the cleared drafts and outreach sync to the account; settings stay.
    setProfile(DEFAULT_PROFILE);
    setOutreachRecords([]);
    setDraftsByFounderId({});
    setDrawerFounderId(null);
    setStudioFounderId(null);
    setReviewQueue(null);
    batch.cancel();
    setActiveTab("background");
    showToast({
      variant: "info",
      title: "Workspace reset",
      description: "Restored default demo persona and cleared local drafts.",
    });
  };

  const rankedFounders = useMemo(
    () => rankFounders(profile, startups, founders),
    [profile, startups, founders]
  );

  const rankedByFounderId = useMemo(
    () => new Map(rankedFounders.map((r) => [r.founder.id, r])),
    [rankedFounders]
  );

  const founderNameById = useMemo(
    () => new Map(founders.map((f) => [f.id, f.name])),
    [founders]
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
    (draft: EmailDraft, trackAsDraft = true, options: { notify?: boolean } = {}) => {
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

      if (options.notify === false) return;
      const founderName = founderNameById.get(draft.founderId) ?? "founder";
      showToast({
        variant: "success",
        title: "Draft saved",
        description: `Tracked for ${founderName} in Outreach.`,
      });
    },
    [founderNameById, showToast]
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

      showToast({
        variant: "success",
        title: "Test email sent",
        description: `Delivered safely to ${sentTo} via ${mode === "ethereal" ? "Ethereal" : "SMTP"}.`,
        action: previewUrl
          ? { label: "Open rendered preview", href: previewUrl }
          : undefined,
      });
    },
    [showToast]
  );

  const outreachRecordsRef = useRef<OutreachRecord[]>(outreachRecords);
  useEffect(() => {
    outreachRecordsRef.current = outreachRecords;
  }, [outreachRecords]);

  const handleUpdateOutreachRecord = useCallback(
    (recordId: string, updater: (record: OutreachRecord) => OutreachRecord) => {
      const current = outreachRecordsRef.current.find((r) => r.id === recordId);
      if (current) {
        const previewNext = updater(current);
        if (previewNext.status !== current.status && previewNext.status === "replied") {
          const name = founderNameById.get(current.founderId) ?? "Contact";
          showToast({
            variant: "success",
            title: "Marked as Replied",
            description: `${name} moved to Replied.`,
          });
        } else if (
          previewNext.followUpDate &&
          previewNext.followUpDate !== current.followUpDate
        ) {
          showToast({
            variant: "info",
            title: "Follow-up scheduled",
            description: `Reminder set for ${previewNext.followUpDate}.`,
          });
        }
      }

      setOutreachRecords((prev) =>
        prev.map((rec) => (rec.id === recordId ? updater(rec) : rec))
      );
    },
    [founderNameById, showToast]
  );

  const openStudio = (founderId: string) => {
    setDrawerFounderId(null);
    setReviewQueue(null);
    setStudioFounderId(founderId);
  };

  const closeStudio = () => {
    setStudioFounderId(null);
    setReviewQueue(null);
  };

  // ---- Batch drafting and the review queue ---------------------------------
  const pendingReview = useMemo(
    () => pendingReviewIds(rankedFounders, draftsByFounderId, outreachByFounderId),
    [rankedFounders, draftsByFounderId, outreachByFounderId]
  );

  const openReviewQueue = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setDrawerFounderId(null);
    setReviewQueue({ ids, index: 0, approvedIds: [] });
    setStudioFounderId(ids[0]);
  }, []);

  const finishReview = (queue: ReviewQueueState) => {
    setReviewQueue(null);
    setStudioFounderId(null);
    const approved = queue.approvedIds.length;
    const left = queue.ids.length - approved;
    showToast({
      variant: approved > 0 ? "success" : "info",
      title: approved > 0 ? `${plural(approved, "email")} approved` : "Review finished",
      description:
        left > 0
          ? `${approved > 0 ? "Added to Outreach. " : ""}${plural(left, "draft")} left to review from People.`
          : "Every draft is now tracked in Outreach.",
      action:
        approved > 0
          ? { label: "Open Outreach", onClick: () => setActiveTab("outreach") }
          : undefined,
    });
  };

  const moveReview = (queue: ReviewQueueState, nextIndex: number) => {
    if (nextIndex >= queue.ids.length) {
      finishReview(queue);
      return;
    }
    setReviewQueue({ ...queue, index: nextIndex });
    setStudioFounderId(queue.ids[nextIndex]);
  };

  const queueControls: ReviewQueueControls | undefined = reviewQueue
    ? {
        ids: reviewQueue.ids,
        index: reviewQueue.index,
        approvedIds: reviewQueue.approvedIds,
        onApprove: (draft) => {
          handleSaveDraft(draft, true, { notify: false });
          const approvedIds = reviewQueue.approvedIds.includes(draft.founderId)
            ? reviewQueue.approvedIds
            : [...reviewQueue.approvedIds, draft.founderId];
          moveReview({ ...reviewQueue, approvedIds }, reviewQueue.index + 1);
        },
        onSkip: (draft) => {
          handleSaveDraft(draft, false);
          moveReview(reviewQueue, reviewQueue.index + 1);
        },
        onPrevious: (draft) => {
          handleSaveDraft(draft, false);
          moveReview(reviewQueue, Math.max(0, reviewQueue.index - 1));
        },
        onDiscard: () => {
          const founderId = reviewQueue.ids[reviewQueue.index];
          setDraftsByFounderId((prev) => {
            const next = { ...prev };
            delete next[founderId];
            return next;
          });
          const next: ReviewQueueState = {
            ids: reviewQueue.ids.filter((id) => id !== founderId),
            index: reviewQueue.index,
            approvedIds: reviewQueue.approvedIds.filter((id) => id !== founderId),
          };
          moveReview(next, reviewQueue.index);
        },
      }
    : undefined;

  const anyOverlayOpen = Boolean(
    drawerFounderId || studioFounderId || settingsOpen || authOpen
  );
  const overlayOpenRef = useRef(anyOverlayOpen);
  useEffect(() => {
    overlayOpenRef.current = anyOverlayOpen;
  }, [anyOverlayOpen]);

  const handleDraftSelected = async (founderIds: string[]) => {
    const ordered = inRankOrder(founderIds, rankedFounders);
    const toDraft = ordered
      .filter((id) => !draftsByFounderId[id])
      .map((id) => rankedByFounderId.get(id))
      .filter((item): item is RankedFounder => Boolean(item));
    // Founders already approved into Outreach don't need another review, unless
    // they are all that was selected.
    const notTracked = ordered.filter((id) => !outreachByFounderId.has(id));
    const reviewIds = notTracked.length > 0 ? notTracked : ordered;

    if (toDraft.length === 0) {
      openReviewQueue(reviewIds);
      return;
    }

    const result = await batch.run({
      items: toDraft,
      profile,
      settings,
      onDraft: (draft) =>
        setDraftsByFounderId((prev) => ({ ...prev, [draft.founderId]: draft })),
    });

    if (result.cancelled) {
      if (result.drafted.length > 0) {
        showToast({
          variant: "info",
          title: "Drafting stopped",
          description: `${result.drafted.length} of ${toDraft.length} drafted. They wait under Review drafts in People.`,
        });
      }
      return;
    }

    const failed = new Set(result.failed);
    const queueIds = reviewIds.filter((id) => !failed.has(id));
    if (failed.size > 0) {
      showToast({
        variant: "error",
        title: `${plural(failed.size, "draft")} failed`,
        description: "Open those founders from People to try again.",
      });
    }
    if (queueIds.length === 0) return;
    if (overlayOpenRef.current) {
      showToast({
        variant: "success",
        title: `${plural(queueIds.length, "draft")} ready to review`,
        action: { label: "Review now", onClick: () => openReviewQueue(queueIds) },
      });
      return;
    }
    openReviewQueue(queueIds);
  };

  return (
    <div data-signal-canvas className="min-h-screen bg-canvas text-foreground">
      <SignalField />

      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-[var(--shadow-elevated)] focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>

      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        rankedCount={rankedFounders.length}
        outreachCount={outreachRecords.length}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        settings={settings}
        onOpenSettings={() => setSettingsOpen(true)}
        accountSlot={
          <AccountMenu
            status={account.status}
            user={account.user}
            syncState={account.syncState}
            onSignIn={() => setAuthOpen(true)}
            onSignOut={account.signOut}
            onDeleteAccount={account.deleteAccount}
          />
        }
      />

      <main
        id="main"
        tabIndex={-1}
        className="relative mx-auto w-full max-w-[1280px] px-4 py-6 pb-24 outline-none sm:px-6 md:pb-10 lg:px-8"
      >
        {activeTab === "background" && (
          <BackgroundView
            profile={profile}
            onProfileChange={setProfile}
            onContinueToPeople={() => setActiveTab("people")}
            rankedCount={rankedFounders.length}
            startupCount={stats.startupCount}
            topMatchScore={rankedFounders[0]?.match.score}
            topMatches={rankedFounders.slice(0, 3)}
            onSelectTopMatch={(item) => setDrawerFounderId(item.founder.id)}
            settings={settings}
            onNotify={showToast}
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
            keyboardDisabled={anyOverlayOpen}
            pendingReviewCount={pendingReview.length}
            onReviewPending={() => openReviewQueue(pendingReview)}
            onDraftSelected={(ids) => void handleDraftSelected(ids)}
            batchRunning={batch.running}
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
        onClose={closeStudio}
        onSaveDraft={handleSaveDraft}
        onTestSent={handleTestSent}
        onNotify={showToast}
        queue={queueControls}
      />

      {batch.progress && (
        <FloatingBar role="status" aria-live="polite" aria-label="Drafting emails">
          <Loader2 className="size-4 shrink-0 animate-spin text-brand" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">
              Drafting emails{" "}
              <span className="tabular-data text-secondary-fg">
                {batch.progress.done} of {batch.progress.total}
              </span>
            </p>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full w-full origin-left rounded-full bg-brand transition-transform duration-300 ease-out"
                style={{
                  transform: `scaleX(${batch.progress.done / Math.max(1, batch.progress.total)})`,
                }}
              />
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={batch.cancel}>
            Stop
          </Button>
        </FloatingBar>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        signedIn={account.signedIn}
        onSaveSettings={handleSaveSettings}
        onResetWorkspace={handleResetWorkspace}
      />

      {accountsEnabled && (
        <AuthDialog
          open={authOpen}
          onClose={() => setAuthOpen(false)}
          onSignedIn={() => void account.refreshSession()}
        />
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        onPause={pauseToast}
        onResume={resumeToast}
      />
    </div>
  );
}
