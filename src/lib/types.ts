import { z } from "zod";

// ---------------------------------------------------------------------------
// Shared Enums & Constants
// ---------------------------------------------------------------------------

export const STARTUP_STAGES = [
  "Pre-seed",
  "Seed",
  "Series A",
  "Series B",
  "Growth",
  "Bootstrapped",
] as const;

export const StartupStageSchema = z.enum(STARTUP_STAGES);
export type StartupStage = z.infer<typeof StartupStageSchema>;

export const MATCH_REASON_CATEGORIES = [
  "education",
  "company",
  "skills",
  "interests",
  "stage",
  "role",
] as const;

export const MatchReasonCategorySchema = z.enum(MATCH_REASON_CATEGORIES);
export type MatchReasonCategory = z.infer<typeof MatchReasonCategorySchema>;

export const EMAIL_TONES = [
  "builder",
  "alumni",
  "product-hook",
  "concise",
] as const;

export const EmailToneSchema = z.enum(EMAIL_TONES);
export type EmailTone = z.infer<typeof EmailToneSchema>;

export const EMAIL_GENERATORS = ["local-engine", "ollama", "byok"] as const;
export const EmailGeneratorSchema = z.enum(EMAIL_GENERATORS);
export type EmailGenerator = z.infer<typeof EmailGeneratorSchema>;

export const OUTREACH_STATUSES = [
  "drafted",
  "test_sent",
  "replied",
  "interviewing",
  "archived",
] as const;

export const OutreachStatusSchema = z.enum(OUTREACH_STATUSES);
export type OutreachStatus = z.infer<typeof OutreachStatusSchema>;

export const VERIFICATION_CONFIDENCES = ["high", "medium", "low"] as const;
export const VerificationConfidenceSchema = z.enum(VERIFICATION_CONFIDENCES);
export type VerificationConfidence = z.infer<
  typeof VerificationConfidenceSchema
>;

export const VERIFICATION_STATUSES = [
  "verified_mx",
  "risky",
  "invalid",
] as const;
export const VerificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

// ---------------------------------------------------------------------------
// 1. User Profile (Candidate / Job Seeker)
// ---------------------------------------------------------------------------

export const UserProfileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  email: z.union([z.email().max(320), z.literal("")]).default(""),
  headline: z.string().trim().max(300).default(""),
  location: z.string().trim().max(200).default(""),
  education: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  pastCompanies: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  skills: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  interests: z.array(z.string().trim().min(1).max(150)).max(50).default([]),
  projects: z.array(z.string().trim().min(1).max(500)).max(30).default([]),
  targetRoles: z.array(z.string().trim().min(1).max(150)).max(20).default([]),
  targetStages: z.array(StartupStageSchema).max(STARTUP_STAGES.length).default([]),
  summary: z.string().trim().max(5_000).default(""),
  rawCvText: z.string().max(100_000).optional(),
  extractedFacts: z.array(z.string().trim().min(1).max(300)).max(100).default([]),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;

// ---------------------------------------------------------------------------
// 2. Indian Startup Directory Record
// ---------------------------------------------------------------------------

export const StartupSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  domain: z.string().trim().min(1),
  website: z.url(),
  tagline: z.string().trim().min(1),
  description: z.string().trim().min(1),
  sector: z.string().trim().min(1),
  stage: StartupStageSchema,
  city: z.string().trim().min(1),
  teamSize: z.string().trim().min(1),
  foundedYear: z.number().int().min(1990).max(2030),
  fundingSummary: z.string().trim().min(1),
  techStack: z.array(z.string().trim().min(1)).default([]),
  hiringFocus: z.array(z.string().trim().min(1)).default([]),
  whyWorkHere: z.string().trim().min(1),
  recentNewsHook: z.string().trim().min(1),
  careersUrl: z.url().optional(),
});

export type Startup = z.infer<typeof StartupSchema>;

// ---------------------------------------------------------------------------
// 3. Founder / Engineering Leader Record
// ---------------------------------------------------------------------------

export const FounderSchema = z.object({
  id: z.string().trim().min(1),
  startupId: z.string().trim().min(1),
  name: z.string().trim().min(1),
  role: z.string().trim().min(1),
  location: z.string().trim().min(1),
  education: z.array(z.string().trim().min(1)).default([]),
  pastCompanies: z.array(z.string().trim().min(1)).default([]),
  skillsAndDomains: z.array(z.string().trim().min(1)).default([]),
  publicInterests: z.array(z.string().trim().min(1)).default([]),
  bioSummary: z.string().trim().min(1),
  linkedinUrl: z.url().optional(),
  twitterHandle: z.string().trim().optional(),
  emailPattern: z.string().trim().min(1),
  inferredEmail: z.email(),
  recentHook: z.string().trim().optional(),
});

export type Founder = z.infer<typeof FounderSchema>;

// ---------------------------------------------------------------------------
// 4. Explainable Matching Engine Types
// ---------------------------------------------------------------------------

export const MatchReasonSchema = z.object({
  category: MatchReasonCategorySchema,
  label: z.string().trim().min(1),
  detail: z.string().trim().min(1),
  scoreContribution: z.number().min(0),
});

export type MatchReason = z.infer<typeof MatchReasonSchema>;

export const MatchBreakdownSchema = z.object({
  education: z.number().min(0).max(100),
  company: z.number().min(0).max(100),
  skills: z.number().min(0).max(100),
  interests: z.number().min(0).max(100),
  roleFit: z.number().min(0).max(100),
});

export type MatchBreakdown = z.infer<typeof MatchBreakdownSchema>;

export const MatchResultSchema = z.object({
  founderId: z.string().trim().min(1),
  startupId: z.string().trim().min(1),
  score: z.number().min(0).max(100),
  breakdown: MatchBreakdownSchema,
  reasons: z.array(MatchReasonSchema),
  sharedFacts: z.array(z.string().trim().min(1)),
});

export type MatchResult = z.infer<typeof MatchResultSchema>;

// ---------------------------------------------------------------------------
// 5. Grounded Cold-Email Drafts
// ---------------------------------------------------------------------------

export const GroundedFactSchema = z.object({
  source: z.enum(["user", "founder"]),
  fact: z.string().trim().min(1),
});

export type GroundedFact = z.infer<typeof GroundedFactSchema>;

export const EmailQualityChecksSchema = z.object({
  hasSharedHook: z.boolean(),
  concise: z.boolean(),
  noBuzzwords: z.boolean(),
  clearCta: z.boolean(),
});

export type EmailQualityChecks = z.infer<typeof EmailQualityChecksSchema>;

export const EmailDraftSchema = z.object({
  id: z.string().trim().min(1),
  founderId: z.string().trim().min(1),
  startupId: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  body: z.string().trim().min(1),
  tone: EmailToneSchema,
  wordCount: z.number().int().min(0),
  groundedFacts: z.array(GroundedFactSchema),
  qualityChecks: EmailQualityChecksSchema,
  generatedBy: EmailGeneratorSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type EmailDraft = z.infer<typeof EmailDraftSchema>;

// ---------------------------------------------------------------------------
// 6. Outreach Tracking & Pipeline
// ---------------------------------------------------------------------------

export const OutreachHistoryEntrySchema = z.object({
  status: OutreachStatusSchema,
  timestamp: z.string().min(1),
  note: z.string(),
});

export type OutreachHistoryEntry = z.infer<typeof OutreachHistoryEntrySchema>;

export const OutreachRecordSchema = z.object({
  id: z.string().trim().min(1),
  founderId: z.string().trim().min(1),
  startupId: z.string().trim().min(1),
  draftId: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  body: z.string().trim().min(1),
  status: OutreachStatusSchema,
  testRecipientEmail: z.email().optional(),
  previewUrl: z.url().optional(),
  sentAt: z.string().optional(),
  followUpDate: z.string().optional(),
  notes: z.string().default(""),
  replySummary: z.string().optional(),
  history: z.array(OutreachHistoryEntrySchema).default([]),
});

export type OutreachRecord = z.infer<typeof OutreachRecordSchema>;

// ---------------------------------------------------------------------------
// 7. DNS / Pattern Email Verification Result
// ---------------------------------------------------------------------------

export const EmailVerificationResultSchema = z.object({
  email: z.string().trim().min(1),
  domain: z.string().trim().min(1),
  pattern: z.string().trim().min(1),
  syntaxValid: z.boolean(),
  hasMx: z.boolean(),
  mxRecords: z.array(z.string()),
  hasSpf: z.boolean(),
  hasDmarc: z.boolean(),
  isCatchAllLikely: z.boolean(),
  confidence: VerificationConfidenceSchema,
  status: VerificationStatusSchema,
  checkedAt: z.string().min(1),
  notes: z.string(),
});

export type EmailVerificationResult = z.infer<
  typeof EmailVerificationResultSchema
>;

// ---------------------------------------------------------------------------
// Composite View Helpers
// ---------------------------------------------------------------------------

export interface RankedFounder {
  founder: Founder;
  startup: Startup;
  match: MatchResult;
}
