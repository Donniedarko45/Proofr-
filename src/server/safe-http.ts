import "server-only";
import http from "node:http";
import https from "node:https";
import { assertAllowedUrl, createGuardedLookup, type UrlPolicy } from "./net-guard";

export interface SafePostJsonOptions {
  headers?: Record<string, string>;
  body: unknown;
  timeoutMs: number;
  policy: UrlPolicy;
  /** Largest response accepted, in bytes. */
  maxResponseBytes?: number;
}

export interface SafeJsonResponse {
  ok: boolean;
  status: number;
  json: unknown;
}

/**
 * POST JSON to a user-supplied endpoint with SSRF protection: https only (unless
 * private targets are allowed), the resolved address is checked at connect time,
 * redirects are not followed, and the response size and total time are capped.
 */
export async function safePostJson(
  rawUrl: string,
  options: SafePostJsonOptions
): Promise<SafeJsonResponse> {
  const url = assertAllowedUrl(rawUrl, options.policy);
  const payload = Buffer.from(JSON.stringify(options.body), "utf8");
  const maxBytes = options.maxResponseBytes ?? 1_000_000;
  const transport = url.protocol === "https:" ? https : http;

  return new Promise((resolve, reject) => {
    const request = transport.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(payload.length),
          Accept: "application/json",
          ...options.headers,
        },
        lookup: createGuardedLookup(options.policy.allowPrivate) as never,
        timeout: options.timeoutMs,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            request.destroy(new Error("Response too large."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json: unknown = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ ok: status >= 200 && status < 300, status, json });
        });
        response.on("error", reject);
      }
    );

    const deadline = setTimeout(() => request.destroy(new Error("Request timed out.")), options.timeoutMs);
    request.on("timeout", () => request.destroy(new Error("Request timed out.")));
    request.on("error", (error) => {
      clearTimeout(deadline);
      reject(error);
    });
    request.on("close", () => clearTimeout(deadline));
    request.end(payload);
  });
}
