"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pickInitialTone, runWithConcurrency } from "@/lib/draft-queue";
import { type OptionalSettings, toLlmConfigPayload } from "@/lib/storage";
import type { EmailDraft, RankedFounder, UserProfile } from "@/lib/types";

/**
 * Drafts emails for several founders in the background, a few at a time, using
 * the same endpoint as the draft studio. Survives tab switches (it lives in the
 * workspace), can be cancelled, and waits once if the server rate-limits it.
 */

export interface DraftBatchProgress {
  total: number;
  done: number;
  failed: number;
}

export interface DraftBatchResult {
  drafted: string[];
  failed: string[];
  cancelled: boolean;
}

interface RunOptions {
  items: RankedFounder[];
  profile: UserProfile;
  settings: OptionalSettings;
  onDraft: (draft: EmailDraft) => void;
}

const CONCURRENCY = 3;
const MAX_RETRY_WAIT_MS = 20_000;

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true }
    );
  });
}

async function requestDraft(
  item: RankedFounder,
  profile: UserProfile,
  settings: OptionalSettings,
  signal: AbortSignal
): Promise<EmailDraft> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch("/api/generate-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        profile,
        startup: item.startup,
        founder: item.founder,
        match: item.match,
        tone: pickInitialTone(item.match),
        llmConfig: toLlmConfigPayload(settings),
      }),
    });
    if (response.status === 429 && attempt === 0) {
      const retryAfter = Number(response.headers.get("retry-after")) || 5;
      await wait(Math.min(MAX_RETRY_WAIT_MS, retryAfter * 1000), signal);
      continue;
    }
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      draft?: EmailDraft;
      error?: string;
    };
    if (!response.ok || !data.ok || !data.draft) {
      throw new Error(data.error ?? `Draft failed (HTTP ${response.status}).`);
    }
    return data.draft;
  }
  throw new Error("Too many drafts at once. Try again in a minute.");
}

export function useDraftBatch() {
  const [progress, setProgress] = useState<DraftBatchProgress | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const run = useCallback(
    async ({ items, profile, settings, onDraft }: RunOptions): Promise<DraftBatchResult> => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const { signal } = controller;

      const drafted: string[] = [];
      const failed: string[] = [];
      setProgress({ total: items.length, done: 0, failed: 0 });

      await runWithConcurrency(
        items,
        CONCURRENCY,
        async (item) => {
          try {
            const draft = await requestDraft(item, profile, settings, signal);
            if (signal.aborted) return;
            onDraft(draft);
            drafted.push(item.founder.id);
          } catch {
            if (signal.aborted) return;
            failed.push(item.founder.id);
          }
          setProgress({
            total: items.length,
            done: drafted.length + failed.length,
            failed: failed.length,
          });
        },
        () => signal.aborted
      );

      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setProgress(null);
      }
      return { drafted, failed, cancelled: signal.aborted };
    },
    []
  );

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  return { progress, running: progress !== null, run, cancel };
}
