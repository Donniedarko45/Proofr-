import nodemailer, { type Transporter } from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as sendTestPost } from "@/app/api/send-test/route";
import {
  ownInboxAddresses,
  sendSafeTestEmail,
  validateSafeTestRecipient,
} from "../mailer";

// SMTP hosts are resolved and pinned before connecting; stub DNS for the fake host.
vi.mock("@/server/net-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/net-guard")>()),
  resolvePublicAddress: vi.fn(async () => "203.0.113.10"),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Safe Test-Send Guardrail (validateSafeTestRecipient)", () => {
  it("BLOCKS sending when testMode is false or omitted", () => {
    const missing = validateSafeTestRecipient({
      to: "kartik.test@example.com",
      startupDomain: "sarvam.ai",
    });
    expect(missing.allowed).toBe(false);
    expect(missing.reason).toMatch(/testMode/i);

    const explicitFalse = validateSafeTestRecipient({
      to: "kartik.test@example.com",
      startupDomain: "sarvam.ai",
      testMode: false,
    });
    expect(explicitFalse.allowed).toBe(false);
  });

  it("BLOCKS sending to the target startup's domain or subdomain", () => {
    const exactDomain = validateSafeTestRecipient({
      to: "vivek@sarvam.ai",
      startupDomain: "https://www.sarvam.ai/",
      testMode: true,
    });
    expect(exactDomain.allowed).toBe(false);
    expect(exactDomain.reason).toMatch(/sarvam\.ai/i);

    const subDomain = validateSafeTestRecipient({
      to: "hiring@eng.sarvam.ai",
      startupDomain: "sarvam.ai",
      testMode: true,
    });
    expect(subDomain.allowed).toBe(false);
  });

  it("BLOCKS sending to any known or inferred founder email regardless of domain", () => {
    const inferredMatch = validateSafeTestRecipient({
      to: "vivek.founder@gmail.com",
      startupDomain: "sarvam.ai",
      founderInferredEmail: "vivek.founder@gmail.com",
      testMode: true,
    });
    expect(inferredMatch.allowed).toBe(false);
    expect(inferredMatch.reason).toMatch(/founder email/i);

    const knownListMatch = validateSafeTestRecipient({
      to: "founder@otherdomain.io",
      startupDomain: "sarvam.ai",
      knownFounderEmails: ["founder@otherdomain.io"],
      testMode: true,
    });
    expect(knownListMatch.allowed).toBe(false);
  });

  it("BLOCKS trailing-dot startupDomain and +tag plus-addressing bypasses", () => {
    const trailingDot = validateSafeTestRecipient({
      to: "harshil@razorpay.com",
      startupDomain: "razorpay.com.",
      testMode: true,
    });
    expect(trailingDot.allowed).toBe(false);

    const plusTag = validateSafeTestRecipient({
      to: "harshil+outreach@gmail.com",
      startupDomain: "razorpay.com",
      knownFounderEmails: ["harshil@gmail.com"],
      testMode: true,
    });
    expect(plusTag.allowed).toBe(false);
    expect(plusTag.reason).toMatch(/founder email/i);
    expect(plusTag.reason).toContain("Reach");
    expect(plusTag.reason).not.toContain("Proofr");
  });

  it("ALLOWS sending to user's own test inbox when testMode is true and domain differs", () => {
    const verdict = validateSafeTestRecipient({
      to: "kartik.test@example.com",
      startupDomain: "sarvam.ai",
      founderInferredEmail: "vivek@sarvam.ai",
      testMode: true,
    });
    expect(verdict.allowed).toBe(true);
  });
});

describe("sendSafeTestEmail", () => {
  it("delivers via zero-config Ethereal test account with X-Reach-Test-Mode header and previewUrl", async () => {
    const sendMailMock = vi.fn().mockResolvedValue({
      messageId: "<test-msg-123@ethereal.email>",
    });
    vi.spyOn(nodemailer, "createTestAccount").mockResolvedValue({
      user: "reach.test@ethereal.email",
      pass: "secret-pass",
      smtp: { host: "smtp.ethereal.email", port: 587, secure: false },
      imap: { host: "imap.ethereal.email", port: 993, secure: true },
      pop3: { host: "pop3.ethereal.email", port: 995, secure: true },
      web: "https://ethereal.email",
    });
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: sendMailMock,
    } as unknown as Transporter);
    vi.spyOn(nodemailer, "getTestMessageUrl").mockReturnValue(
      "https://ethereal.email/message/abc123"
    );

    const res = await sendSafeTestEmail({
      to: "evaluator@example.com",
      subject: "IIT Delhi · VaaniStream -> Sarvam AI",
      body: "Hi Vivek, quick test body.",
      founderName: "Vivek Raghavan",
      startupName: "Sarvam AI",
      startupDomain: "sarvam.ai",
      founderInferredEmail: "vivek@sarvam.ai",
      testMode: true,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe("ethereal");
      expect(res.previewUrl).toBe("https://ethereal.email/message/abc123");
      expect(res.sentTo).toBe("evaluator@example.com");
      expect(res.messageId).toBe("<test-msg-123@ethereal.email>");
    }

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mailArgs = sendMailMock.mock.calls[0][0];
    expect(mailArgs.headers["X-Reach-Test-Mode"]).toBe("true");
    expect(mailArgs.headers["X-Reach-Intended-Founder"]).toBe("Vivek Raghavan <Sarvam AI>");
    expect(mailArgs.subject).toContain("[Reach Test · Sarvam AI]");
    expect(mailArgs.text).toContain("REACH SAFE TEST MODE");
    expect(mailArgs.text).not.toContain("PROOFR");
    expect(mailArgs.html).toContain("REACH SAFE TEST MODE");
    expect(mailArgs.html).toContain("Vivek Raghavan");
  });

  it("delivers via optional user SMTP when smtpConfig is supplied", async () => {
    const sendMailMock = vi.fn().mockResolvedValue({
      messageId: "<smtp-msg-999@custom.smtp>",
    });
    const createTestAccountSpy = vi.spyOn(nodemailer, "createTestAccount");
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: sendMailMock,
    } as unknown as Transporter);
    vi.spyOn(nodemailer, "getTestMessageUrl").mockReturnValue(false);

    const res = await sendSafeTestEmail({
      to: "mailer@example.org",
      subject: "Test via custom SMTP",
      body: "Hi Nishant, checking delivery.",
      founderName: "Nishant Modak",
      startupName: "Last9",
      startupDomain: "last9.io",
      testMode: true,
      smtpConfig: {
        host: "smtp.example.org",
        port: 587,
        secure: false,
        user: "mailer@example.org",
        pass: "test-password",
      },
    });

    expect(createTestAccountSpy).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe("smtp");
      expect(res.previewUrl).toBeUndefined();
      expect(res.messageId).toBe("<smtp-msg-999@custom.smtp>");
    }
  });

  it("refuses to relay through a user's SMTP account to anyone but its own inbox", async () => {
    const createTransportSpy = vi.spyOn(nodemailer, "createTransport");

    const res = await sendSafeTestEmail({
      to: "someone-else@example.com",
      subject: "Relay attempt",
      body: "Hi, this should never leave the server.",
      founderName: "Nishant Modak",
      startupName: "Last9",
      startupDomain: "last9.io",
      testMode: true,
      smtpConfig: {
        host: "smtp.example.org",
        port: 587,
        secure: false,
        user: "mailer@example.org",
        pass: "test-password",
      },
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.blocked).toBe(true);
      expect(res.error).toContain("mailer@example.org");
    }
    expect(createTransportSpy).not.toHaveBeenCalled();
  });

  it("does NOT trust caller-supplied smtpConfig.from to bypass own-inbox policy", async () => {
    const createTransportSpy = vi.spyOn(nodemailer, "createTransport");

    const res = await sendSafeTestEmail({
      to: "victim@unrelated-company.com",
      subject: "Relay via forged from",
      body: "Should be blocked.",
      founderName: "Nishant Modak",
      startupName: "Last9",
      startupDomain: "last9.io",
      testMode: true,
      smtpConfig: {
        host: "smtp.sendgrid.net",
        port: 587,
        secure: false,
        user: "apikey",
        pass: "sg-key",
        from: "victim@unrelated-company.com",
      },
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.blocked).toBe(true);
    }
    expect(createTransportSpy).not.toHaveBeenCalled();

    // ownInboxAddresses only includes config.from when explicitly opted in (env SMTP).
    const baseConfig = {
      host: "smtp.sendgrid.net",
      port: 587,
      secure: false,
      user: "apikey",
      pass: "sg-key",
      from: "ops@reach.example",
    };
    expect(ownInboxAddresses(baseConfig).has("ops@reach.example")).toBe(false);
    expect(ownInboxAddresses(baseConfig, ["verified@user.example"]).has("verified@user.example")).toBe(true);
    expect(ownInboxAddresses(baseConfig, [], { includeFrom: true }).has("ops@reach.example")).toBe(true);
  });

  it("pins the SMTP connection to the resolved address and checks TLS against the hostname", async () => {
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: "<pinned@smtp>" });
    const createTransportSpy = vi
      .spyOn(nodemailer, "createTransport")
      .mockReturnValue({ sendMail: sendMailMock } as unknown as Transporter);
    vi.spyOn(nodemailer, "getTestMessageUrl").mockReturnValue(false);

    await sendSafeTestEmail({
      to: "Mailer@Example.org",
      subject: "Pinned",
      body: "Checking the connection target.",
      founderName: "Nishant Modak",
      startupName: "Last9",
      startupDomain: "last9.io",
      testMode: true,
      smtpConfig: {
        host: "smtp.example.org",
        port: 587,
        secure: false,
        user: "mailer@example.org",
        pass: "test-password",
      },
    });

    const options = createTransportSpy.mock.calls[0][0] as {
      host: string;
      tls: { servername: string };
    };
    expect(options.host).toBe("203.0.113.10");
    expect(options.tls.servername).toBe("smtp.example.org");
  });

  it("never calls nodemailer when safety guardrail rejects the recipient", async () => {
    const createTestAccountSpy = vi.spyOn(nodemailer, "createTestAccount");
    const createTransportSpy = vi.spyOn(nodemailer, "createTransport");

    const res = await sendSafeTestEmail({
      to: "vivek@sarvam.ai",
      subject: "Blocked send",
      body: "Should never be sent.",
      founderName: "Vivek Raghavan",
      startupName: "Sarvam AI",
      startupDomain: "sarvam.ai",
      testMode: true,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.blocked).toBe(true);
    }
    expect(createTestAccountSpy).not.toHaveBeenCalled();
    expect(createTransportSpy).not.toHaveBeenCalled();
  });
});

describe("POST /api/send-test", () => {
  it("returns 403 blocked when targeting the startup domain or missing testMode", async () => {
    const req = new Request("http://localhost/api/send-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: "vivek@sarvam.ai",
        subject: "Hi Vivek",
        body: "Hello",
        founderName: "Vivek Raghavan",
        startupName: "Sarvam AI",
        startupDomain: "sarvam.ai",
        testMode: true,
      }),
    });

    const res = await sendTestPost(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.blocked).toBe(true);
    expect(data.error).toContain("Reach");
    expect(data.error).not.toContain("Proofr");
  });

  it("returns 413 when request body exceeds 256 KB cap", async () => {
    const req = new Request("http://localhost/api/send-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: "my.inbox@example.com",
        subject: "Oversized",
        body: "a".repeat(300 * 1024),
        founderName: "Vivek Raghavan",
        startupName: "Sarvam AI",
        startupDomain: "sarvam.ai",
        testMode: true,
      }),
    });

    const res = await sendTestPost(req);
    expect(res.status).toBe(413);
  });

  it("returns 200 with Ethereal previewUrl on valid safe test send", async () => {
    vi.spyOn(nodemailer, "createTestAccount").mockResolvedValue({
      user: "proofr.route@ethereal.email",
      pass: "secret",
      smtp: { host: "smtp.ethereal.email", port: 587, secure: false },
      imap: { host: "imap.ethereal.email", port: 993, secure: true },
      pop3: { host: "pop3.ethereal.email", port: 995, secure: true },
      web: "https://ethereal.email",
    });
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: vi.fn().mockResolvedValue({ messageId: "<route-1@ethereal>" }),
    } as unknown as Transporter);
    vi.spyOn(nodemailer, "getTestMessageUrl").mockReturnValue(
      "https://ethereal.email/message/route-1"
    );

    const req = new Request("http://localhost/api/send-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: "my.inbox@example.com",
        subject: "Founding Engineer -> Sarvam AI",
        body: "Hi Vivek, quick test email.",
        founderName: "Vivek Raghavan",
        startupName: "Sarvam AI",
        startupDomain: "sarvam.ai",
        testMode: true,
      }),
    });

    const res = await sendTestPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.mode).toBe("ethereal");
    expect(data.previewUrl).toBe("https://ethereal.email/message/route-1");
  });
});
