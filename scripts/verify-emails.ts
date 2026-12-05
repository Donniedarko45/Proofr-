import * as dns from "node:dns/promises";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const DNS_TIMEOUT_MS = 4000;
const CONCURRENCY = 5;

const CATCH_ALL_PRONE_MX_PATTERNS = [
  /cloudflare\.net$/i,
  /improvmx\.com$/i,
  /forwardemail\.net$/i,
  /mailgun\.org$/i,
  /migadu\.com$/i,
  /pobox\.com$/i,
  /registrar-servers\.com$/i,
];

interface StartupEntry {
  id: string;
  name: string;
  domain: string;
  sector: string;
  stage: string;
}

interface DatasetFile {
  startups: StartupEntry[];
}

interface TimeoutResult<T> {
  ok: boolean;
  value?: T;
  timedOut: boolean;
  errorCode?: string;
}

interface DomainBenchmarkResult {
  startupId: string;
  startupName: string;
  domain: string;
  sector: string;
  stage: string;
  hasMx: boolean;
  mxRecords: string[];
  provider: string;
  hasSpf: boolean;
  hasDmarc: boolean;
  isCatchAllLikely: boolean;
  confidence: "high" | "medium" | "low";
  status: "verified_mx" | "risky" | "invalid";
  latencyMs: number;
  checkedAt: string;
  notes: string;
}

function detectMailProvider(mxRecords: string[]): string {
  if (mxRecords.length === 0) return "No MX Records";
  const normalized = mxRecords.map((mx) =>
    mx.trim().toLowerCase().replace(/\.+$/, "")
  );
  const matchesAny = (patterns: RegExp[]) =>
    normalized.some((mx) => patterns.some((re) => re.test(mx)));

  if (
    matchesAny([
      /(?:^|\.)google\.com$/,
      /(?:^|\.)googlemail\.com$/,
      /aspmx\.l\.google\.com$/,
      /gmr-smtp-in\.l\.google\.com$/,
    ])
  ) {
    return "Google Workspace";
  }
  if (
    matchesAny([
      /(?:^|\.)mail\.protection\.outlook\.com$/,
      /(?:^|\.)outlook\.com$/,
      /(?:^|\.)microsoft\.com$/,
      /(?:^|\.)hotmail\.com$/,
    ])
  ) {
    return "Microsoft 365";
  }
  if (
    matchesAny([
      /(?:^|\.)zoho\.com$/,
      /(?:^|\.)zoho\.in$/,
      /(?:^|\.)zohomail\.com$/,
      /(?:^|\.)zoho\.eu$/,
      /(?:^|\.)zoho\.com\.au$/,
    ])
  ) {
    return "Zoho Mail";
  }
  if (matchesAny([/(?:^|\.)protonmail\.ch$/, /(?:^|\.)proton\.me$/])) {
    return "Proton";
  }
  if (matchesAny([/(?:^|\.)messagingengine\.com$/, /(?:^|\.)fastmail\.com$/])) {
    return "Fastmail";
  }
  if (
    matchesAny([
      /(?:^|\.)amazonses\.com$/,
      /inbound-smtp\.[a-z0-9-]+\.amazonaws\.com$/,
    ])
  ) {
    return "Amazon SES";
  }
  return "Custom Mail Server";
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<TimeoutResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<TimeoutResult<T>>((resolve) => {
    timer = setTimeout(() => {
      resolve({ ok: false, timedOut: true, errorCode: "ETIMEOUT" });
    }, timeoutMs);
  });

  const wrapped = promise
    .then((value): TimeoutResult<T> => ({ ok: true, value, timedOut: false }))
    .catch((err: unknown): TimeoutResult<T> => {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "DNS_ERROR";
      return { ok: false, timedOut: false, errorCode: code };
    });

  const result = await Promise.race([wrapped, timeoutPromise]);
  if (timer !== undefined) clearTimeout(timer);
  return result;
}

function flattenTxt(records: string[][]): string[] {
  return records.map((chunks) => chunks.join("").trim()).filter(Boolean);
}

async function checkStartupDomain(
  startup: StartupEntry
): Promise<DomainBenchmarkResult> {
  const domain = startup.domain.trim().toLowerCase();
  const startedAt = performance.now();

  const [mxRes, txtRes, dmarcRes] = await Promise.all([
    withTimeout(dns.resolveMx(domain), DNS_TIMEOUT_MS),
    withTimeout(dns.resolveTxt(domain), DNS_TIMEOUT_MS),
    withTimeout(dns.resolveTxt(`_dmarc.${domain}`), DNS_TIMEOUT_MS),
  ]);

  const latencyMs = Math.round(performance.now() - startedAt);
  const checkedAt = new Date().toISOString();

  const mxRecords =
    mxRes.ok && Array.isArray(mxRes.value)
      ? [...mxRes.value]
          .sort((a, b) => a.priority - b.priority)
          .map((r) => r.exchange.trim().toLowerCase().replace(/\.+$/, ""))
          .filter(Boolean)
      : [];

  const hasMx = mxRecords.length > 0;
  const provider = detectMailProvider(mxRecords);

  const rootTxt =
    txtRes.ok && Array.isArray(txtRes.value) ? flattenTxt(txtRes.value) : [];
  const spfRecord = rootTxt.find((txt) => /^v=spf1(?:\s|$)/i.test(txt));
  const hasSpf = Boolean(spfRecord);

  const dmarcTxt =
    dmarcRes.ok && Array.isArray(dmarcRes.value)
      ? flattenTxt(dmarcRes.value)
      : [];
  const dmarcRecord = dmarcTxt.find((txt) => /^v=dmarc1(?:\s|;|$)/i.test(txt));
  const hasDmarc = Boolean(dmarcRecord);

  const hasPermissiveSpf = Boolean(
    spfRecord && /(?:\+all|\?all)(?:\s|$)/i.test(spfRecord)
  );
  const usesCatchAllProneMx = mxRecords.some((mx) =>
    CATCH_ALL_PRONE_MX_PATTERNS.some((re) => re.test(mx))
  );
  const isCatchAllLikely =
    hasMx &&
    (usesCatchAllProneMx ||
      hasPermissiveSpf ||
      (provider === "Custom Mail Server" && !hasSpf && !hasDmarc));

  let status: "verified_mx" | "risky" | "invalid";
  let confidence: "high" | "medium" | "low";
  let notes: string;

  if (!hasMx) {
    status = mxRes.timedOut ? "risky" : "invalid";
    confidence = "low";
    notes = mxRes.timedOut
      ? `DNS MX lookup timed out after ${DNS_TIMEOUT_MS}ms.`
      : `No MX records found (${mxRes.errorCode ?? "ENODATA"}).`;
  } else if (isCatchAllLikely) {
    status = "risky";
    confidence = hasSpf || hasDmarc ? "medium" : "low";
    notes = `${provider} MX found (${mxRecords.length}); forwarding/permissive policy suggests catch-all routing may be active.`;
  } else if (hasSpf && hasDmarc) {
    status = "verified_mx";
    confidence = "high";
    notes = `${provider} MX (${mxRecords.length}) + SPF + DMARC verified via read-only DNS. Mailbox existence still requires confirmation.`;
  } else if (hasSpf || hasDmarc) {
    status = "verified_mx";
    confidence = "medium";
    notes = `${provider} MX (${mxRecords.length}) with ${hasSpf ? "SPF" : "DMARC"} verified via read-only DNS. Mailbox existence still requires confirmation.`;
  } else {
    status = "risky";
    confidence = "low";
    notes = `${provider} MX (${mxRecords.length}) found, but neither SPF nor DMARC TXT records were detected.`;
  }

  return {
    startupId: startup.id,
    startupName: startup.name,
    domain,
    sector: startup.sector,
    stage: startup.stage,
    hasMx,
    mxRecords,
    provider,
    hasSpf,
    hasDmarc,
    isCatchAllLikely,
    confidence,
    status,
    latencyMs,
    checkedAt,
    notes,
  };
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const current = nextIndex;
      nextIndex++;
      if (current >= items.length) return;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker()
  );
  await Promise.all(workers);
  return results;
}

function pct(count: number, total: number): number {
  if (total === 0) return 0;
  return Number(((count / total) * 100).toFixed(1));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(__dirname, "..");
  const datasetPath = path.join(rootDir, "src", "data", "startups.json");
  const outputPath = path.join(rootDir, "docs", "verification-sample.json");

  const raw = JSON.parse(await readFile(datasetPath, "utf8")) as DatasetFile;
  const startups = raw.startups;

  const overallStart = performance.now();
  const results = await runWithConcurrency(
    startups,
    CONCURRENCY,
    checkStartupDomain
  );
  const totalElapsedMs = Math.round(performance.now() - overallStart);

  const totalDomainsChecked = results.length;
  const validMxCount = results.filter((r) => r.hasMx).length;
  const spfCount = results.filter((r) => r.hasSpf).length;
  const dmarcCount = results.filter((r) => r.hasDmarc).length;
  const bothSpfAndDmarcCount = results.filter((r) => r.hasSpf && r.hasDmarc).length;
  const highConfidenceCount = results.filter((r) => r.confidence === "high").length;

  const providerCounts: Record<string, number> = {};
  const statusCounts: Record<"verified_mx" | "risky" | "invalid", number> = {
    verified_mx: 0,
    risky: 0,
    invalid: 0,
  };

  for (const r of results) {
    providerCounts[r.provider] = (providerCounts[r.provider] ?? 0) + 1;
    statusCounts[r.status]++;
  }

  const sortedProviders = Object.fromEntries(
    Object.entries(providerCounts).sort((a, b) =>
      b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])
    )
  );

  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const averageLatencyMs = Math.round(
    latencies.reduce((acc, ms) => acc + ms, 0) / Math.max(latencies.length, 1)
  );
  const medianLatencyMs = percentile(latencies, 50);
  const p95LatencyMs = percentile(latencies, 95);

  const report = {
    generatedAt: new Date().toISOString(),
    methodology: {
      mode: "read-only DNS (MX + SPF + DMARC)",
      smtpProbing: false,
      emailsSent: 0,
      paidApisUsed: 0,
      concurrency: CONCURRENCY,
      timeoutMs: DNS_TIMEOUT_MS,
    },
    summary: {
      totalDomainsChecked,
      validMxCount,
      validMxPercent: pct(validMxCount, totalDomainsChecked),
      spfCount,
      spfPercent: pct(spfCount, totalDomainsChecked),
      dmarcCount,
      dmarcPercent: pct(dmarcCount, totalDomainsChecked),
      bothSpfAndDmarcCount,
      bothSpfAndDmarcPercent: pct(bothSpfAndDmarcCount, totalDomainsChecked),
      highConfidenceCount,
      highConfidencePercent: pct(highConfidenceCount, totalDomainsChecked),
      statusCounts,
      providerCounts: sortedProviders,
      averageLatencyMs,
      medianLatencyMs,
      p95LatencyMs,
      totalElapsedMs,
    },
    domains: results,
  };

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    `Verified ${totalDomainsChecked} Indian startup domains in ${totalElapsedMs}ms (avg ${averageLatencyMs}ms/domain)`
  );
  console.log(
    `MX valid: ${validMxCount}/${totalDomainsChecked} (${report.summary.validMxPercent}%) | SPF: ${spfCount} (${report.summary.spfPercent}%) | DMARC: ${dmarcCount} (${report.summary.dmarcPercent}%)`
  );
  console.log("Providers:", sortedProviders);
  console.log(`Saved benchmark report to ${outputPath}`);
}

main().catch((error) => {
  console.error("Failed to run DNS verification benchmark:", error);
  process.exit(1);
});
