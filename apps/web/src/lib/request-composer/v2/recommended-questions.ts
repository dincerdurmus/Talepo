/**
 * HANGİ SORULAR ÖNE ÇIKARILIR (kurucu, 2026-12-02).
 *
 * Kurucunun cümlesi: "Taleplerde ne sorulması gerektiğini bilip onları
 * sormamız lazım, gereksizleri de sormamamız lazım." Canlıda ölçülen: bütçe
 * ve yer girilince talep yayına hazır oluyor ve oda sayısı dahil her soru
 * kapalı "Detay ekle" kutusunda kalıyordu; kimse sormuyordu.
 *
 * Karar iki parçadır. Sorular yayını tutmaz ve kutuda kalır, ama kutu
 * belirgin olur ("orası gözden kaçıyor"). Kutuda sırayla açılan sorular
 * yalnız kurucunun saydıklarıdır; öbür alanlar düğme olarak durur, kendiliğinden
 * açılmaz.
 *
 * LİSTE KURUCUNUNDUR, pazar verisi değildir:
 *   emlak             türü bilinmiyorsa emlak türü ("Tümü" dahil), sonra:
 *   emlak, konut      oda sayısı
 *   emlak, arsa ve işyeri   metrekare
 *   ürün (beyaz eşya, teknoloji, mobilya, ev ve mutfak, bebek, sağlık, makine)
 *                     ne istendiği (cümle söylemiyorsa ve ürünle satın almadan
 *                     başka bir şey yapılabiliyorsa), ürünün kendi özellikleri
 *                     (en çok üç), marka, sıfır mı ikinci el mi
 *
 * Ürünün kendi özellikleri 2026-12-03'te eklendi. Kurucu: "İnsanlara
 * aradıkları şeyde hangi özelliklere bakmaları gerektiğini bizim karşılarına
 * çıkarmamız gerekiyor." Özellik soruları hazır ürün listesinden, yoksa
 * yapay zekânın ürün rehberinden gelir (product-guide.ts).
 *   hizmet            ne zaman, işin büyüklüğü
 *   araç              yıl, kilometre, yakıt, vites, hasar
 *   matbaa            adet, kağıt ve baskı, tasarım hazır mı
 * Alan anahtarları kategoriden kategoriye değiştiği için hizmet, araç ve
 * matbaada anahtar değil anahtarın söylediği şey okunur (aynı desenler
 * verify-founder-request-rules-v1 içinde K18, K22 ve K23'ü ölçer).
 */
import { getCategoryById } from "@/lib/request-category-engine";

const PRODUCT_ROOTS: ReadonlySet<string> = new Set([
  "appliances", "technology", "furniture", "home-kitchen", "baby", "health", "machinery",
]);
/** Ürün özelliği tavanı yalnız ürün köklerinde geçerlidir; matbaa ve araç kendi listesini sorar. */
export function isProductRootCategory(categoryId: string | null | undefined): boolean {
  return Boolean(categoryId && PRODUCT_ROOTS.has(categoryId));
}
const PRODUCT_KEYS: ReadonlySet<string> = new Set(["needType", "brand", "condition"]);
const SERVICE_WHEN = /^delivery$|date|time|when|urgency|schedule|deadline|timing/iu;
const SERVICE_SIZE = /jobSize|size|area|m2|seatCount|roomCount|volume|scope/iu;
/* Hasar ayrı bir soru değildir: "Araç durumu" (condition) onu da sorar (kurucu, 2026-09-12). */
const VEHICLE = /^condition$|modelYear|year|mileage|km|fuel|transmission|bodyCondition|damage/iu;
const PRINT = /^(quantity|boxType|boxPrintCoverage|boxDimensions|boxDieLine|bagDimensions|bagHandle|bagPrint|labelDimensions|labelMaterial|labelAdhesive|publicationFormat|publicationPageCount|publicationBinding|largeFormatDimensions|largeFormatPlacement|largeFormatInstall|flatPrintFormat|customPrintSpecs|customPrintMaterial|promoTextileSizing|promoTextilePlacement|promoObjectBrandingArea)$|stock|gsm|paper|printSides|printMethod|coating|design|artwork|file/iu;

/** Oda sayısı sorulan emlak türleri: şemanın kendi listesi, ayrıca "Konut" (tip fark etmez). */
export function isResidentialPropertyType(propertyType: string | null | undefined): boolean {
  const value = (propertyType ?? "").trim();
  if (!value) return false;
  const rooms = (getCategoryById("real-estate")?.fields ?? []).find((field) => field.key === "roomCount");
  const listed = (rooms as { when?: { in?: readonly string[] } } | undefined)?.when?.in ?? [];
  return listed.some((item) => item.toLocaleLowerCase("tr-TR") === value.toLocaleLowerCase("tr-TR"));
}

export function isRecommendedQuestion(input: {
  categoryId: string | null | undefined;
  fieldKey: string;
  propertyType?: string | null;
  /** Ürünün kendi özellik sorusu (hazır ürün listesi ya da yapay zekânın ürün rehberi). */
  productFeature?: boolean;
}): boolean {
  const { categoryId, fieldKey } = input;
  if (!categoryId) return false;
  if (categoryId === "real-estate") {
    /* Emlak türü bilinmiyorsa önce o sorulur (kurucu: "daire, rezidans, villa, müstakil ev...
       tümü seçeneği de olsun"); oda sayısı ve metrekare türe göre ondan sonra gelir. */
    if (!(input.propertyType ?? "").trim()) return fieldKey === "propertyType";
    /* Mahalle de öne çıkar (kurucu, 2026-12-04: ilçe biliniyorsa mahalle sorulsun). Soru yalnız
       tek ilçe biliniyorken zamanlanır; o koşul zamanlayıcıdadır, burada yinelenmez. */
    if (fieldKey === "neighborhoods") return true;
    return isResidentialPropertyType(input.propertyType) ? fieldKey === "roomCount" : fieldKey === "area";
  }
  if (categoryId === "services") return SERVICE_WHEN.test(fieldKey) || SERVICE_SIZE.test(fieldKey);
  if (categoryId === "automotive") return fieldKey === "needType" || VEHICLE.test(fieldKey);
  if (categoryId === "printing") return PRINT.test(fieldKey);
  if (PRODUCT_ROOTS.has(categoryId)) return PRODUCT_KEYS.has(fieldKey) || input.productFeature === true;
  return false;
}

/**
 * Aynı şeyi iki kez sormayız: hizmette kategoriye özgü bir tarih sorusu varsa
 * ("Taşınma tarihi") genel "ne zaman" sorusu öne çıkarılmaz.
 */
export function withoutRepeatedWhen<T extends { fieldKey: string }>(
  categoryId: string | null | undefined,
  questions: readonly T[],
  /** Bu talebin bütün soru anahtarları: tarih sorusu cevaplanmış ya da geçilmiş olsa da genel soru dönmez. */
  allFieldKeys: Iterable<string>,
): T[] {
  if (categoryId !== "services") return [...questions];
  const hasOwnDate = [...allFieldKeys].some((key) => key !== "delivery" && /date/iu.test(key));
  return hasOwnDate ? questions.filter((q) => q.fieldKey !== "delivery") : [...questions];
}

/** Öne çıkarılan ürün özelliği sayısının tavanı: talep 15-30 saniyede bitmeli. */
export const MAX_RECOMMENDED_FEATURES = 3;

/** Kutunun başlığı: öne çıkarılan soru varsa sayısını söyler. */
export function optionalBoxTitle(recommendedCount: number): string {
  return recommendedCount > 0
    ? `Daha iyi teklif için ${recommendedCount} soru daha (isteğe bağlı)`
    : "Detay ekle (isteğe bağlı)";
}
