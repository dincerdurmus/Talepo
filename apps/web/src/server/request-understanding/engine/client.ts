/** Private analysis-service transport. Provider configuration stays in the service. */
import { EngineError, parseModelJson, validateOutput, type Json, type Schema } from "./contracts";
import schemas from "./contracts.json";
export { EngineError } from "./contracts";
export type EngineConfig = { enabled: boolean; endpoint: string; token: string; timeoutMs?: number };
export type BuyerInput = { buyer_text: string; history: Json[]; application_context: Record<string, Json> };
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
export function createEngineClient(config: EngineConfig, fetcher: typeof fetch = fetch) {
  async function request(stage: string, body?: Record<string, unknown>) {
    if (!config.enabled) throw new EngineError("disabled");
    if (!config.endpoint || config.token.length < 32) throw new EngineError("not_configured");
    try {
      const url = new URL(config.endpoint);
      if (url.username || url.password || url.search || url.hash || !["", "/"].includes(url.pathname) ||
        (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))) throw new EngineError("invalid_configuration");
      const literal = body ? JSON.stringify(body) : undefined;
      if (literal && Buffer.byteLength(literal) > (stage === "image" ? 9_000_000 : 200_000)) throw new EngineError("input_too_large");
      const response = await fetcher(new URL("/v1/" + stage, url), {
        method: body ? "POST" : "GET", cache: "no-store", redirect: "error",
        headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
        ...(literal ? { body: literal } : {}),
        signal: AbortSignal.timeout(Math.min(115_000, Math.max(1, config.timeoutMs ?? 110_000))),
      });
      if (!response.ok) throw new EngineError(response.status === 429 ? "busy" : "unavailable");
      const text = await response.text();
      if (text.length > 1_000_000) throw new EngineError("invalid_response");
      const parsed = parseModelJson(text);
      if (!object(parsed) || parsed.ok !== true) throw new EngineError("invalid_response");
      return parsed;
    } catch (error) {
      if (error instanceof EngineError) throw error;
      throw new EngineError("unavailable");
    }
  }
  async function run(stage: keyof typeof schemas, body: Record<string, unknown>) {
    const result = await request(stage, body);
    validateOutput(result.output, schemas[stage] as Schema);
    const usage = object(result.usage) ? result.usage : {};
    return { output: result.output as Json, usage: { inputTokens: count(usage.inputTokens), outputTokens: count(usage.outputTokens), totalTokens: count(usage.totalTokens) } };
  }
  return {
    async health() {
      const result = await request("health");
      return { available: result.available === true, requestConfigured: result.requestConfigured === true, imageConfigured: result.imageConfigured === true };
    },
    async checkConnection() { const result = await request("check", {}); if (result.available !== true) throw new EngineError("unavailable"); return { ok: true as const, available: true as const }; },
    extract: (buyer: BuyerInput) => run("extract", { buyer }),
    analyze: (buyer: BuyerInput) => run("analyze", { buyer }),
    question: (buyer: BuyerInput, control: Json) => run("question", { buyer, control }),
    interpret: (context: Json) => run("interpret", { context }),
    async moderateImage(dataUrl: string, context: Record<string, string | null | undefined>): Promise<{ ok: true } | { ok: false; reason: "invalid" | "obscene" | "irrelevant"; message: string }> {
      const { result } = await request("image", { dataUrl, context });
      if (!object(result)) throw new EngineError("invalid_response");
      if (result.ok === true) return { ok: true };
      if (result.ok !== false || !["invalid", "obscene", "irrelevant"].includes(String(result.reason)) || typeof result.message !== "string") throw new EngineError("invalid_response");
      return { ok: false, reason: result.reason as "invalid" | "obscene" | "irrelevant", message: result.message };
    },
  };
}
