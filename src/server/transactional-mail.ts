import "server-only";
import nodemailer from "nodemailer";
import { getServerEnv } from "./env";
import { log } from "./log";

/** Account mail (email verification, password reset) through the operator's SMTP account. */

export function transactionalMailConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendAccountEmail(params: {
  to: string;
  subject: string;
  intro: string;
  actionLabel: string;
  actionUrl: string;
}): Promise<void> {
  const env = getServerEnv();
  if (!transactionalMailConfigured()) {
    if (env.NODE_ENV !== "production") {
      // Local development without SMTP: print the link so the flow can be tested.
      log.info("account email (not sent: SMTP not configured)", {
        subject: params.subject,
        actionUrl: params.actionUrl,
      });
      return;
    }
    log.error("account email not sent: SMTP is not configured", { subject: params.subject });
    throw new Error("Email delivery is not configured on this server.");
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE ?? env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });

  await transporter.sendMail({
    from: env.SMTP_FROM || `Reach <${env.SMTP_USER}>`,
    to: params.to,
    subject: params.subject,
    text: `${params.intro}\n\n${params.actionLabel}: ${params.actionUrl}\n\nIf you didn't ask for this, you can ignore this email.`,
    html: `<p>${escapeHtml(params.intro)}</p><p><a href="${escapeHtml(params.actionUrl)}">${escapeHtml(params.actionLabel)}</a></p><p style="color:#666">If you didn't ask for this, you can ignore this email.</p>`,
  });
}
