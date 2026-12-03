/**
 * PRO ARAÇLARI İÇİN TEK OPENAI ÇAĞRISI (kurucu, 2026-12-03: "yapay zekâyı
 * Pro araçlarda da kullanalım"). Teklif taslağı, talep özeti ve firma
 * kurulumu aynı yoldan konuşur: sitede zaten canlı olan bağlantı
 * (`TALEPO_LUNA_*`), katı şemalı JSON cevabı, kısa zaman aşımı ve bir
 * kesici. Bağlantı düşerse araç "şu an yazılamadı" der; sayfa çalışmaya
 * devam eder. `server-only` bilerek yok: çevrimdışı testler sahte `fetch`
 * ile bu dosyayı doğrudan çağırır; istemci paketine girmesini derleme
 * sınırı doğrulayıcısı (`@/server/` yasağı) engeller.
 */

import { emitAiUsage, readOpenAiUsage } from "./usage-sink";

export type OpenAiJsonConfig = {
  enabled: boolean;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  reasoningEffort?: "none" | "low" | "medium" | "high";
};

export class AiToolUnavailable extends Error {
  constructor(public readonly code: "disabled" | "unavailable" | "invalid") {
    super(code);
    this.name = "AiToolUnavailable";
  }
}

const BREAKER_FAILURES = 3;
const BREAKER_OPEN_MS = 120_000;
let consecutiveFailures = 0;
let breakerOpenUntil = 0;

/** Yalnız testler için: kesiciyi sıfırlar. */
export function resetAiToolStateForTests(): void {
  consecutiveFailures = 0;
  breakerOpenUntil = 0;
}

export async function callOpenAiJson(
  config: OpenAiJsonConfig,
  input: {
    name: string;
    system: string;
    user: string;
    schema: Record<string, unknown>;
    maxTokens?: number;
    timeoutMs?: number;
  },
  fetcher: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  if (!config.enabled || config.apiKey.trim().length < 10) throw new AiToolUnavailable("disabled");
  if (Date.now() < breakerOpenUntil) throw new AiToolUnavailable("unavailable");
  const body: Record<string, unknown> = {
    model: config.model?.trim() || "gpt-6-luna",
    messages: [
      { role: "system", content: input.system },
      { role: "user", content: input.user },
    ],
    max_completion_tokens: input.maxTokens ?? 1_200,
    stream: false,
    store: false,
    response_format: { type: "json_schema", json_schema: { name: input.name, strict: true, schema: input.schema } },
  };
  if (config.reasoningEffort !== "none") body.reasoning_effort = "low";
  const startedAt = Date.now();
  const model = String(body.model);
  let usage = readOpenAiUsage(null);
  try {
    const base = (config.baseUrl || "https://api.openai.com/v1").replace(/\/+$/u, "");
    const response = await fetcher(`${base}/chat/completions`, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: `Bearer ${config.apiKey.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(input.timeoutMs ?? 15_000),
    });
    if (!response.ok) throw new AiToolUnavailable("unavailable");
    const json = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    /* Maliyet kaydı (kurucu, 2026-12-03): cevap geldiyse token sayıları faturalanmıştır. */
    usage = readOpenAiUsage(json);
    const content = json.choices?.[0]?.message?.content;
    const parsed = typeof content === "string" ? (JSON.parse(content) as unknown) : null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new AiToolUnavailable("invalid");
    consecutiveFailures = 0;
    emitAiUsage({ feature: input.name, model, ...usage, ok: true, durationMs: Date.now() - startedAt });
    return parsed as Record<string, unknown>;
  } catch (error) {
    emitAiUsage({ feature: input.name, model, ...usage, ok: false, durationMs: Date.now() - startedAt });
    consecutiveFailures += 1;
    if (consecutiveFailures >= BREAKER_FAILURES) {
      breakerOpenUntil = Date.now() + BREAKER_OPEN_MS;
      consecutiveFailures = 0;
    }
    if (error instanceof AiToolUnavailable) throw error;
    throw new AiToolUnavailable("unavailable");
  }
}
