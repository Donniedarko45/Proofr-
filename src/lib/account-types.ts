import { z } from "zod";
import { EmailDraftSchema, OutreachRecordSchema, UserProfileSchema } from "./types";

/** Shapes exchanged between the browser and the /api/me routes (backend mode). */

export const WORKSPACE_LIMITS = {
  drafts: 500,
  outreach: 1000,
} as const;

export const AccountLlmSettingsSchema = z.object({
  provider: z.enum(["none", "ollama", "byok"]),
  ollamaBaseUrl: z.string().trim().max(500),
  ollamaModel: z.string().trim().max(100),
  byokBaseUrl: z.string().trim().max(500),
  byokModel: z.string().trim().max(100),
});

export const AccountSmtpSettingsSchema = z.object({
  enabled: z.boolean(),
  host: z.string().trim().max(255),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().max(320),
  from: z.string().trim().max(320),
});

/** Settings as the server returns them: secrets are never sent back, only whether one is stored. */
export const AccountSettingsSchema = z.object({
  llm: AccountLlmSettingsSchema,
  smtp: AccountSmtpSettingsSchema,
  hasByokApiKey: z.boolean(),
  hasSmtpPass: z.boolean(),
});
export type AccountSettings = z.infer<typeof AccountSettingsSchema>;

/**
 * Settings update. For each secret: a string replaces it, null clears it, and
 * leaving it out keeps the stored value.
 */
export const AccountSettingsUpdateSchema = z.object({
  llm: AccountLlmSettingsSchema,
  smtp: AccountSmtpSettingsSchema,
  byokApiKey: z.string().trim().min(1).max(500).nullable().optional(),
  smtpPass: z.string().min(1).max(500).nullable().optional(),
});
export type AccountSettingsUpdate = z.infer<typeof AccountSettingsUpdateSchema>;

export const WorkspaceSnapshotSchema = z.object({
  profile: UserProfileSchema.nullable(),
  drafts: z.record(z.string(), EmailDraftSchema),
  outreach: z.array(OutreachRecordSchema),
  settings: AccountSettingsSchema,
});
export type WorkspaceSnapshot = z.infer<typeof WorkspaceSnapshotSchema>;

/** One-time move of a guest's browser data into their new account. */
export const WorkspaceImportSchema = z.object({
  profile: UserProfileSchema.nullable().optional(),
  drafts: z
    .record(z.string(), EmailDraftSchema)
    .refine((d) => Object.keys(d).length <= WORKSPACE_LIMITS.drafts, "Too many drafts.")
    .optional(),
  outreach: z.array(OutreachRecordSchema).max(WORKSPACE_LIMITS.outreach).optional(),
});
export type WorkspaceImport = z.infer<typeof WorkspaceImportSchema>;
