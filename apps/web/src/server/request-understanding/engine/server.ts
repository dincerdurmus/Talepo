import "server-only";
import { readMairaSettings } from "@/server/admin/maira-settings";
import { mairaModel } from "@/server/ai/maira-model";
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

export function engineConfigFromSettings(settings: { apiKey: string | null; locked: boolean }): EngineConfig {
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
  // A panel key is always bound to the official service. Never forward it to
  // a custom deployment. An explicit operator switch still takes precedence.
  if (settings.locked) return { enabled: false, apiKey: "", model, baseUrl: DEFAULT_OPENAI_BASE_URL };
  if (settings.apiKey) {
    const disabled = !enabled && (process.env.TALEPO_LUNA_ENABLED === "false" || process.env.TALEPO_ANALYSIS_ENABLED === "false");
    return { enabled: !disabled, apiKey: settings.apiKey, model, baseUrl: DEFAULT_OPENAI_BASE_URL, reasoningEffort };
  }
  return { enabled, apiKey, model, baseUrl, reasoningEffort };
}

export async function resolveEngineConfig(): Promise<EngineConfig> {
  return engineConfigFromSettings(await readMairaSettings());
}

export async function engineStatus() {
  const c = await resolveEngineConfig();
  return {
    configured: Boolean(c.apiKey.length >= 10 && !/\s/.test(c.apiKey)),
    enabled: c.enabled,
    requestComposerWired: true,
    reviewPending: false,
  };
}

export const checkEngineConnection = async () =>
  createEngineClient({ ...await resolveEngineConfig(), timeoutMs: 8000 }).checkConnection();

export async function extractWithEngine(buyer: BuyerInput) {
  const config = await resolveEngineConfig();
  return createEngineClient(buyer.history.length ? config : mairaModel(config, buyer.buyer_text)).extract(buyer);
}

export const analyzeTopicsWithEngine = async (buyer: BuyerInput) =>
  createEngineClient(await resolveEngineConfig()).analyze(buyer);

export const questionWithEngine = async (buyer: BuyerInput, control: Json) =>
  createEngineClient(await resolveEngineConfig()).question(buyer, control);

export const interpretReplyWithEngine = async (context: Json) =>
  createEngineClient(await resolveEngineConfig()).interpret(context);
