/**
 * YAPAY ZEKÂ KULLANIM KAYDI (kurucu, 2026-12-03: maliyet hesaplarını admin
 * panelinde görmek istiyor). Her OpenAI çağrısı hangi araç için yapıldığını,
 * modeli ve token sayılarını bir olay olarak bırakır; olayı sunucudaki kayıt
 * modülü (`usage-log.ts`) veritabanına yazar. İçerik (cümle, cevap) tutulmaz.
 *
 * `server-only` bilerek yok: çevrimdışı testler bu modülü doğrudan yükler.
 * Alıcı `globalThis` üstünde durur; Next.js aynı modülü birden çok pakete
 * koysa da süreç içinde tek alıcı olur. Kayıt hiçbir zaman çağrıyı bozmaz.
 */
export type AiUsageEvent = {
  feature: string;
  model: string;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  ok: boolean;
  durationMs: number;
};

type Sink = (event: AiUsageEvent) => void;
const SINK_KEY = "__talepoAiUsageSink";

export function setAiUsageSink(sink: Sink | null): void {
  (globalThis as Record<string, unknown>)[SINK_KEY] = sink;
}

export function emitAiUsage(event: AiUsageEvent): void {
  const sink = (globalThis as Record<string, unknown>)[SINK_KEY];
  if (typeof sink !== "function") return;
  try {
    (sink as Sink)(event);
  } catch {
    /* Kayıt hatası çağrıyı etkilemez. */
  }
}

const count = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2147483647 ? value : 0);

/** OpenAI metin ve görsel cevabındaki `usage` alanını okur; yoksa sıfır döner. */
export function readOpenAiUsage(json: unknown): Pick<AiUsageEvent, "inputTokens" | "cachedTokens" | "outputTokens" | "reasoningTokens"> {
  const usage = json && typeof json === "object" ? (json as { usage?: Record<string, unknown> }).usage : undefined;
  if (!usage || typeof usage !== "object") return { inputTokens: 0, cachedTokens: 0, outputTokens: 0, reasoningTokens: 0 };
  const promptDetails = (usage.prompt_tokens_details ?? usage.input_tokens_details) as Record<string, unknown> | undefined;
  const completionDetails = (usage.completion_tokens_details ?? usage.output_tokens_details) as Record<string, unknown> | undefined;
  return {
    inputTokens: count(usage.prompt_tokens ?? usage.input_tokens),
    cachedTokens: count(promptDetails?.cached_tokens),
    outputTokens: count(usage.completion_tokens ?? usage.output_tokens),
    reasoningTokens: count(completionDetails?.reasoning_tokens),
  };
}
