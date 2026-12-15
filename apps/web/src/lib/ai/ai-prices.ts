/**
 * YAPAY ZEKÂ FİYAT TABLOSU (kurucu, 2026-12-03: maliyetleri admin panelinde
 * görmek istiyor). Dolar, 1 milyon token başına. Kaynak: OpenAI'ın yayımladığı
 * API fiyatları, 2026-12-03'te okundu (gpt-6-luna: giriş 0,10, önbellekten
 * giriş 0,01, çıkış 0,50; gpt-4o-mini: giriş 0,15, önbellekten giriş 0,075,
 * çıkış 0,60). Panel bu tablodan TAHMİN üretir; esas olan OpenAI faturasıdır.
 * Sunucuda başka bir model seçilirse buraya fiyatı eklenmelidir; tabloda
 * olmayan modelin token'ları gösterilir, maliyeti "bilinmiyor" yazar.
 */
export type AiPrice = { input: number; cachedInput: number; output: number };

export const AI_PRICES_CHECKED_ON = "2026-12-03";

export const AI_PRICES: Readonly<Record<string, AiPrice>> = {
  "gpt-image-2.6-flare": { input: 5, cachedInput: 1.25, output: 30 },
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, output: 0.5 },
  "gpt-4o-mini": { input: 0.15, cachedInput: 0.075, output: 0.6 },
};

export type AiTokenTotals = { inputTokens: number; cachedTokens: number; outputTokens: number };

/**
 * Dolar cinsinden tahmini maliyet; model tabloda yoksa null. Önbellekten gelen
 * giriş token'ları giriş sayısının içindedir ve ucuz fiyattan sayılır. Akıl
 * yürütme token'ları çıkış sayısının içindedir.
 */
export function estimateAiCost(model: string, totals: AiTokenTotals): number | null {
  const price = AI_PRICES[model];
  if (!price) return null;
  const cached = Math.min(totals.cachedTokens, totals.inputTokens);
  const fresh = totals.inputTokens - cached;
  return (fresh * price.input + cached * price.cachedInput + totals.outputTokens * price.output) / 1_000_000;
}

/** Araç adları: kayıttaki teknik ad yerine admin panelinde görünen ad. */
export const AI_FEATURE_LABELS: Readonly<Record<string, string>> = {
  talepo_route: "Kategori okuma",
  talepo_offer_draft: "Teklif taslağı",
  talepo_request_brief: "Talep özeti",
  talepo_company_setup: "Firma kurulumu",
  talepo_smart_match: "Akıllı eşleştirme",
  talepo_product_guide: "Ürün rehberi",
  message_image_check: "Mesaj görseli denetimi",
  request_illustration: "Maira ürün görseli",
  request_image_check: "Talep görseli denetimi",
};

export function aiFeatureLabel(feature: string): string {
  if (AI_FEATURE_LABELS[feature]) return AI_FEATURE_LABELS[feature];
  if (feature.startsWith("luna_")) return `Talep asistanı (${feature.slice(5)})`;
  return feature;
}
