/**
 * Backend mode against a real Postgres. Skipped unless TEST_DATABASE_URL is set:
 *   npm run db:up
 *   DATABASE_URL=postgres://reach:reach@localhost:5433/reach npm run db:migrate
 *   TEST_DATABASE_URL=postgres://reach:reach@localhost:5433/reach npx vitest run backend.integration
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TEST_DB = vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    process.env.DATABASE_URL = url;
    process.env.BETTER_AUTH_SECRET = "integration-test-secret-that-is-long-enough-123";
    process.env.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
  }
  return url;
});

import { POST as authPost, GET as authGet } from "@/app/api/auth/[...all]/route";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as importPost } from "@/app/api/me/import/route";
import { DELETE as draftDelete, PUT as draftPut } from "@/app/api/me/drafts/[founderId]/route";
import { PUT as outreachPut } from "@/app/api/me/outreach/[id]/route";
import { PUT as profilePut } from "@/app/api/me/profile/route";
import { GET as settingsGet, PUT as settingsPut } from "@/app/api/me/settings/route";
import { GET as workspaceGet } from "@/app/api/me/workspace/route";
import { POST as matchPost } from "@/app/api/match/route";
import { SAMPLE_PROFILES } from "@/lib/sample-profiles";
import type { EmailDraft, OutreachRecord } from "@/lib/types";
import { closeDb, requireDb } from "../db/client";
import { userSettings } from "../db/schema";
import { clearDirectoryCache } from "../directory";

const ORIGIN = "http://localhost:3000";

function request(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { origin: init.origin ?? ORIGIN, "x-forwarded-for": "203.0.113.50" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const params = <T,>(value: T) => ({ params: Promise.resolve(value) });

async function signUp(email: string): Promise<string> {
  const res = await authPost(
    request("/api/auth/sign-up/email", {
      method: "POST",
      body: { email, password: "correct-horse-battery", name: "Test User" },
    })
  );
  expect(res.status).toBe(200);
  const cookies = res.headers.getSetCookie().map((c) => c.split(";")[0]);
  const session = cookies.find((c) => c.includes("session_token"));
  expect(session).toBeTruthy();
  return cookies.join("; ");
}

function sampleDraft(founderId: string): EmailDraft {
  const now = new Date().toISOString();
  return {
    id: `draft-${founderId}`,
    founderId,
    startupId: "sarvam-ai",
    subject: "IIT Delhi → Sarvam AI",
    body: "Hi Vivek, short and grounded draft body.",
    tone: "builder",
    wordCount: 7,
    groundedFacts: [],
    qualityChecks: { noBuzzwords: true, hasSharedHook: true, clearCta: true, concise: true },
    generatedBy: "local-engine",
    createdAt: now,
    updatedAt: now,
  } as EmailDraft;
}

function sampleOutreach(id: string, founderId: string): OutreachRecord {
  return {
    id,
    founderId,
    startupId: "sarvam-ai",
    draftId: `draft-${founderId}`,
    subject: "IIT Delhi → Sarvam AI",
    body: "Hi Vivek, short and grounded draft body.",
    status: "drafted",
    notes: "",
    history: [{ status: "drafted", timestamp: new Date().toISOString(), note: "Saved" }],
  };
}

describe.skipIf(!TEST_DB)("backend mode (Postgres)", () => {
  let alice = "";
  let bob = "";
  const suffix = Date.now().toString(36);

  beforeAll(async () => {
    const db = requireDb();
    await db.execute(
      `truncate table "user", api_rate_limits, rate_limit restart identity cascade` as never
    );
    clearDirectoryCache();
    alice = await signUp(`alice-${suffix}@example.com`);
    bob = await signUp(`bob-${suffix}@example.com`);
  });

  afterAll(async () => {
    await closeDb();
  });

  it("reports a healthy database", async () => {
    const res = await healthGet();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, mode: "backend", database: "ok" });
  });

  it("serves the founder directory from Postgres", async () => {
    const res = await matchPost(
      request("/api/match", { method: "POST", body: { profile: SAMPLE_PROFILES[0].profile } })
    );
    const body = await res.json();
    expect(body.stats.founderCount).toBe(62);
    const health = await (await healthGet()).json();
    expect(health.directory).toBe("database");
  });

  it("requires a session for account routes", async () => {
    const res = await workspaceGet(request("/api/me/workspace"));
    expect(res.status).toBe(401);
  });

  it("saves and returns a user's workspace, isolated from other users", async () => {
    const profile = { ...SAMPLE_PROFILES[1].profile, name: "Alice Builder" };
    expect((await profilePut(request("/api/me/profile", { method: "PUT", body: profile, cookie: alice }))).status).toBe(200);
    expect(
      (await draftPut(
        request("/api/me/drafts/vivek-raghavan", { method: "PUT", body: sampleDraft("vivek-raghavan"), cookie: alice }),
        params({ founderId: "vivek-raghavan" })
      )).status
    ).toBe(200);
    expect(
      (await outreachPut(
        request("/api/me/outreach/o-1", { method: "PUT", body: sampleOutreach("o-1", "vivek-raghavan"), cookie: alice }),
        params({ id: "o-1" })
      )).status
    ).toBe(200);

    const mine = await (await workspaceGet(request("/api/me/workspace", { cookie: alice }))).json();
    expect(mine.workspace.profile.name).toBe("Alice Builder");
    expect(Object.keys(mine.workspace.drafts)).toEqual(["vivek-raghavan"]);
    expect(mine.workspace.outreach).toHaveLength(1);

    const theirs = await (await workspaceGet(request("/api/me/workspace", { cookie: bob }))).json();
    expect(theirs.workspace.profile).toBeNull();
    expect(theirs.workspace.drafts).toEqual({});
    expect(theirs.workspace.outreach).toEqual([]);
  });

  it("rejects mismatched ids, a second record for the same founder, and cross-site writes", async () => {
    const mismatch = await draftPut(
      request("/api/me/drafts/someone-else", { method: "PUT", body: sampleDraft("vivek-raghavan"), cookie: alice }),
      params({ founderId: "someone-else" })
    );
    expect(mismatch.status).toBe(400);

    const duplicate = await outreachPut(
      request("/api/me/outreach/o-2", { method: "PUT", body: sampleOutreach("o-2", "vivek-raghavan"), cookie: alice }),
      params({ id: "o-2" })
    );
    expect(duplicate.status).toBe(409);

    const csrf = await profilePut(
      request("/api/me/profile", {
        method: "PUT",
        body: SAMPLE_PROFILES[0].profile,
        cookie: alice,
        origin: "https://evil.example",
      })
    );
    expect(csrf.status).toBe(403);
  });

  it("deletes a draft", async () => {
    const res = await draftDelete(
      request("/api/me/drafts/vivek-raghavan", { method: "DELETE", cookie: alice }),
      params({ founderId: "vivek-raghavan" })
    );
    expect(res.status).toBe(200);
    const after = await (await workspaceGet(request("/api/me/workspace", { cookie: alice }))).json();
    expect(after.workspace.drafts).toEqual({});
  });

  it("imports guest data without overwriting what the account already has", async () => {
    const res = await importPost(
      request("/api/me/import", {
        method: "POST",
        cookie: alice,
        body: {
          profile: SAMPLE_PROFILES[0].profile,
          drafts: { "nishant-modak": sampleDraft("nishant-modak") },
          outreach: [sampleOutreach("o-9", "vivek-raghavan"), sampleOutreach("o-10", "nishant-modak")],
        },
      })
    );
    const body = await res.json();
    expect(body.imported).toEqual({ profile: false, drafts: 1, outreach: 1 });
    const after = await (await workspaceGet(request("/api/me/workspace", { cookie: alice }))).json();
    expect(after.workspace.profile.name).toBe("Alice Builder");
    expect(after.workspace.outreach.map((r: OutreachRecord) => r.founderId).sort()).toEqual([
      "nishant-modak",
      "vivek-raghavan",
    ]);
  });

  it("stores secrets encrypted and never returns them", async () => {
    const update = {
      llm: {
        provider: "byok",
        ollamaBaseUrl: "http://localhost:11434",
        ollamaModel: "llama3.2",
        byokBaseUrl: "https://api.groq.com/openai/v1",
        byokModel: "llama-3.3-70b-versatile",
      },
      smtp: { enabled: true, host: "smtp.gmail.com", port: 587, secure: false, user: "alice@example.com", from: "" },
      byokApiKey: "gsk_super_secret_value",
      smtpPass: "app-password-123",
    };
    const saved = await (await settingsPut(request("/api/me/settings", { method: "PUT", body: update, cookie: alice }))).json();
    expect(saved.settings).toMatchObject({ hasByokApiKey: true, hasSmtpPass: true });
    expect(JSON.stringify(saved)).not.toContain("gsk_super_secret_value");

    const rows = await requireDb().select().from(userSettings);
    const raw = JSON.stringify(rows);
    expect(raw).not.toContain("gsk_super_secret_value");
    expect(raw).not.toContain("app-password-123");
    expect(rows[0].byokApiKeyEncrypted?.startsWith("v1.")).toBe(true);

    // Leaving a secret out keeps it; null removes it.
    const { byokApiKey: _k, smtpPass: _p, ...withoutSecrets } = update;
    await settingsPut(request("/api/me/settings", { method: "PUT", body: { ...withoutSecrets, smtpPass: null }, cookie: alice }));
    const after = await (await settingsGet(request("/api/me/settings", { cookie: alice }))).json();
    expect(after.settings).toMatchObject({ hasByokApiKey: true, hasSmtpPass: false });
  });

  it("refuses LLM endpoints the server would never call", async () => {
    vi.stubEnv("ALLOW_PRIVATE_NETWORK_TARGETS", "false");
    const { resetServerEnvForTests } = await import("../env");
    resetServerEnvForTests();
    try {
      const res = await settingsPut(
        request("/api/me/settings", {
          method: "PUT",
          cookie: alice,
          body: {
            llm: {
              provider: "byok",
              ollamaBaseUrl: "",
              ollamaModel: "",
              byokBaseUrl: "http://169.254.169.254/latest",
              byokModel: "x",
            },
            smtp: { enabled: false, host: "", port: 587, secure: false, user: "", from: "" },
          },
        })
      );
      expect(res.status).toBe(400);
    } finally {
      vi.unstubAllEnvs();
      resetServerEnvForTests();
    }
  });

  it("rate limits through the shared Postgres store", async () => {
    let last = 0;
    for (let i = 0; i < 61; i++) {
      last = (await workspaceGet(request("/api/me/workspace", { cookie: bob }))).status;
    }
    expect(last).toBe(429);
  });

  it("deletes the account and everything in it", async () => {
    const res = await authPost(
      request("/api/auth/delete-user", {
        method: "POST",
        cookie: alice,
        body: { password: "correct-horse-battery" },
      })
    );
    expect(res.status).toBe(200);
    const db = requireDb();
    const counts = await db.execute(
      `select (select count(*) from profiles) p, (select count(*) from drafts) d, (select count(*) from outreach_records) o, (select count(*) from user_settings) s` as never
    );
    expect((counts as unknown as { rows: Array<Record<string, string>> }).rows[0]).toEqual({
      p: "0",
      d: "0",
      o: "0",
      s: "0",
    });
    // The old session no longer works.
    const session = await authGet(request("/api/auth/get-session", { cookie: alice }));
    expect(await session.json()).toBeNull();
  });
});
