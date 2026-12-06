"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ToastInput } from "@/components/Toast";
import type { AccountSettings, WorkspaceSnapshot } from "@/lib/account-types";
import { type AccountUser, describeAuthError, getAuthClient } from "@/lib/auth-client";
import {
  loadDraftsByFounderId,
  loadOutreachRecords,
  loadUserProfile,
  type OptionalSettings,
  STORAGE_KEYS,
} from "@/lib/storage";
import type { UserProfile } from "@/lib/types";
import {
  applyOp,
  baselineFrom,
  diffWorkspace,
  fetchWorkspace,
  importWorkspace,
  type SyncBaseline,
  SyncHttpError,
  saveAccountSettings,
  type WorkspaceState,
} from "@/lib/workspace-sync";

/**
 * Account mode for the workspace. With accounts enabled on the server, a signed-in
 * user's profile, drafts, outreach and settings live in Postgres: this hook loads
 * them, moves any guest data from the browser into the account on first sign-in,
 * and saves each change back (debounced, retried, server-confirmed). Signed-out
 * visitors keep the original browser-only behaviour.
 */

export type AccountStatus = "disabled" | "loading" | "guest" | "entering" | "ready";
export type SyncState = "saved" | "saving" | "error";

export interface SettingsSaveOptions {
  clearByokApiKey?: boolean;
  clearSmtpPass?: boolean;
}

interface Options {
  enabled: boolean;
  /** Browser state has been restored, so guest data can be read. */
  hydrated: boolean;
  state: WorkspaceState;
  defaultProfile: UserProfile;
  onSnapshot: (snapshot: WorkspaceSnapshot, settings: OptionalSettings) => void;
  onSignedOut: () => void;
  notify: (toast: ToastInput) => void;
}

const SYNC_DELAY_MS = 700;
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000];

export function toOptionalSettings(settings: AccountSettings): OptionalSettings {
  return {
    llm: { ...settings.llm, byokApiKey: "" },
    smtp: { ...settings.smtp, pass: "" },
    accountSecrets: {
      hasByokApiKey: settings.hasByokApiKey,
      hasSmtpPass: settings.hasSmtpPass,
    },
  };
}

function clearGuestStorage() {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.userProfile);
    window.localStorage.removeItem(STORAGE_KEYS.outreachRecords);
    window.localStorage.removeItem(STORAGE_KEYS.draftsByFounderId);
    window.localStorage.removeItem(STORAGE_KEYS.optionalSettings);
  } catch {
    // Private mode or storage disabled: nothing to clear.
  }
}

export function useAccountWorkspace({
  enabled,
  hydrated,
  state,
  defaultProfile,
  onSnapshot,
  onSignedOut,
  notify,
}: Options) {
  const [status, setStatus] = useState<AccountStatus>(enabled ? "loading" : "disabled");
  const [user, setUser] = useState<AccountUser | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("saved");

  const baselineRef = useRef<SyncBaseline | null>(null);
  const stateRef = useRef(state);
  const flushingRef = useRef(false);
  const retryRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacksRef = useRef({ onSnapshot, onSignedOut, notify, defaultProfile });

  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    callbacksRef.current = { onSnapshot, onSignedOut, notify, defaultProfile };
  }, [onSnapshot, onSignedOut, notify, defaultProfile]);

  const leaveAccount = useCallback((message?: ToastInput) => {
    baselineRef.current = null;
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    clearGuestStorage();
    setUser(null);
    setSyncState("saved");
    setStatus("guest");
    callbacksRef.current.onSignedOut();
    if (message) callbacksRef.current.notify(message);
  }, []);

  const applySnapshot = useCallback((snapshot: WorkspaceSnapshot) => {
    baselineRef.current = baselineFrom(snapshot);
    callbacksRef.current.onSnapshot(snapshot, toOptionalSettings(snapshot.settings));
  }, []);

  const enterAccount = useCallback(
    async (account: AccountUser) => {
      setStatus("entering");
      setUser(account);
      try {
        // Move guest work from this browser into the account (account data wins).
        const storedProfile = loadUserProfile();
        const drafts = loadDraftsByFounderId();
        const outreach = loadOutreachRecords();
        const customProfile =
          storedProfile &&
          JSON.stringify(storedProfile) !== JSON.stringify(callbacksRef.current.defaultProfile)
            ? storedProfile
            : null;
        let imported = { profile: false, drafts: 0, outreach: 0 };
        if (customProfile || Object.keys(drafts).length > 0 || outreach.length > 0) {
          imported = await importWorkspace({ profile: customProfile, drafts, outreach });
        }
        clearGuestStorage();

        const snapshot = await fetchWorkspace();
        applySnapshot(snapshot);
        setSyncState("saved");
        setStatus("ready");

        const moved = imported.drafts + imported.outreach;
        if (imported.profile || moved > 0) {
          callbacksRef.current.notify({
            variant: "success",
            title: "Workspace saved to your account",
            description:
              moved > 0
                ? `Moved ${moved} item${moved === 1 ? "" : "s"} from this browser into ${account.email}.`
                : `Your profile is now saved to ${account.email}.`,
          });
        }
      } catch (error) {
        if (error instanceof SyncHttpError && error.status === 401) {
          leaveAccount();
          return;
        }
        setStatus("guest");
        setUser(null);
        callbacksRef.current.notify({
          variant: "error",
          title: "Couldn't load your account",
          description:
            error instanceof Error ? error.message : "Check your connection and try again.",
        });
      }
    },
    [applySnapshot, leaveAccount]
  );

  const refreshSession = useCallback(async () => {
    if (!enabled) return;
    try {
      const { data } = await getAuthClient().getSession();
      if (data?.user) {
        await enterAccount({
          id: data.user.id,
          email: data.user.email,
          name: data.user.name,
          emailVerified: data.user.emailVerified,
        });
      } else {
        setStatus("guest");
      }
    } catch {
      setStatus("guest");
    }
  }, [enabled, enterAccount]);

  // Check for an existing session once the browser state is restored.
  useEffect(() => {
    if (!enabled || !hydrated) return;
    void refreshSession();
  }, [enabled, hydrated, refreshSession]);

  // ---- Saving changes -----------------------------------------------------

  const flush = useCallback(async (): Promise<void> => {
    const baseline = baselineRef.current;
    if (!baseline || flushingRef.current) return;
    flushingRef.current = true;
    try {
      let ops = diffWorkspace(baseline, stateRef.current);
      while (ops.length > 0) {
        for (const op of ops) await applyOp(op, baseline);
        ops = diffWorkspace(baseline, stateRef.current);
      }
      retryRef.current = 0;
      setSyncState("saved");
    } catch (error) {
      if (error instanceof SyncHttpError && error.status === 401) {
        leaveAccount({
          variant: "error",
          title: "You were signed out",
          description: "Sign in again to keep saving to your account.",
        });
        return;
      }
      if (error instanceof SyncHttpError && error.status === 409) {
        // The server disagrees (for example a limit or duplicate): take its copy.
        try {
          applySnapshot(await fetchWorkspace());
        } catch {
          // Fall through to the retry below.
        }
        callbacksRef.current.notify({ variant: "error", title: "Not saved", description: error.message });
        setSyncState("saved");
        return;
      }
      setSyncState("error");
      const delay = RETRY_DELAYS_MS[Math.min(retryRef.current, RETRY_DELAYS_MS.length - 1)];
      retryRef.current += 1;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => void flush(), delay);
    } finally {
      flushingRef.current = false;
    }
  }, [applySnapshot, leaveAccount]);

  useEffect(() => {
    if (status !== "ready" || !baselineRef.current) return;
    if (diffWorkspace(baselineRef.current, state).length === 0) return;
    setSyncState("saving");
    const timer = setTimeout(() => void flush(), SYNC_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state, status, flush]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (status !== "ready" || syncState === "saved") return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [status, syncState]);

  useEffect(
    () => () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    },
    []
  );

  // ---- Account actions ----------------------------------------------------

  const signOut = useCallback(async () => {
    try {
      await flush();
    } catch {
      // Best effort: do not block signing out.
    }
    await getAuthClient().signOut();
    leaveAccount({ variant: "info", title: "Signed out", description: "This browser is back in guest mode." });
  }, [flush, leaveAccount]);

  const deleteAccount = useCallback(
    async (password: string): Promise<string | null> => {
      const { error } = await getAuthClient().deleteUser({ password });
      if (error) return describeAuthError(error);
      leaveAccount({
        variant: "info",
        title: "Account deleted",
        description: "Your profile, drafts, outreach and settings were removed.",
      });
      return null;
    },
    [leaveAccount]
  );

  const saveSettings = useCallback(
    async (next: OptionalSettings, options: SettingsSaveOptions = {}): Promise<OptionalSettings> => {
      const byokKey = next.llm.byokApiKey.trim();
      const smtpPass = next.smtp.pass;
      const saved = await saveAccountSettings({
        llm: {
          provider: next.llm.provider,
          ollamaBaseUrl: next.llm.ollamaBaseUrl,
          ollamaModel: next.llm.ollamaModel,
          byokBaseUrl: next.llm.byokBaseUrl,
          byokModel: next.llm.byokModel,
        },
        smtp: {
          enabled: next.smtp.enabled,
          host: next.smtp.host,
          port: next.smtp.port,
          secure: next.smtp.secure,
          user: next.smtp.user,
          from: next.smtp.from,
        },
        byokApiKey: options.clearByokApiKey ? null : byokKey || undefined,
        smtpPass: options.clearSmtpPass ? null : smtpPass || undefined,
      });
      return toOptionalSettings(saved);
    },
    []
  );

  return {
    status,
    user,
    syncState,
    signedIn: status === "ready",
    refreshSession,
    signOut,
    deleteAccount,
    saveSettings,
  };
}
