/**
 * KURAL MOTORU + YAPAY ZEKÂ: KATEGORİ KARARI (kurucu, 2026-12-03; 438 taze
 * cümlelik ölçümden sonra onaylandı).
 *
 * Kural motoru önce okur. Emin değilse sayfa cümleyi yapay zekâya da sorar
 * (`/api/request-route`) ve karar şu sırayla verilir:
 *   1. Kural emin               → kural geçerli, yapay zekâ hiç okunmaz.
 *   2. İkisi aynı kökü söylüyor → emin sayılır (ölçümde 266/266 doğru).
 *   3. Yapay zekâ "yüksek" emin → kök yapay zekânındır, soru sorulmaz (kurucu,
 *      2026-12-06: "yapay zekâ karar versin"; taze 300 cümlede kural motoru
 *      emin değilken yapay zekâ 50 cümlenin 47'sinde haklı). Sayfa bunu yalnız
 *      okuma "yüksek" imzasını taşıyorsa uygular; sunucu imzayı doğrular.
 *      İmza yoksa eskisi gibi "Bunu X olarak değerlendiriyorum, doğru mu?"
 *      diye yapay zekânın kökü ilk seçenek olur.
 *   4. Yapay zekâ daha az emin  → onun kökü seçim kartına aday olarak eklenir.
 * Ölçümde bu kural "emin olup yanlış" sayısını artırmadan kategori sorusunu
 * yüzde 50'den yüzde 22'ye indirdi. Yapay zekâ okumazsa (bağlantı yok,
 * tavan doldu) sayfa bugünkü gibi yalnız kural motoruyla çalışır.
 *
 * Okuma yalnız okunduğu cümleye aittir: kişi cümleyi değiştirdiyse eski okuma
 * kullanılmaz. Sunucu "ikisi aynı" iddiasını istemciye güvenerek değil,
 * okumanın imzasını doğrulayarak kabul eder (`request-schema`).
 */
export type AiRouteReading = {
  /** Yapay zekâya sorulan metin (yayında `rawInput` olarak gidecek metin). */
  text: string;
  categoryId: string | null;
  confidence: "high" | "medium" | "low";
  product: string | null;
  signature: string | null;
  productSignature: string | null;
  /** Yalnız model "high" dediğinde sunucunun verdiği imza (kurucu, 2026-12-06). */
  highSignature?: string | null;
};

export type AiCategoryDecision =
  | { kind: "none" }
  | { kind: "agree"; categoryId: string }
  | { kind: "propose"; categoryId: string }
  | { kind: "candidate"; categoryId: string };

export function normalizeAiRouteText(text: string): string {
  return text.trim().toLocaleLowerCase("tr-TR").replace(/\s+/gu, " ").slice(0, 600);
}

export function decideCategoryWithAi(input: {
  /** Kural motorunun kökü; sistem kökü ya da "unknown" kök yok sayılır. */
  ruleCategoryId: string | null | undefined;
  ruleConfident: boolean;
  reading: AiRouteReading | null;
  currentText: string;
}): AiCategoryDecision {
  const reading = input.reading;
  if (!reading || input.ruleConfident) return { kind: "none" };
  if (normalizeAiRouteText(reading.text) !== normalizeAiRouteText(input.currentText)) return { kind: "none" };
  const ai = reading.categoryId?.trim() || null;
  if (!ai) return { kind: "none" };
  const rule = input.ruleCategoryId?.trim() || null;
  if (rule && rule === ai) return { kind: "agree", categoryId: ai };
  if (reading.confidence === "high") return { kind: "propose", categoryId: ai };
  return { kind: "candidate", categoryId: ai };
}

/**
 * Yayına giden okuma: yalnız yayınlanacak metinle aynı cümlenin imzalı okuması.
 * Sunucu imzayı doğrulamadan hiçbir şey kabul etmez.
 */
export function aiRouteForPublish(
  reading: AiRouteReading | null,
  publishText: string,
): { categoryId: string; signature: string; product: string | null; productSignature: string | null; highSignature: string | null } | undefined {
  if (!reading?.categoryId || !reading.signature) return undefined;
  if (normalizeAiRouteText(reading.text) !== normalizeAiRouteText(publishText)) return undefined;
  return {
    categoryId: reading.categoryId,
    signature: reading.signature,
    product: reading.product,
    productSignature: reading.productSignature,
    highSignature: reading.highSignature ?? null,
  };
}
