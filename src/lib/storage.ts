import {
  type EmailDraft,
  EmailDraftSchema,
  type Founder,
  type OutreachRecord,
  OutreachRecordSchema,
  type Startup,
  type UserProfile,
  UserProfileSchema,
} from "./types";

// ---------------------------------------------------------------------------
// Storage Keys & Optional Local Settings (Strictly Browser-Side)
// ---------------------------------------------------------------------------

export const STORAGE_KEYS = {
  userProfile: "reach_user_profile_v1",
  outreachRecords: "reach_outreach_records_v1",
  draftsByFounderId: "reach_drafts_by_founder_v1",
  optionalSettings: "reach_optional_settings_v1",
  theme: "reach_theme",
} as const;

export type ThemeMode = "light" | "dark";

export interface OptionalLlmSettings {
  provider: "none" | "ollama" | "byok";
  ollamaBaseUrl: string;
  ollamaModel: string;
  byokBaseUrl: string;
  byokApiKey: string;
  byokModel: string;
}

export interface OptionalSmtpSettings {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface OptionalSettings {
  llm: OptionalLlmSettings;
  smtp: OptionalSmtpSettings;
  /** Signed-in only: secrets are stored encrypted on the server and never sent back. */
  accountSecrets?: {
    hasByokApiKey: boolean;
    hasSmtpPass: boolean;
  };
}

export const DEFAULT_OPTIONAL_SETTINGS: OptionalSettings = {
  llm: {
    provider: "none",
    ollamaBaseUrl: "http://localhost:11434",
    ollamaModel: "llama3.2",
    byokBaseUrl: "https://api.groq.com/openai/v1",
    byokApiKey: "",
    byokModel: "llama-3.3-70b-versatile",
  },
  smtp: {
    enabled: false,
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    user: "",
    pass: "",
    from: "",
  },
};

export interface LlmConfigPayload {
  provider: "none" | "ollama" | "byok";
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

export interface SmtpConfigPayload {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from?: string;
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readJson<T>(key: string): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode failures cleanly
  }
}

// ---------------------------------------------------------------------------
// Load / Save Helpers
// ---------------------------------------------------------------------------

export function loadUserProfile(): UserProfile | null {
  const raw = readJson<unknown>(STORAGE_KEYS.userProfile);
  if (!raw) return null;
  const parsed = UserProfileSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function saveUserProfile(profile: UserProfile | null): void {
  if (!isBrowser()) return;
  if (!profile) {
    window.localStorage.removeItem(STORAGE_KEYS.userProfile);
    return;
  }
  writeJson(STORAGE_KEYS.userProfile, profile);
}

export function loadOutreachRecords(): OutreachRecord[] {
  const raw = readJson<unknown>(STORAGE_KEYS.outreachRecords);
  if (!Array.isArray(raw)) return [];
  const valid: OutreachRecord[] = [];
  for (const item of raw) {
    const parsed = OutreachRecordSchema.safeParse(item);
    if (parsed.success) valid.push(parsed.data);
  }
  return valid;
}

export function saveOutreachRecords(records: OutreachRecord[]): void {
  writeJson(STORAGE_KEYS.outreachRecords, records);
}

export function loadDraftsByFounderId(): Record<string, EmailDraft> {
  const raw = readJson<unknown>(STORAGE_KEYS.draftsByFounderId);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, EmailDraft> = {};
  for (const [founderId, value] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = EmailDraftSchema.safeParse(value);
    if (parsed.success) {
      result[founderId] = parsed.data;
    }
  }
  return result;
}

export function saveDraftsByFounderId(drafts: Record<string, EmailDraft>): void {
  writeJson(STORAGE_KEYS.draftsByFounderId, drafts);
}

export function loadOptionalSettings(): OptionalSettings {
  const raw = readJson<Partial<OptionalSettings>>(STORAGE_KEYS.optionalSettings);
  if (!raw || typeof raw !== "object") return DEFAULT_OPTIONAL_SETTINGS;
  return {
    llm: {
      ...DEFAULT_OPTIONAL_SETTINGS.llm,
      ...(raw.llm ?? {}),
    },
    smtp: {
      ...DEFAULT_OPTIONAL_SETTINGS.smtp,
      ...(raw.smtp ?? {}),
    },
  };
}

export function saveOptionalSettings(settings: OptionalSettings): void {
  writeJson(STORAGE_KEYS.optionalSettings, settings);
}

export function loadTheme(): ThemeMode {
  if (!isBrowser()) return "light";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEYS.theme);
    if (stored === "dark" || stored === "light") return stored;
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
    ) {
      return "dark";
    }
    return "light";
  } catch {
    return "light";
  }
}

export function saveTheme(theme: ThemeMode): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.theme, theme);
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  } catch {
    // Ignore
  }
}

export function resetAllWorkspaceStorage(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEYS.userProfile);
    window.localStorage.removeItem(STORAGE_KEYS.outreachRecords);
    window.localStorage.removeItem(STORAGE_KEYS.draftsByFounderId);
    window.localStorage.removeItem(STORAGE_KEYS.optionalSettings);
  } catch {
    // Ignore
  }
}

// ---------------------------------------------------------------------------
// API Payload Builders for Optional Settings
// ---------------------------------------------------------------------------

export function toLlmConfigPayload(
  settings: OptionalSettings
): LlmConfigPayload | undefined {
  if (settings.llm.provider === "none") return undefined;

  if (settings.llm.provider === "ollama") {
    const baseUrl = settings.llm.ollamaBaseUrl.trim();
    if (!baseUrl) return undefined;
    return {
      provider: "ollama",
      baseUrl,
      model: settings.llm.ollamaModel.trim() || "llama3.2",
      timeoutMs: 12000,
    };
  }

  if (settings.llm.provider === "byok") {
    const baseUrl = settings.llm.byokBaseUrl.trim();
    const apiKey = settings.llm.byokApiKey.trim();
    if (!baseUrl || !apiKey) return undefined;
    return {
      provider: "byok",
      baseUrl,
      apiKey,
      model: settings.llm.byokModel.trim() || "llama-3.3-70b-versatile",
      timeoutMs: 12000,
    };
  }

  return undefined;
}

export function toSmtpConfigPayload(
  settings: OptionalSettings
): SmtpConfigPayload | undefined {
  if (!settings.smtp.enabled) return undefined;
  const host = settings.smtp.host.trim();
  const user = settings.smtp.user.trim();
  const pass = settings.smtp.pass;
  if (!host || !user || !pass) return undefined;

  return {
    host,
    port: Number.isFinite(settings.smtp.port) ? settings.smtp.port : 587,
    secure: Boolean(settings.smtp.secure),
    user,
    pass,
    from: settings.smtp.from.trim() || undefined,
  };
}

// ---------------------------------------------------------------------------
// Export Helpers (CSV & JSON)
// ---------------------------------------------------------------------------

function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  if (!isBrowser()) return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportOutreachAsJson(
  records: OutreachRecord[],
  startups: Startup[],
  founders: Founder[]
): void {
  const startupMap = new Map(startups.map((s) => [s.id, s]));
  const founderMap = new Map(founders.map((f) => [f.id, f]));

  const enriched = records.map((record) => {
    const founder = founderMap.get(record.founderId);
    const startup = startupMap.get(record.startupId);
    return {
      ...record,
      founderName: founder?.name ?? record.founderId,
      founderRole: founder?.role ?? "",
      startupName: startup?.name ?? record.startupId,
      startupStage: startup?.stage ?? "",
      startupDomain: startup?.domain ?? "",
    };
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: "Reach — Indian Startup Outreach",
        count: enriched.length,
        records: enriched,
      },
      null,
      2
    ),
    `reach-outreach-${dateStamp}.json`,
    "application/json;charset=utf-8"
  );
}

export function exportOutreachAsCsv(
  records: OutreachRecord[],
  startups: Startup[],
  founders: Founder[]
): void {
  const startupMap = new Map(startups.map((s) => [s.id, s]));
  const founderMap = new Map(founders.map((f) => [f.id, f]));

  const headers = [
    "Founder",
    "Role",
    "Startup",
    "Stage",
    "Status",
    "Subject",
    "Test Recipient",
    "Sent At",
    "Follow-up Date",
    "Notes",
    "Reply Summary",
    "Preview URL",
  ];

  const rows = records.map((record) => {
    const founder = founderMap.get(record.founderId);
    const startup = startupMap.get(record.startupId);
    return [
      founder?.name ?? record.founderId,
      founder?.role ?? "",
      startup?.name ?? record.startupId,
      startup?.stage ?? "",
      record.status,
      record.subject,
      record.testRecipientEmail ?? "",
      record.sentAt ?? "",
      record.followUpDate ?? "",
      record.notes ?? "",
      record.replySummary ?? "",
      record.previewUrl ?? "",
    ].map(escapeCsvCell);
  });

  const csv = [headers.map(escapeCsvCell).join(","), ...rows.map((r) => r.join(","))].join(
    "\r\n"
  );
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    csv,
    `reach-outreach-${dateStamp}.csv`,
    "text/csv;charset=utf-8"
  );
}
