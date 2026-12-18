import "server-only";

import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

import { AiToolUnavailable } from "./openai-json-core";
import { classifyMairaWith, MAIRA_TARGETS, type MairaAiVerdict } from "./maira-route-core";

/**
 * MAIRA YÖNLENDİRMESİ, SUNUCU TARAFI (kurucu, 2026-12-06). Yalnız kural
 * tabanlı yönlendiricinin emin olamadığı cümleler buraya gelir. Aynı cümle
 * bir kez sorulur (bellek önbelleği), günlük çağrı tavanlıdır; tavan dolunca
 * ya da bağlantı düşünce sayfa kuralların seçeneklerini gösterir.
 * `TALEPO_AI_MAIRA_ROUTE_ENABLED=false` yalnız bu adımı kapatır.
 */
const DAILY_CAP = Number(process.env.TALEPO_AI_MAIRA_ROUTE_DAILY_CAP ?? "3000") || 3000;
const CACHE_LIMIT = 3000;
const cache = new Map<string, MairaAiVerdict>();
let day = "";
let callsToday = 0;

function mairaRouteEnabled(config: Awaited<ReturnType<typeof resolveEngineConfig>>): boolean {
  const switchOn = process.env.TALEPO_AI_MAIRA_ROUTE_ENABLED?.trim().toLowerCase() !== "false";
  return switchOn && config.enabled && config.apiKey.length >= 10;
}

function spend(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    callsToday = 0;
  }
  if (callsToday >= DAILY_CAP) throw new AiToolUnavailable("disabled");
  callsToday += 1;
}

export async function classifyMairaText(text: string, allowed: readonly string[]): Promise<MairaAiVerdict> {
  const keys = [...new Set(allowed.filter((key) => key in MAIRA_TARGETS))].sort();
  const cacheKey = `${keys.join(",")}|${text.trim().toLocaleLowerCase("tr-TR").replace(/\s+/gu, " ").slice(0, 300)}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const config = await resolveEngineConfig();
  if (!mairaRouteEnabled(config)) throw new AiToolUnavailable("disabled");
  spend();
  const verdict = await classifyMairaWith(config, text, keys);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(cacheKey, verdict);
  /* Öğrenme kaydı: cümle yazılmaz, yalnız sonuç. */
  console.info("[maira-route]", JSON.stringify({ kind: verdict.kind, target: verdict.kind === "navigate" ? verdict.target : null }));
  return verdict;
}
