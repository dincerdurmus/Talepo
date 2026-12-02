/**
 * FARKLI ALANDAKİ İKİ ÜRÜN İÇİN AYRI TALEP ÖNERİLİR (kurucu, 2026-12-02).
 *
 * Karar: tek cümlede birden çok ürün aynı kategorideyse tek talep olur
 * ("çamaşır makinesi ve kurutma makinesi"); farklı kategorideyse ayrı talep
 * önerilir ("buzdolabı ve koltuk takımı"). Bir talep tek köke dağıtılır:
 * ikisi aynı talepte kalırsa biri yanlış firmaların karşısına çıkar ya da
 * hiç çıkmaz.
 *
 * YALNIZ ÖNERİR, ENGELLEMEZ. Kişi tek talepte kalmak isterse kalır.
 *
 * NE ZAMAN ÖNERİR. Cümle "A ve B" biçimindedir ve iki yanın her biri kanonik
 * ağaçta TEK köke ait bir adı taşır (`findCanonicalCategoryClaim`, "unique");
 * kökler farklıdır. Yanlardan biri tanınmıyorsa ya da birden çok köke
 * gidiyorsa öneri yoktur: emin olmadan ayrı talep istemek kişiyi boşuna
 * uğraştırır. "2022 ve üzeri" gibi ölçü sözleri iki ürün değildir.
 */
import { findCanonicalCategoryClaim } from "@/lib/taxonomy/phrase-classification";

export type SeparateRequestSuggestion = {
  first: { text: string; categoryId: string };
  second: { text: string; categoryId: string };
};

const MEASURE_SIDE = /^(?:üzeri|üstü|altı|sonrası|öncesi|daha|benzeri)(?![\p{L}])/iu;

export function suggestSeparateRequests(rawText: string): SeparateRequestSuggestion | null {
  const sides = rawText.trim().split(/\s+ve\s+/iu).map((side) => side.trim());
  if (sides.length !== 2 || sides.some((side) => side === "" || MEASURE_SIDE.test(side))) return null;
  const claims = sides.map((side) => findCanonicalCategoryClaim(side));
  const [a, b] = claims;
  if (a?.kind !== "unique" || b?.kind !== "unique") return null;
  if (a.categoryId === b.categoryId) return null;
  return {
    first: { text: sides[0]!, categoryId: a.categoryId },
    second: { text: sides[1]!, categoryId: b.categoryId },
  };
}

export const SEPARATE_REQUEST_NOTICE =
  "Yazdığınız iki şey farklı alanlarda. Her biri için ayrı talep açarsanız ikisi de kendi firmalarının karşısına çıkar.";
export const SEPARATE_REQUEST_KEEP_LABEL = "Tek talepte kalsın";
/** Düğme: "<ürün> ile devam et". */
export function separateRequestContinueLabel(text: string): string {
  return `${text} ile devam et`;
}
