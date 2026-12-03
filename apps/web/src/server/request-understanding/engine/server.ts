import "server-only";
/* Yapay zekâ kullanım kaydı: bütün araçlar bağlantıyı buradan çözer, kayıt da buradan bağlanır (kurucu, 2026-12-03). */
import "@/server/ai/usage-log";
import {
  createEngineClient,
  DEFAULT_LUNA_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_REASONING_EFFORT,
  type BuyerInput,
  type EngineConfig,
  type ReasoningEffort,
} from "./client";
import type { Json } from "./contracts";

export type { BuyerInput } from "./client";

function parseReasoningEffort(raw?: string): ReasoningEffort {
  const value = raw?.trim().toLowerCase();
  if (value === "none" || value === "low" || value === "medium" || value === "high") {
    return value;
  }
  return DEFAULT_REASONING_EFFORT;
}

export function resolveEngineConfig(): EngineConfig {
  const enabled =
    process.env.TALEPO_LUNA_ENABLED === "true" ||
    process.env.TALEPO_ANALYSIS_ENABLED === "true";
  const apiKey =
    process.env.TALEPO_LUNA_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    "";
  const model = process.env.TALEPO_LUNA_MODEL?.trim() || DEFAULT_LUNA_MODEL;
  const baseUrl = process.env.TALEPO_LUNA_BASE_URL?.trim() || DEFAULT_OPENAI_BASE_URL;
  const reasoningEffort = parseReasoningEffort(process.env.TALEPO_LUNA_REASONING_EFFORT);
  return { enabled, apiKey, model, baseUrl, reasoningEffort };
}

export function engineStatus() {
  const c = resolveEngineConfig();
  return {
    configured: Boolean(c.apiKey.length >= 10 && !/\s/.test(c.apiKey)),
    enabled: c.enabled,
    requestComposerWired: true,
    reviewPending: false,
  };
}

export const checkEngineConnection = () =>
  createEngineClient(resolveEngineConfig()).checkConnection();

export const extractWithEngine = (buyer: BuyerInput) =>
  createEngineClient(resolveEngineConfig()).extract(buyer);

export const analyzeTopicsWithEngine = (buyer: BuyerInput) =>
  createEngineClient(resolveEngineConfig()).analyze(buyer);

export const questionWithEngine = (buyer: BuyerInput, control: Json) =>
  createEngineClient(resolveEngineConfig()).question(buyer, control);

export const interpretReplyWithEngine = (context: Json) =>
  createEngineClient(resolveEngineConfig()).interpret(context);
