import "server-only";
import type { LlmConfig } from "@/lib/cv-parser";
import { getServerEnv } from "./env";
import { log } from "./log";
import { safePostJson } from "./safe-http";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ChatJsonOptions {
  temperature?: number;
  defaultTimeoutMs?: number;
}

/**
 * One JSON-mode chat completion against a local Ollama or an OpenAI-compatible
 * endpoint the user configured. Returns the message content, or null on any
 * failure so callers can fall back to the deterministic engine. All requests go
 * through the SSRF guard in safe-http.
 */
export async function callChatJson(
  config: LlmConfig,
  messages: ChatMessage[],
  options: ChatJsonOptions = {}
): Promise<string | null> {
  const env = getServerEnv();
  const policy = {
    allowPrivate: env.allowPrivateNetworkTargets,
    allowHttp: env.allowPrivateNetworkTargets,
  };
  const timeoutMs = config.timeoutMs ?? options.defaultTimeoutMs ?? 12_000;

  try {
    if (config.provider === "ollama") {
      const base = (config.baseUrl || "http://localhost:11434").replace(/\/+$/, "");
      const res = await safePostJson(`${base}/api/chat`, {
        timeoutMs,
        policy,
        body: {
          model: config.model || "llama3.2",
          stream: false,
          format: "json",
          messages,
        },
      });
      if (!res.ok) return null;
      const data = res.json as { message?: { content?: string }; response?: string } | null;
      return data?.message?.content ?? data?.response ?? null;
    }

    if (config.provider === "byok") {
      if (!config.apiKey || !config.baseUrl) return null;
      const base = config.baseUrl.replace(/\/+$/, "");
      const res = await safePostJson(`${base}/chat/completions`, {
        timeoutMs,
        policy,
        headers: { Authorization: `Bearer ${config.apiKey}` },
        body: {
          model: config.model || "gpt-4o-mini",
          temperature: options.temperature ?? 0.4,
          response_format: { type: "json_object" },
          messages,
        },
      });
      if (!res.ok) return null;
      const data = res.json as { choices?: Array<{ message?: { content?: string } }> } | null;
      return data?.choices?.[0]?.message?.content ?? null;
    }

    return null;
  } catch (error) {
    // Blocked targets, timeouts and network errors all fall back to the local engine.
    log.warn("llm call failed", { provider: config.provider, error });
    return null;
  }
}
