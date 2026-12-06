import type { AccountSettingsUpdate, WorkspaceImport, WorkspaceSnapshot } from "./account-types";
import type { EmailDraft, OutreachRecord, UserProfile } from "./types";

/** Browser-side client for the /api/me routes, plus the diffing used to sync changes. */

export class SyncHttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "SyncHttpError";
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: init?.body ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
  });
  let data: (T & { ok?: boolean; error?: string }) | null = null;
  try {
    data = (await response.json()) as T & { ok?: boolean; error?: string };
  } catch {
    data = null;
  }
  if (!response.ok || !data || data.ok === false) {
    throw new SyncHttpError(response.status, data?.error ?? `Request failed (${response.status}).`);
  }
  return data;
}

export function fetchWorkspace() {
  return call<{ workspace: WorkspaceSnapshot }>("/api/me/workspace").then((d) => d.workspace);
}

export function importWorkspace(input: WorkspaceImport) {
  return call<{ imported: { profile: boolean; drafts: number; outreach: number } }>(
    "/api/me/import",
    { method: "POST", body: JSON.stringify(input) }
  ).then((d) => d.imported);
}

export function saveAccountSettings(update: AccountSettingsUpdate) {
  return call<{ settings: WorkspaceSnapshot["settings"] }>("/api/me/settings", {
    method: "PUT",
    body: JSON.stringify(update),
  }).then((d) => d.settings);
}

// ---------------------------------------------------------------------------
// Change tracking: compare what the server last confirmed with the current
// state, and turn the difference into PUT / DELETE calls.
// ---------------------------------------------------------------------------

export interface SyncBaseline {
  profile: string | null;
  drafts: Map<string, string>;
  outreach: Map<string, string>;
}

export interface WorkspaceState {
  profile: UserProfile;
  drafts: Record<string, EmailDraft>;
  outreach: OutreachRecord[];
}

export type SyncOp =
  | { kind: "profile"; json: string }
  | { kind: "draft-put"; key: string; json: string }
  | { kind: "draft-delete"; key: string }
  | { kind: "outreach-put"; key: string; json: string }
  | { kind: "outreach-delete"; key: string };

export function baselineFrom(state: {
  profile: UserProfile | null;
  drafts: Record<string, EmailDraft>;
  outreach: OutreachRecord[];
}): SyncBaseline {
  return {
    profile: state.profile ? JSON.stringify(state.profile) : null,
    drafts: new Map(Object.entries(state.drafts).map(([k, v]) => [k, JSON.stringify(v)])),
    outreach: new Map(state.outreach.map((r) => [r.id, JSON.stringify(r)])),
  };
}

export function diffWorkspace(baseline: SyncBaseline, state: WorkspaceState): SyncOp[] {
  const ops: SyncOp[] = [];

  const profileJson = JSON.stringify(state.profile);
  if (profileJson !== baseline.profile) ops.push({ kind: "profile", json: profileJson });

  for (const [key, draft] of Object.entries(state.drafts)) {
    const json = JSON.stringify(draft);
    if (baseline.drafts.get(key) !== json) ops.push({ kind: "draft-put", key, json });
  }
  for (const key of baseline.drafts.keys()) {
    if (!(key in state.drafts)) ops.push({ kind: "draft-delete", key });
  }

  const currentIds = new Set<string>();
  for (const record of state.outreach) {
    currentIds.add(record.id);
    const json = JSON.stringify(record);
    if (baseline.outreach.get(record.id) !== json) {
      ops.push({ kind: "outreach-put", key: record.id, json });
    }
  }
  // Deletes first, so a replaced record for the same founder never clashes.
  const deletes: SyncOp[] = [];
  for (const key of baseline.outreach.keys()) {
    if (!currentIds.has(key)) deletes.push({ kind: "outreach-delete", key });
  }

  return [...deletes, ...ops];
}

/** Send one change and record it in the baseline once the server confirms it. */
export async function applyOp(op: SyncOp, baseline: SyncBaseline): Promise<void> {
  switch (op.kind) {
    case "profile":
      await call("/api/me/profile", { method: "PUT", body: op.json });
      baseline.profile = op.json;
      return;
    case "draft-put":
      await call(`/api/me/drafts/${encodeURIComponent(op.key)}`, { method: "PUT", body: op.json });
      baseline.drafts.set(op.key, op.json);
      return;
    case "draft-delete":
      await call(`/api/me/drafts/${encodeURIComponent(op.key)}`, { method: "DELETE" });
      baseline.drafts.delete(op.key);
      return;
    case "outreach-put":
      await call(`/api/me/outreach/${encodeURIComponent(op.key)}`, { method: "PUT", body: op.json });
      baseline.outreach.set(op.key, op.json);
      return;
    case "outreach-delete":
      await call(`/api/me/outreach/${encodeURIComponent(op.key)}`, { method: "DELETE" });
      baseline.outreach.delete(op.key);
      return;
  }
}
