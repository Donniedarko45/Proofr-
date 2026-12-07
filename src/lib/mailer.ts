import nodemailer from "nodemailer";
import { z } from "zod";
import { getServerEnv } from "@/server/env";
import { BlockedTargetError, resolvePublicAddress } from "@/server/net-guard";

// ---------------------------------------------------------------------------
// Schemas & Types
// ---------------------------------------------------------------------------

export const SmtpConfigSchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65535).default(587),
  secure: z.boolean().default(false),
  user: z.string().trim().min(1).max(320),
  pass: z.string().min(1).max(500),
  from: z.string().trim().max(320).optional(),
});

export type SmtpConfig = z.infer<typeof SmtpConfigSchema>;

export const SendSafeTestEmailInputSchema = z.object({
  to: z.email("Recipient must be a valid email address.").max(320),
  subject: z.string().trim().min(1, "Subject is required.").max(200),
  body: z.string().trim().min(1, "Body is required.").max(10000),
  founderName: z.string().trim().min(1, "founderName is required.").max(200),
  startupName: z.string().trim().min(1, "startupName is required.").max(200),
  startupDomain: z.string().trim().min(1, "startupDomain is required.").max(255),
  founderInferredEmail: z.string().trim().max(320).optional(),
  knownFounderEmails: z.array(z.string().trim().max(320)).max(200).optional(),
  testMode: z.boolean().optional(),
  smtpConfig: SmtpConfigSchema.optional(),
});

export type SendSafeTestEmailInput = z.infer<
  typeof SendSafeTestEmailInputSchema
>;

export type SendSafeTestEmailResult =
  | {
      ok: true;
      mode: "ethereal" | "smtp";
      messageId: string;
      previewUrl?: string;
      sentTo: string;
      sentAt: string;
    }
  | {
      ok: false;
      blocked: boolean;
      error: string;
    };

// ---------------------------------------------------------------------------
// HARDCODED SAFETY GUARDRAIL (Cannot be bypassed)
// ---------------------------------------------------------------------------

export function normalizeDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/\.+$/, "")
    .trim();
}

function canonicalizeEmailForBlocklist(email: string): string {
  const normalized = email.trim().toLowerCase();
  const atIdx = normalized.lastIndexOf("@");
  if (atIdx <= 0) return normalized;
  const local = normalized.slice(0, atIdx).replace(/\+.*$/, "");
  const domain = normalized.slice(atIdx + 1).replace(/\.+$/, "");
  return `${local}@${domain}`;
}

export interface SafetyGuardrailVerdict {
  allowed: boolean;
  reason?: string;
}

/**
 * Unconditionally blocks sending to any startup domain, any known/inferred founder email,
 * or any request lacking explicit `testMode: true` confirmation.
 */
export function validateSafeTestRecipient(params: {
  to: string;
  startupDomain: string;
  founderInferredEmail?: string;
  knownFounderEmails?: string[];
  testMode?: boolean;
}): SafetyGuardrailVerdict {
  if (params.testMode !== true) {
    return {
      allowed: false,
      reason:
        "Safety guardrail blocked send: explicit testMode: true confirmation is required. Reach only sends test emails to your own test inbox.",
    };
  }

  const emailCheck = z.email().safeParse(params.to.trim());
  if (!emailCheck.success) {
    return {
      allowed: false,
      reason: "Safety guardrail blocked send: recipient is not a valid email address.",
    };
  }

  const recipient = emailCheck.data.toLowerCase();
  const recipientDomain = (recipient.split("@")[1]?.toLowerCase() ?? "").replace(/\.+$/, "");
  const blockedDomain = normalizeDomain(params.startupDomain);

  if (!blockedDomain || !blockedDomain.includes(".")) {
    return {
      allowed: false,
      reason:
        "Safety guardrail blocked send: valid startupDomain is required to verify recipient safety.",
    };
  }

  if (
    recipientDomain === blockedDomain ||
    recipientDomain.endsWith(`.${blockedDomain}`)
  ) {
    return {
      allowed: false,
      reason: `Safety guardrail blocked send: recipient (${recipient}) matches the target startup domain (${blockedDomain}). Enter your own test inbox email instead.`,
    };
  }

  const blockedEmails = new Set<string>();
  if (params.founderInferredEmail?.trim()) {
    blockedEmails.add(canonicalizeEmailForBlocklist(params.founderInferredEmail));
  }
  if (params.knownFounderEmails) {
    for (const email of params.knownFounderEmails) {
      if (email.trim()) blockedEmails.add(canonicalizeEmailForBlocklist(email));
    }
  }

  if (blockedEmails.has(canonicalizeEmailForBlocklist(recipient))) {
    return {
      allowed: false,
      reason: `Safety guardrail blocked send: recipient (${recipient}) matches a known founder email address. Reach never emails founders automatically.`,
    };
  }

  return { allowed: true };
}

// ---------------------------------------------------------------------------
// MIME Test Formatting Helpers
// ---------------------------------------------------------------------------

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildSafeTestMessage(input: SendSafeTestEmailInput): {
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
} {
  const prefix = `[Reach Test · ${input.startupName}]`;
  const subject = input.subject.startsWith(prefix)
    ? input.subject
    : `${prefix} ${input.subject}`;

  const bannerLines = [
    "================================================================",
    `REACH SAFE TEST MODE — Draft prepared for ${input.founderName} (${input.startupName})`,
    `Target startup domain: ${normalizeDomain(input.startupDomain)} (BLOCKED from sending)`,
    `Delivered ONLY to your test inbox: ${input.to}`,
    "================================================================",
  ].join("\n");

  const footer = `\n\n---\nSent via Reach Safe Test Mode. No email was sent to ${input.founderName} or ${normalizeDomain(input.startupDomain)}.`;

  const text = `${bannerLines}\n\n${input.body.trim()}${footer}`;

  const bodyHtml = input.body
    .trim()
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;line-height:1.6;color:#18181b;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`
    )
    .join("");

  const html = `<!doctype html>
<html>
  <body style="font-family:-apple-system,BlinkMacSystemFont,'Inter',sans-serif;background:#fafaf9;padding:24px;color:#18181b;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;overflow:hidden;">
      <div style="background:#fef3c7;border-bottom:1px solid #fde68a;padding:12px 18px;font-size:12px;color:#92400e;">
        <strong>REACH SAFE TEST MODE</strong> · Draft prepared for <strong>${escapeHtml(input.founderName)}</strong> at <strong>${escapeHtml(input.startupName)}</strong>. Sent only to <code>${escapeHtml(input.to)}</code>.
      </div>
      <div style="padding:22px 24px;font-size:15px;">
        ${bodyHtml}
      </div>
      <div style="background:#fafaf9;border-top:1px solid #e4e4e7;padding:12px 18px;font-size:12px;color:#71717a;">
        Header <code>X-Reach-Test-Mode: true</code> applied. Domain <code>${escapeHtml(normalizeDomain(input.startupDomain))}</code> is blocked from test sends.
      </div>
    </div>
  </body>
</html>`;

  return {
    subject,
    text,
    html,
    headers: {
      "X-Reach-Test-Mode": "true",
      "X-Reach-Intended-Founder": `${input.founderName} <${input.startupName}>`,
    },
  };
}

function resolveEnvSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  const port = Number(process.env.SMTP_PORT || "587");
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const from = process.env.SMTP_FROM?.trim() || undefined;

  const parsed = SmtpConfigSchema.safeParse({
    host,
    port: Number.isFinite(port) ? port : 587,
    secure,
    user,
    pass,
    from,
  });
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------
// Own-inbox policy for real SMTP delivery
// ---------------------------------------------------------------------------

/** Ports a user's SMTP server may be reached on (submission ports only). */
export const ALLOWED_SMTP_PORTS = new Set([465, 587, 2525]);

function addressOf(value: string | undefined): string | null {
  if (!value) return null;
  const angle = value.match(/<([^>]+)>/);
  const candidate = (angle ? angle[1] : value).trim().toLowerCase();
  return z.email().safeParse(candidate).success ? candidate : null;
}

/**
 * Addresses a real SMTP account may send test emails to: the account's own
 * login (when it is a valid email) plus verified/operator-allowed extras.
 * Caller-supplied `config.from` is NOT trusted unless `includeFrom: true`
 * (used only for server-controlled env SMTP config). Any other recipient is
 * refused, so the server cannot be used as a mail relay.
 */
export function ownInboxAddresses(
  config: SmtpConfig,
  extra: string[] = [],
  options: { includeFrom?: boolean } = {}
): Set<string> {
  const set = new Set<string>();
  const candidates = options.includeFrom
    ? [config.user, config.from, ...extra]
    : [config.user, ...extra];
  for (const value of candidates) {
    const address = addressOf(value);
    if (address) set.add(address);
  }
  return set;
}

function serverAllowedRecipients(): string[] {
  const raw = getServerEnv().SMTP_ALLOWED_RECIPIENTS ?? "";
  return raw
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Open an SMTP transport pinned to a checked public address of the host. */
async function createGuardedTransport(config: SmtpConfig) {
  const allowPrivate = getServerEnv().allowPrivateNetworkTargets;
  if (!allowPrivate && !ALLOWED_SMTP_PORTS.has(config.port)) {
    throw new BlockedTargetError(
      `SMTP port ${config.port} is not allowed. Use 465, 587 or 2525.`
    );
  }
  const address = await resolvePublicAddress(config.host, allowPrivate);
  return nodemailer.createTransport({
    host: address,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
    // Certificate and SNI are checked against the real hostname, not the pinned IP.
    tls: { servername: config.host },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

// ---------------------------------------------------------------------------
// Public Safe Test-Send API (Mode A: Zero-Config Ethereal, Mode B: User SMTP)
// ---------------------------------------------------------------------------

/**
 * Send a strictly guarded test email to the user's own test inbox (or Ethereal Email test inbox
 * with zero setup). Hard-blocks any attempt to email the target startup's domain or founder.
 */
export async function sendSafeTestEmail(
  rawInput: SendSafeTestEmailInput,
  options: {
    /** The signed-in user's verified address, also allowed as a recipient for their SMTP. */
    accountEmail?: string;
  } = {}
): Promise<SendSafeTestEmailResult> {
  // 1. Validate schema
  const parsed = SendSafeTestEmailInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      blocked: false,
      error: parsed.error.issues
        .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
        .join("; "),
    };
  }

  const input = parsed.data;

  // 2. Enforce hardcoded safety guardrail BEFORE creating any SMTP connection
  const verdict = validateSafeTestRecipient({
    to: input.to,
    startupDomain: input.startupDomain,
    founderInferredEmail: input.founderInferredEmail,
    knownFounderEmails: input.knownFounderEmails,
    testMode: input.testMode,
  });

  if (!verdict.allowed) {
    return {
      ok: false,
      blocked: true,
      error: verdict.reason ?? "Blocked by Reach safety guardrail.",
    };
  }

  const message = buildSafeTestMessage(input);
  const recipient = input.to.trim().toLowerCase();

  // Pick the SMTP account. A user's own account may only mail its own inbox.
  // The server's account may only mail the operator's allowed addresses;
  // anyone else gets an Ethereal preview instead (never delivered).
  let smtpConfig: SmtpConfig | null = null;
  if (input.smtpConfig) {
    const allowed = ownInboxAddresses(
      input.smtpConfig,
      options.accountEmail ? [options.accountEmail] : []
    );
    if (!allowed.has(recipient)) {
      const own = [...allowed][0];
      return {
        ok: false,
        blocked: true,
        error: own
          ? `Safety guardrail blocked send: test emails through your SMTP account can only go to your own inbox (${own}).`
          : "Safety guardrail blocked send: test emails through your SMTP account can only go to your own inbox. Use an email address as your SMTP username or sign in with a verified email.",
      };
    }
    smtpConfig = input.smtpConfig;
  } else {
    const envConfig = resolveEnvSmtpConfig();
    if (
      envConfig &&
      ownInboxAddresses(envConfig, serverAllowedRecipients(), { includeFrom: true }).has(recipient)
    ) {
      smtpConfig = envConfig;
    }
  }

  try {
    if (smtpConfig) {
      // Mode B: real SMTP, pinned to a checked public address
      const transporter = await createGuardedTransport(smtpConfig);

      const info = await transporter.sendMail({
        from: smtpConfig.from || `Reach Test Mode <${smtpConfig.user}>`,
        to: input.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        headers: message.headers,
      });

      const preview = nodemailer.getTestMessageUrl(info);

      return {
        ok: true,
        mode: "smtp",
        messageId: info.messageId,
        previewUrl: typeof preview === "string" ? preview : undefined,
        sentTo: input.to,
        sentAt: new Date().toISOString(),
      };
    }

    // Mode A: Zero-config Ethereal Email test inbox
    const testAccount = await nodemailer.createTestAccount();
    const transporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });

    const info = await transporter.sendMail({
      from: `Reach Test Mode <${testAccount.user}>`,
      to: input.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      headers: message.headers,
    });

    const preview = nodemailer.getTestMessageUrl(info);

    return {
      ok: true,
      mode: "ethereal",
      messageId: info.messageId,
      previewUrl: typeof preview === "string" ? preview : undefined,
      sentTo: input.to,
      sentAt: new Date().toISOString(),
    };
  } catch (error) {
    if (error instanceof BlockedTargetError) {
      return { ok: false, blocked: true, error: error.message };
    }
    const errMessage =
      error instanceof Error
        ? error.message
        : "Failed to deliver test email.";
    return {
      ok: false,
      blocked: false,
      error: errMessage,
    };
  }
}
