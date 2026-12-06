import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  EmailDraft,
  Founder,
  OutreachRecord,
  Startup,
  UserProfile,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Better Auth tables. JS keys must match Better Auth's field names; the SQL
// column names are snake_case.
// ---------------------------------------------------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)]
);

/** Better Auth's own rate-limit store (sign-in, sign-up, password reset). */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const authSchema = { user, session, account, verification, rateLimit };

// ---------------------------------------------------------------------------
// Founder directory
// ---------------------------------------------------------------------------

export const startups = pgTable(
  "startups",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    domain: text("domain").notNull(),
    sector: text("sector").notNull(),
    stage: text("stage").notNull(),
    city: text("city").notNull(),
    data: jsonb("data").$type<Startup>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("startups_domain_idx").on(t.domain)]
);

export const founders = pgTable(
  "founders",
  {
    id: text("id").primaryKey(),
    startupId: text("startup_id")
      .notNull()
      .references(() => startups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    data: jsonb("data").$type<Founder>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("founders_startup_id_idx").on(t.startupId)]
);

// ---------------------------------------------------------------------------
// Per-user workspace. Documents are validated with the shared Zod schemas on
// every write, so the jsonb shape always matches src/lib/types.ts.
// ---------------------------------------------------------------------------

export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<UserProfile>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const drafts = pgTable(
  "drafts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    founderId: text("founder_id").notNull(),
    data: jsonb("data").$type<EmailDraft>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.founderId] })]
);

export const outreachRecords = pgTable(
  "outreach_records",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    founderId: text("founder_id").notNull(),
    status: text("status").notNull(),
    followUpDate: text("follow_up_date"),
    data: jsonb("data").$type<OutreachRecord>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    uniqueIndex("outreach_user_founder_idx").on(t.userId, t.founderId),
    index("outreach_user_status_idx").on(t.userId, t.status),
    index("outreach_follow_up_idx")
      .on(t.followUpDate)
      .where(sql`${t.followUpDate} is not null`),
  ]
);

export interface StoredLlmSettings {
  provider: "none" | "ollama" | "byok";
  ollamaBaseUrl: string;
  ollamaModel: string;
  byokBaseUrl: string;
  byokModel: string;
}

export interface StoredSmtpSettings {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
}

/** API key and SMTP password are stored encrypted (AES-256-GCM) and never returned. */
export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  llm: jsonb("llm").$type<StoredLlmSettings>().notNull(),
  smtp: jsonb("smtp").$type<StoredSmtpSettings>().notNull(),
  byokApiKeyEncrypted: text("byok_api_key_encrypted"),
  smtpPassEncrypted: text("smtp_pass_encrypted"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Fixed-window rate limits for the app's own API routes
// ---------------------------------------------------------------------------

export const apiRateLimits = pgTable(
  "api_rate_limits",
  {
    key: text("key").primaryKey(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [index("api_rate_limits_window_idx").on(t.windowStart)]
);

export const schema = {
  ...authSchema,
  startups,
  founders,
  profiles,
  drafts,
  outreachRecords,
  userSettings,
  apiRateLimits,
};
