import { beforeEach, describe, expect, it, vi } from "vitest";

const dnsMocks = vi.hoisted(() => ({
  resolveMx: vi.fn(),
  resolveTxt: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  resolveMx: dnsMocks.resolveMx,
  resolveTxt: dnsMocks.resolveTxt,
}));

import { POST as postVerifyEmailRoute } from "@/app/api/verify-email/route";
import {
  detectMailProvider,
  generateEmailCandidates,
  isValidEmailSyntax,
  normalizeDomain,
  verifyDomainAndEmail,
} from "@/lib/email-verifier";
import { EmailVerificationResultSchema } from "@/lib/types";

describe("generateEmailCandidates & normalization", () => {
  it("generates ranked work-email permutations for a founder name and domain", () => {
    const candidates = generateEmailCandidates("Pratyush Kumar", "sarvam.ai");
    expect(candidates).toHaveLength(5);
    expect(candidates.map((c) => c.email)).toEqual([
      "pratyush@sarvam.ai",
      "pratyush.kumar@sarvam.ai",
      "pkumar@sarvam.ai",
      "pratyushk@sarvam.ai",
      "kumar@sarvam.ai",
    ]);
    expect(candidates.map((c) => c.pattern)).toEqual([
      "first@domain",
      "first.last@domain",
      "flast@domain",
      "firstl@domain",
      "last@domain",
    ]);
    expect(candidates.map((c) => c.priority)).toEqual([1, 2, 3, 4, 5]);
  });

  it("normalizes accents, honorifics, punctuation, extra whitespace, and full URLs", () => {
    const candidates = generateEmailCandidates(
      "  Dr. José   Álvarez-O'Connor  ",
      "https://www.Example.AI/careers "
    );
    expect(candidates[0].email).toBe("jose@example.ai");
    expect(candidates[1].email).toBe("jose.oconnor@example.ai");
    expect(candidates[2].email).toBe("joconnor@example.ai");
    expect(candidates[3].email).toBe("joseo@example.ai");
    expect(candidates[4].email).toBe("oconnor@example.ai");
  });

  it("handles single-name founders and rejects blank/invalid inputs cleanly", () => {
    const single = generateEmailCandidates("Madhavan", "startup.in");
    expect(single).toHaveLength(1);
    expect(single[0].email).toBe("madhavan@startup.in");

    expect(generateEmailCandidates("", "sarvam.ai")).toEqual([]);
    expect(generateEmailCandidates("Pratyush Kumar", "not-a-domain")).toEqual([]);
    expect(normalizeDomain("https://www.Sarvam.AI/about")).toBe("sarvam.ai");
  });
});

describe("detectMailProvider", () => {
  it("identifies major business mail providers and fallback states", () => {
    expect(detectMailProvider(["aspmx.l.google.com", "smtp.google.com"])).toBe(
      "Google Workspace"
    );
    expect(detectMailProvider(["aspmx2.googlemail.com"])).toBe(
      "Google Workspace"
    );
    expect(
      detectMailProvider(["finbox-in.mail.protection.outlook.com"])
    ).toBe("Microsoft 365");
    expect(detectMailProvider(["mx.zoho.in", "mx2.zoho.in"])).toBe("Zoho Mail");
    expect(detectMailProvider(["mail.protonmail.ch"])).toBe("Proton");
    expect(detectMailProvider(["in1-smtp.messagingengine.com"])).toBe(
      "Fastmail"
    );
    expect(
      detectMailProvider(["inbound-smtp.us-east-1.amazonaws.com"])
    ).toBe("Amazon SES");
    expect(
      detectMailProvider(["mxa-00a5d002.gslb.pphosted.com"])
    ).toBe("Custom Mail Server");
    expect(detectMailProvider([])).toBe("No MX Records");
  });
});

describe("isValidEmailSyntax", () => {
  it("accepts valid work emails and rejects malformed addresses", () => {
    expect(isValidEmailSyntax("pratyush@sarvam.ai")).toBe(true);
    expect(isValidEmailSyntax("first.last+tag@sub.startup.co.in")).toBe(true);

    expect(isValidEmailSyntax("not-an-email")).toBe(false);
    expect(isValidEmailSyntax("bad..dots@sarvam.ai")).toBe(false);
    expect(isValidEmailSyntax(".leading@sarvam.ai")).toBe(false);
    expect(isValidEmailSyntax("user@localhost")).toBe(false);
    expect(isValidEmailSyntax("user name@sarvam.ai")).toBe(false);
  });
});

describe("verifyDomainAndEmail (mocked DNS)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns high-confidence verified_mx when MX, SPF, and DMARC all pass", async () => {
    dnsMocks.resolveMx.mockResolvedValue([
      { priority: 10, exchange: "alt1.aspmx.l.google.com." },
      { priority: 1, exchange: "aspmx.l.google.com." },
    ]);
    dnsMocks.resolveTxt.mockImplementation(async (hostname: string) => {
      if (hostname === "_dmarc.sarvam.ai") {
        return [["v=DMARC1; p=reject; rua=mailto:dmarc@sarvam.ai"]];
      }
      return [["v=spf1 include:_spf.google.com ~all"]];
    });

    const result = await verifyDomainAndEmail("pratyush@sarvam.ai", "first@domain");
    expect(EmailVerificationResultSchema.safeParse(result).success).toBe(true);
    expect(result.syntaxValid).toBe(true);
    expect(result.hasMx).toBe(true);
    expect(result.mxRecords).toEqual([
      "aspmx.l.google.com",
      "alt1.aspmx.l.google.com",
    ]);
    expect(result.hasSpf).toBe(true);
    expect(result.hasDmarc).toBe(true);
    expect(result.isCatchAllLikely).toBe(false);
    expect(result.confidence).toBe("high");
    expect(result.status).toBe("verified_mx");
    expect(result.notes).toContain("Google Workspace");
    expect(result.notes).toMatch(/mailbox/i);
  });

  it("returns medium-confidence verified_mx when MX + SPF exist without DMARC", async () => {
    dnsMocks.resolveMx.mockResolvedValue([
      { priority: 1, exchange: "smtp.google.com" },
    ]);
    dnsMocks.resolveTxt.mockImplementation(async (hostname: string) => {
      if (hostname.startsWith("_dmarc.")) {
        throw Object.assign(new Error("ENODATA"), { code: "ENODATA" });
      }
      return [["v=spf1 include:_spf.google.com -all"]];
    });

    const result = await verifyDomainAndEmail("founder@seekho.in");
    expect(result.hasMx).toBe(true);
    expect(result.hasSpf).toBe(true);
    expect(result.hasDmarc).toBe(false);
    expect(result.confidence).toBe("medium");
    expect(result.status).toBe("verified_mx");
  });

  it("flags risky & isCatchAllLikely for forwarding MX or permissive SPF", async () => {
    dnsMocks.resolveMx.mockResolvedValue([
      { priority: 10, exchange: "route1.mx.cloudflare.net" },
    ]);
    dnsMocks.resolveTxt.mockImplementation(async (hostname: string) => {
      if (hostname.startsWith("_dmarc.")) return [["v=DMARC1; p=none"]];
      return [["v=spf1 include:_spf.mx.cloudflare.net ?all"]];
    });

    const result = await verifyDomainAndEmail("founder@indie.dev");
    expect(result.hasMx).toBe(true);
    expect(result.isCatchAllLikely).toBe(true);
    expect(result.status).toBe("risky");
    expect(result.confidence).toBe("medium");
  });

  it("marks domain invalid when no MX records exist", async () => {
    dnsMocks.resolveMx.mockRejectedValue(
      Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" })
    );
    dnsMocks.resolveTxt.mockRejectedValue(
      Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" })
    );

    const result = await verifyDomainAndEmail("founder@no-such-domain.invalid");
    expect(result.syntaxValid).toBe(true);
    expect(result.hasMx).toBe(false);
    expect(result.mxRecords).toEqual([]);
    expect(result.status).toBe("invalid");
    expect(result.confidence).toBe("low");
    expect(result.notes).toContain("ENOTFOUND");
  });

  it("short-circuits invalid email syntax without issuing DNS queries", async () => {
    const result = await verifyDomainAndEmail("bad-email-format");
    expect(result.syntaxValid).toBe(false);
    expect(result.status).toBe("invalid");
    expect(result.confidence).toBe("low");
    expect(dnsMocks.resolveMx).not.toHaveBeenCalled();
    expect(dnsMocks.resolveTxt).not.toHaveBeenCalled();
  });

  it("rejects internal, local, arpa, single-label, and IP-literal hosts without issuing DNS queries", async () => {
    for (const target of [
      "admin@service.local",
      "ops@metadata.google.internal",
      "dev@app.localhost",
      "ptr@1.0.0.127.in-addr.arpa",
      "user@intranet",
      "user@127.0.0.1",
      "user@169.254.169.254",
    ]) {
      const result = await verifyDomainAndEmail(target);
      expect(result.status, target).toBe("invalid");
      expect(result.hasMx, target).toBe(false);
    }
    expect(dnsMocks.resolveMx).not.toHaveBeenCalled();
    expect(dnsMocks.resolveTxt).not.toHaveBeenCalled();
  });
});

describe("POST /api/verify-email route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dnsMocks.resolveMx.mockResolvedValue([
      { priority: 1, exchange: "smtp.google.com" },
    ]);
    dnsMocks.resolveTxt.mockImplementation(async (hostname: string) => {
      if (hostname.startsWith("_dmarc.")) return [["v=DMARC1; p=quarantine"]];
      return [["v=spf1 include:_spf.google.com ~all"]];
    });
  });

  it("derives candidates from founderName + domain and verifies the primary email", async () => {
    const res = await postVerifyEmailRoute(
      new Request("http://localhost:3000/api/verify-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          founderName: "Vivek Raghavan",
          domain: "sarvam.ai",
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.provider).toBe("Google Workspace");
    expect(body.candidates).toHaveLength(5);
    expect(body.verification.email).toBe("vivek@sarvam.ai");
    expect(body.verification.pattern).toBe("first@domain");
    expect(body.verification.status).toBe("verified_mx");
    expect(body.verification.confidence).toBe("high");
  });

  it("verifies a directly provided email address without founderName", async () => {
    const res = await postVerifyEmailRoute(
      new Request("http://localhost:3000/api/verify-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "mukund@emergent.sh" }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.verification.email).toBe("mukund@emergent.sh");
    expect(body.provider).toBe("Google Workspace");
    expect(body.candidates).toEqual([]);
  });

  it("returns 400 and skips DNS for internal/local/IP-literal domains", async () => {
    for (const payload of [
      { email: "ops@metadata.google.internal" },
      { email: "dev@printer.local" },
      { email: "test@sub.localhost" },
      { email: "ptr@1.0.0.127.in-addr.arpa" },
      { email: "user@127.0.0.1" },
      { founderName: "Alice", domain: "intranet" },
    ]) {
      const res = await postVerifyEmailRoute(
        new Request("http://localhost:3000/api/verify-email", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        })
      );
      expect(res.status, JSON.stringify(payload)).toBe(400);
    }
    expect(dnsMocks.resolveMx).not.toHaveBeenCalled();
    expect(dnsMocks.resolveTxt).not.toHaveBeenCalled();
  });

  it("returns 400 when neither email nor founderName+domain is supplied", async () => {
    const res = await postVerifyEmailRoute(
      new Request("http://localhost:3000/api/verify-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ founderName: "Only Name" }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error).toBeTruthy();
  });
});
