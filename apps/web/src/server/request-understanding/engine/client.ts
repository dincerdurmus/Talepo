/** Direct OpenAI API transport for Talepo request understanding (Luna). */
import { emitAiUsage, readOpenAiUsage } from "@/server/ai/usage-sink";

import { EngineError, parseModelJson, validateOutput, type Json, type Schema } from "./contracts";
import schemas from "./contracts.json";
import prompts from "./prompts.json";

export { EngineError } from "./contracts";

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
export const DEFAULT_LUNA_MODEL = "gpt-6-luna";
export const DEFAULT_REASONING_EFFORT = "medium" as const;

export type ReasoningEffort = "none" | "low" | "medium" | "high";

export type EngineConfig = {
  enabled: boolean;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  reasoningEffort?: ReasoningEffort;
  maxCompletionTokens?: number;
  timeoutMs?: number;
};

export type BuyerInput = {
  buyer_text: string;
  history: Json[];
  application_context: Record<string, Json>;
};

type Stage = keyof typeof schemas;

const SCHEMA_NAMES: Record<Exclude<Stage, "extract">, string> = {
  analyze: "talepo_analysis",
  question: "talepo_question",
  interpret: "talepo_interpret",
};

const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

const count = (v: unknown): number | null =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;

function resolveBaseUrl(raw?: string): URL {
  const value = (raw?.trim() || DEFAULT_OPENAI_BASE_URL).replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new EngineError("invalid_configuration");
  }
  const isLoopbackHttp =
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" && !isLoopbackHttp)
  ) {
    throw new EngineError("invalid_configuration");
  }
  return url;
}

function buildRouteUrl(baseUrl: URL, routePath: string): URL {
  const basePath = baseUrl.pathname.replace(/\/+$/, "");
  const normalizedRoute = routePath.startsWith("/") ? routePath : `/${routePath}`;
  return new URL(`${basePath}${normalizedRoute}`, baseUrl.origin);
}

export function createEngineClient(config: EngineConfig, fetcher: typeof fetch = fetch) {
  const model = config.model?.trim() || DEFAULT_LUNA_MODEL;
  const reasoningEffort: ReasoningEffort = config.reasoningEffort ?? DEFAULT_REASONING_EFFORT;
  const maxCompletionTokens = Math.min(16_384, Math.max(256, config.maxCompletionTokens ?? 8_192));
  const timeoutMs = Math.min(115_000, Math.max(1, config.timeoutMs ?? 110_000));

  async function apiRequest(routePath: string, body?: Record<string, unknown>) {
    if (!config.enabled) throw new EngineError("disabled");
    const apiKey = config.apiKey.trim();
    if (!apiKey || apiKey.length < 10 || /\s/.test(apiKey)) {
      throw new EngineError("not_configured");
    }
    const baseUrl = resolveBaseUrl(config.baseUrl);
    try {
      const literal = body ? JSON.stringify(body) : undefined;
      if (literal && Buffer.byteLength(literal) > 200_000) {
        throw new EngineError("input_too_large");
      }
      const response = await fetcher(buildRouteUrl(baseUrl, routePath), {
        method: body ? "POST" : "GET",
        cache: "no-store",
        redirect: "error",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        ...(literal ? { body: literal } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new EngineError(response.status === 429 ? "busy" : "unavailable");
      }
      const text = await response.text();
      if (text.length > 1_000_000 || text.includes(apiKey)) {
        throw new EngineError("invalid_response");
      }
      const parsed = parseModelJson(text);
      if (!object(parsed)) throw new EngineError("invalid_response");
      return parsed;
    } catch (error) {
      if (error instanceof EngineError) throw error;
      throw new EngineError("unavailable");
    }
  }

  async function runStage(
    stage: Stage,
    messages: Array<{ role: "system" | "developer" | "user"; content: string }>,
  ) {
    const responseFormat =
      stage === "extract"
        ? { type: "json_object" }
        : {
            type: "json_schema",
            json_schema: {
              name: SCHEMA_NAMES[stage],
              strict: true,
              schema: schemas[stage],
            },
          };

    const requestBody: Record<string, unknown> = {
      model,
      messages,
      max_completion_tokens: maxCompletionTokens,
      stream: false,
      store: false,
      service_tier: "default",
      response_format: responseFormat,
    };
    if (reasoningEffort !== "none") {
      requestBody.reasoning_effort = reasoningEffort;
    }

    /* Maliyet kaydı (kurucu, 2026-12-03): her aşama ayrı bir çağrıdır. */
    const startedAt = Date.now();
    let parsed: Record<string, unknown> | undefined;
    let output: ReturnType<typeof parseModelJson>;
    try {
      parsed = await apiRequest("/chat/completions", requestBody);
      const choices = Array.isArray(parsed.choices) ? parsed.choices : null;
      const first = choices && object(choices[0]) ? choices[0] : null;
      const message = first && object(first.message) ? first.message : null;
      if (!first || first.finish_reason !== "stop" || !message || typeof message.content !== "string") {
        throw new EngineError("invalid_response");
      }

      output = parseModelJson(message.content);
      validateOutput(output, schemas[stage] as Schema);
    } catch (error) {
      emitAiUsage({ feature: `luna_${stage}`, model, ...readOpenAiUsage(parsed), ok: false, durationMs: Date.now() - startedAt });
      throw error;
    }
    emitAiUsage({ feature: `luna_${stage}`, model, ...readOpenAiUsage(parsed), ok: true, durationMs: Date.now() - startedAt });
    const usage = object(parsed.usage) ? parsed.usage : {};
    return {
      output,
      usage: {
        inputTokens: count(usage.prompt_tokens),
        outputTokens: count(usage.completion_tokens),
        totalTokens: count(usage.total_tokens),
      },
    };
  }

  return {
    async health() {
      const result = await this.checkConnection();
      return {
        available: result.available,
        requestConfigured: true,
        imageConfigured: Boolean(config.apiKey.trim()),
      };
    },
    async checkConnection() {
      const parsed = await apiRequest(`/models/${encodeURIComponent(model)}`);
      if (parsed.id !== model) throw new EngineError("unavailable");
      return { ok: true as const, available: true as const };
    },
    extract: (buyer: BuyerInput) =>
      runStage("extract", [
        { role: "system", content: prompts.extract },
        { role: "user", content: JSON.stringify(buyer) },
      ]),
    analyze: (buyer: BuyerInput) =>
      runStage("analyze", [
        { role: "system", content: prompts.analyze },
        { role: "user", content: JSON.stringify(buyer) },
      ]),
    question: (buyer: BuyerInput, control: Json) =>
      runStage("question", [
        { role: "system", content: prompts.question },
        { role: "developer", content: JSON.stringify({ question_stage_control: control }) },
        { role: "user", content: JSON.stringify(buyer) },
      ]),
    interpret: (context: Json) =>
      runStage("interpret", [
        { role: "system", content: prompts.interpret },
        { role: "user", content: JSON.stringify(context) },
      ]),
  };
}
