import "server-only";
import { eq } from "drizzle-orm";
import type { AccountSettings, AccountSettingsUpdate } from "@/lib/account-types";
import type { LlmConfig } from "@/lib/cv-parser";
import type { SmtpConfig } from "@/lib/mailer";
import { ApiError } from "./api";
import { requireDb } from "./db/client";
import { type StoredLlmSettings, type StoredSmtpSettings, userSettings } from "./db/schema";
import { getServerEnv } from "./env";
import { assertAllowedHost, assertAllowedUrl, BlockedTargetError } from "./net-guard";
import { decryptSecret, encryptSecret } from "./secrets";

const DEFAULT_LLM: StoredLlmSettings = {
  provider: "none",
  ollamaBaseUrl: "http://localhost:11434",
  ollamaModel: "llama3.2",
  byokBaseUrl: "https://api.groq.com/openai/v1",
  byokModel: "llama-3.3-70b-versatile",
};

const DEFAULT_SMTP: StoredSmtpSettings = {
  enabled: false,
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  user: "",
  from: "",
};

// The user id and field name are bound into each ciphertext.
const apiKeyContext = (userId: string) => `user:${userId}:byok_api_key`;
const smtpPassContext = (userId: string) => `user:${userId}:smtp_pass`;

function encryptionKey(): string {
  const key = getServerEnv().SECRETS_ENCRYPTION_KEY;
  if (!key) throw new Error("SECRETS_ENCRYPTION_KEY is not set.");
  return key;
}

async function loadRow(userId: string) {
  const db = requireDb();
  const rows = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  return rows[0] ?? null;
}

export async function getAccountSettings(userId: string): Promise<AccountSettings> {
  const row = await loadRow(userId);
  return {
    llm: row?.llm ?? DEFAULT_LLM,
    smtp: row?.smtp ?? DEFAULT_SMTP,
    hasByokApiKey: Boolean(row?.byokApiKeyEncrypted),
    hasSmtpPass: Boolean(row?.smtpPassEncrypted),
  };
}

/** Reject endpoints the server would refuse to call anyway, so users find out when saving. */
export function validateEndpoints(update: AccountSettingsUpdate): void {
  const env = getServerEnv();
  const policy = {
    allowPrivate: env.allowPrivateNetworkTargets,
    allowHttp: env.allowPrivateNetworkTargets,
  };
  try {
    if (update.llm.provider === "ollama") assertAllowedUrl(update.llm.ollamaBaseUrl, policy);
    if (update.llm.provider === "byok") assertAllowedUrl(update.llm.byokBaseUrl, policy);
    if (update.smtp.enabled) {
      assertAllowedHost(update.smtp.host, policy.allowPrivate);
      if (
        !Number.isInteger(update.smtp.port) ||
        update.smtp.port < 1 ||
        update.smtp.port > 65535
      ) {
        throw new ApiError(400, "SMTP port must be between 1 and 65535.");
      }
    }
  } catch (error) {
    if (error instanceof BlockedTargetError) throw new ApiError(400, error.message);
    throw error;
  }
}

export async function saveAccountSettings(
  userId: string,
  update: AccountSettingsUpdate
): Promise<AccountSettings> {
  validateEndpoints(update);
  const db = requireDb();
  const key = encryptionKey();

  const secretColumns: {
    byokApiKeyEncrypted?: string | null;
    smtpPassEncrypted?: string | null;
  } = {};
  if (update.byokApiKey !== undefined) {
    secretColumns.byokApiKeyEncrypted =
      update.byokApiKey === null ? null : encryptSecret(update.byokApiKey, apiKeyContext(userId), key);
  }
  if (update.smtpPass !== undefined) {
    secretColumns.smtpPassEncrypted =
      update.smtpPass === null ? null : encryptSecret(update.smtpPass, smtpPassContext(userId), key);
  }

  await db
    .insert(userSettings)
    .values({ userId, llm: update.llm, smtp: update.smtp, ...secretColumns, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { llm: update.llm, smtp: update.smtp, ...secretColumns, updatedAt: new Date() },
    });

  return getAccountSettings(userId);
}

/** The user's LLM upgrade with the API key decrypted, or undefined when none is configured. */
export async function resolveUserLlmConfig(userId: string): Promise<LlmConfig | undefined> {
  const row = await loadRow(userId);
  if (!row || row.llm.provider === "none") return undefined;
  if (row.llm.provider === "ollama") {
    if (!row.llm.ollamaBaseUrl) return undefined;
    return {
      provider: "ollama",
      baseUrl: row.llm.ollamaBaseUrl,
      model: row.llm.ollamaModel || "llama3.2",
      timeoutMs: 12_000,
    };
  }
  if (!row.byokApiKeyEncrypted || !row.llm.byokBaseUrl) return undefined;
  return {
    provider: "byok",
    baseUrl: row.llm.byokBaseUrl,
    apiKey: decryptSecret(row.byokApiKeyEncrypted, apiKeyContext(userId), encryptionKey()),
    model: row.llm.byokModel || "llama-3.3-70b-versatile",
    timeoutMs: 12_000,
  };
}

/** The user's own SMTP account with the password decrypted, or undefined. */
export async function resolveUserSmtpConfig(userId: string): Promise<SmtpConfig | undefined> {
  const row = await loadRow(userId);
  if (!row?.smtp.enabled || !row.smtpPassEncrypted || !row.smtp.host || !row.smtp.user) {
    return undefined;
  }
  return {
    host: row.smtp.host,
    port: row.smtp.port,
    secure: row.smtp.secure,
    user: row.smtp.user,
    pass: decryptSecret(row.smtpPassEncrypted, smtpPassContext(userId), encryptionKey()),
    from: row.smtp.from || undefined,
  };
}
