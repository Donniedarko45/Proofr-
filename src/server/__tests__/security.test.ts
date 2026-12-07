import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as parseCvPost } from "@/app/api/parse-cv/route";
import { escapeCsvCell } from "@/lib/storage";
import { ConfigError, parseServerEnv, resetServerEnvForTests } from "../env";
import {
  assertAllowedHost,
  assertAllowedUrl,
  BlockedTargetError,
  createGuardedLookup,
  isPublicAddress,
  resolvePublicAddress,
} from "../net-guard";
import { clientIp, memoryRateLimit, resetMemoryRateLimitsForTests } from "../rate-limit";
import { safePostJson } from "../safe-http";
import { decryptSecret, encryptSecret } from "../secrets";
import { validateEndpoints } from "../user-settings";

const KEY = Buffer.alloc(32, 7).toString("base64");
const STRICT = { allowPrivate: false, allowHttp: false };

afterEach(() => {
  resetMemoryRateLimitsForTests();
  vi.restoreAllMocks();
});

describe("SSRF guard", () => {
  it("classifies private, reserved and metadata addresses as non-public", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:a9fe:a9fe",
      "::ffff:0:127.0.0.1",
      "::127.0.0.1",
      "0064:ff9b::169.254.169.254",
      "64:ff9b::0:127.0.0.1",
      "64:ff9b::8.8.8.8",
      "2002:a9fe:a9fe::1",
      "2001:0:4136:e378:8000:63bf:3fff:fdd2",
      "fec0::1",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    for (const address of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) {
      expect(isPublicAddress(address), address).toBe(true);
    }
  });

  it("rejects http, credentials, private IP literals and local hostnames in production policy", () => {
    expect(() => assertAllowedUrl("http://api.groq.com/v1", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedUrl("https://user:pw@api.groq.com", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedUrl("https://169.254.169.254/latest", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedUrl("https://[::1]:11434", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedUrl("https://ollama.internal", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedUrl("https://localhost:11434", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedUrl("https://localhost./", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedUrl("https://metadata.google.internal./", STRICT)).toThrow(BlockedTargetError);
    expect(() => assertAllowedHost("169.254.169.254", false)).toThrow(BlockedTargetError);
    expect(() => assertAllowedHost("localhost.", false)).toThrow(BlockedTargetError);
    expect(() => assertAllowedHost("redis", false)).toThrow(BlockedTargetError);
    expect(assertAllowedHost("smtp.gmail.com", false)).toBe("smtp.gmail.com");
    expect(assertAllowedUrl("https://api.groq.com/openai/v1", STRICT).hostname).toBe("api.groq.com");
  });

  it("validates SMTP host and port in validateEndpoints when smtp.enabled is true", () => {
    vi.stubEnv("ALLOW_PRIVATE_NETWORK_TARGETS", "false");
    resetServerEnvForTests();
    try {
      const base = {
        llm: {
          provider: "none" as const,
          ollamaBaseUrl: "",
          ollamaModel: "",
          byokBaseUrl: "",
          byokModel: "",
        },
        smtp: {
          enabled: true,
          host: "127.0.0.1",
          port: 587,
          secure: false,
          user: "u@example.com",
          from: "",
        },
      };
      expect(() => validateEndpoints(base)).toThrow(/private or reserved/i);
      expect(() =>
        validateEndpoints({ ...base, smtp: { ...base.smtp, host: "metadata.google.internal." } })
      ).toThrow(/local or internal/i);
      expect(() =>
        validateEndpoints({ ...base, smtp: { ...base.smtp, host: "smtp.gmail.com", port: 70000 } })
      ).toThrow(/port/i);
      expect(() =>
        validateEndpoints({ ...base, smtp: { ...base.smtp, host: "smtp.gmail.com", port: 587 } })
      ).not.toThrow();
    } finally {
      vi.unstubAllEnvs();
      resetServerEnvForTests();
    }
  });

  it("allows a local Ollama over http only when private targets are allowed", () => {
    const dev = { allowPrivate: true, allowHttp: true };
    expect(assertAllowedUrl("http://localhost:11434", dev).port).toBe("11434");
  });

  it("fails the connection when a hostname resolves to a private address", async () => {
    const lookup = createGuardedLookup(false);
    const error = await new Promise<Error | null>((resolve) =>
      lookup("localhost", { all: false }, (err) => resolve(err))
    );
    expect(error).toBeInstanceOf(BlockedTargetError);
    await expect(resolvePublicAddress("127.0.0.1", false)).rejects.toThrow(BlockedTargetError);
    await expect(resolvePublicAddress("127.0.0.1", true)).resolves.toBe("127.0.0.1");
  });

  it("never sends a request to a blocked endpoint", async () => {
    await expect(
      safePostJson("http://127.0.0.1:11434/api/chat", { body: {}, timeoutMs: 1000, policy: STRICT })
    ).rejects.toThrow(BlockedTargetError);
  });
});

describe("secret encryption", () => {
  it("round-trips and binds ciphertext to its context", () => {
    const sealed = encryptSecret("gsk_live_123", "user:a:byok_api_key", KEY);
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("gsk_live_123");
    expect(decryptSecret(sealed, "user:a:byok_api_key", KEY)).toBe("gsk_live_123");
    // Copied to another user or column: authentication fails.
    expect(() => decryptSecret(sealed, "user:b:byok_api_key", KEY)).toThrow();
    // Tampered ciphertext fails too.
    const tampered = `${sealed.slice(0, -2)}AA`;
    expect(() => decryptSecret(tampered, "user:a:byok_api_key", KEY)).toThrow();
  });

  it("uses a fresh IV for every encryption", () => {
    expect(encryptSecret("same", "ctx", KEY)).not.toBe(encryptSecret("same", "ctx", KEY));
  });
});

describe("server environment", () => {
  it("runs in zero-key mode without a database", () => {
    const env = parseServerEnv({ NODE_ENV: "production" });
    expect(env.mode).toBe("zero-key");
    expect(env.allowPrivateNetworkTargets).toBe(false);
  });

  it("refuses to start backend mode without the auth and encryption secrets", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "postgres://x/y" })).toThrow(ConfigError);
    expect(() =>
      parseServerEnv({
        DATABASE_URL: "postgres://x/y",
        BETTER_AUTH_SECRET: "a".repeat(40),
        SECRETS_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64"),
      })
    ).toThrow(/32 bytes/);
    const env = parseServerEnv({
      DATABASE_URL: "postgres://x/y",
      BETTER_AUTH_SECRET: "a".repeat(40),
      SECRETS_ENCRYPTION_KEY: KEY,
    });
    expect(env.mode).toBe("backend");
  });

  it("allows private network targets outside production unless switched off", () => {
    expect(parseServerEnv({ NODE_ENV: "development" }).allowPrivateNetworkTargets).toBe(true);
    expect(
      parseServerEnv({ NODE_ENV: "development", ALLOW_PRIVATE_NETWORK_TARGETS: "false" })
        .allowPrivateNetworkTargets
    ).toBe(false);
  });
});

describe("memory rate limiter & clientIp", () => {
  it("allows up to the limit per window, then resets", () => {
    const rule = { limit: 2, windowMs: 1000 };
    expect(memoryRateLimit("k", rule, 0).allowed).toBe(true);
    expect(memoryRateLimit("k", rule, 10).allowed).toBe(true);
    const third = memoryRateLimit("k", rule, 20);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBe(1);
    expect(memoryRateLimit("k", rule, 1001).allowed).toBe(true);
    expect(memoryRateLimit("other", rule, 20).allowed).toBe(true);
  });

  it("evicts expired and oldest keys instead of wiping active rate limits", () => {
    const rule = { limit: 1, windowMs: 10_000 };
    expect(memoryRateLimit("oldest", rule, 100, 3).allowed).toBe(true);
    expect(memoryRateLimit("middle", rule, 100, 3).allowed).toBe(true);
    expect(memoryRateLimit("recent", rule, 100, 3).allowed).toBe(true);
    // Inserting a 4th key should evict only "oldest", keeping "recent" rate-limited.
    expect(memoryRateLimit("newest", rule, 100, 3).allowed).toBe(true);
    expect(memoryRateLimit("recent", rule, 100, 3).allowed).toBe(false);
  });

  it("prefers trusted proxy headers and rightmost x-forwarded-for hop", () => {
    expect(
      clientIp(
        new Headers({
          "x-forwarded-for": "1.2.3.4, 203.0.113.9",
          "x-vercel-forwarded-for": "198.51.100.42",
        })
      )
    ).toBe("198.51.100.42");
    expect(
      clientIp(
        new Headers({
          "x-forwarded-for": "1.2.3.4, 203.0.113.9",
          "cf-connecting-ip": "198.51.100.55",
        })
      )
    ).toBe("198.51.100.55");
    expect(
      clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }))
    ).toBe("203.0.113.9");
  });
});

describe("CSV formula injection & body size caps", () => {
  it("neutralizes spreadsheet formula prefixes in escapeCsvCell", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(escapeCsvCell("=1,2")).toBe("\"'=1,2\"");
    expect(escapeCsvCell("Normal text")).toBe("Normal text");
  });

  it("rejects oversized JSON and chunked multipart bodies on /api/parse-cv", async () => {
    const bigJsonReq = new Request("http://localhost/api/parse-cv", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rawText: "x".repeat(300 * 1024) }),
    });
    expect((await parseCvPost(bigJsonReq)).status).toBe(413);

    // Stream >5.25 MB without a content-length header (simulating Transfer-Encoding: chunked)
    const chunk = new Uint8Array(1024 * 1024).fill(65);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= 6) {
          controller.close();
          return;
        }
        sent += 1;
        controller.enqueue(chunk);
      },
    });
    const chunkedReq = new Request("http://localhost/api/parse-cv", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=----test" },
      body: stream,
      // @ts-expect-error duplex is required by Node fetch for streaming request bodies
      duplex: "half",
    });
    expect((await parseCvPost(chunkedReq)).status).toBe(413);
  });
});
