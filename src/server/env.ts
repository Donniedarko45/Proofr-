import "server-only";
import { z } from "zod";

/**
 * Server configuration, validated once per process.
 *
 * Reach runs in one of two modes:
 * - "zero-key": no DATABASE_URL. Everything works as before: state lives in the
 *   browser, no accounts, no external services.
 * - "backend": DATABASE_URL is set. Accounts, server-side storage, encrypted
 *   secrets and database-backed rate limits switch on. The secrets below then
 *   become required, and the app refuses to start without them (fail closed).
 */

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const booleanFlag = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => (v === undefined || v === "" ? undefined : v === "true" || v === "1"));

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  DATABASE_URL: optionalString,
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),

  BETTER_AUTH_SECRET: optionalString,
  BETTER_AUTH_URL: optionalString,
  /** 32 random bytes, base64. Encrypts users' stored API keys and SMTP passwords. */
  SECRETS_ENCRYPTION_KEY: optionalString,
  /** Require a verified email before sign-in (needs SMTP_* for the verification mail). */
  REQUIRE_EMAIL_VERIFICATION: booleanFlag,

  /**
   * Allow LLM and SMTP connections to private or loopback addresses (for a local
   * Ollama or Mailpit). Defaults to on outside production and off in production.
   */
  ALLOW_PRIVATE_NETWORK_TARGETS: booleanFlag,

  /** Server SMTP account: transactional mail (verification, password reset) and owner test sends. */
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: booleanFlag,
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  SMTP_FROM: optionalString,
  /** Comma-separated addresses the server SMTP account may send test emails to. */
  SMTP_ALLOWED_RECIPIENTS: optionalString,

  VERCEL_PROJECT_PRODUCTION_URL: optionalString,
  VERCEL_URL: optionalString,
  VERCEL_GIT_COMMIT_SHA: optionalString,
});

export type ServerEnv = z.infer<typeof EnvSchema> & {
  mode: "zero-key" | "backend";
  allowPrivateNetworkTargets: boolean;
  baseUrl: string | undefined;
};

let cached: ServerEnv | null = null;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function resolveBaseUrl(env: z.infer<typeof EnvSchema>): string | undefined {
  if (env.BETTER_AUTH_URL) return env.BETTER_AUTH_URL.replace(/\/+$/, "");
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  if (env.NODE_ENV !== "production") return "http://localhost:3000";
  return undefined;
}

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new ConfigError(`Invalid server environment: ${detail}`);
  }
  const env = parsed.data;
  const mode = env.DATABASE_URL ? "backend" : "zero-key";

  if (mode === "backend") {
    const missing: string[] = [];
    if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
      missing.push("BETTER_AUTH_SECRET (at least 32 characters)");
    }
    if (!env.SECRETS_ENCRYPTION_KEY) {
      missing.push("SECRETS_ENCRYPTION_KEY (32 random bytes, base64)");
    } else if (Buffer.from(env.SECRETS_ENCRYPTION_KEY, "base64").length !== 32) {
      missing.push("SECRETS_ENCRYPTION_KEY must decode to exactly 32 bytes");
    }
    if (missing.length > 0) {
      throw new ConfigError(
        `DATABASE_URL is set, so backend mode needs: ${missing.join(", ")}. Run \`npm run secrets:generate\` to create them.`
      );
    }
  }

  return {
    ...env,
    mode,
    allowPrivateNetworkTargets:
      env.ALLOW_PRIVATE_NETWORK_TARGETS ?? env.NODE_ENV !== "production",
    baseUrl: resolveBaseUrl(env),
  };
}

export function getServerEnv(): ServerEnv {
  if (!cached) cached = parseServerEnv(process.env);
  return cached;
}

export function isBackendEnabled(): boolean {
  return getServerEnv().mode === "backend";
}

/** For tests: forget the cached environment so the next read picks up changes. */
export function resetServerEnvForTests(): void {
  cached = null;
}
