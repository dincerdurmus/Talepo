/**
 * Entity role validation — prevent category words as brand, quantity as model, etc.
 */

import { TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { findBrandInText, findModelInText } from "@/lib/catalog/automotive/indexes";
import { findTechnologyProduct } from "@/lib/ai/parser/brand-catalog";
import { normalizeCasualTurkish } from "@/lib/ai/parser/normalize-casual-tr";

/**
 * Marka bağlamındaki salt-rakam modeli KANONİK katalog doğrular mı?
 * ("Alfa Romeo" + "156" → catalog model_alfa-romeo_156). Token listesi
 * (isKnownAutomotiveModelName) rakam modelleri bilerek dışladığı için
 * doğrulama katalog eşleşmesinden okunur — ikinci bir liste kurulmaz.
 */
function catalogConfirmsNumericModel(brand: string, model: string): boolean {
  try {
    const brandHit = findBrandInText(brand);
    if (!brandHit) return false;
    const hit = findModelInText(model, brandHit.record.id);
    if (!hit) return false;
    const fold = model.toLocaleLowerCase("tr-TR");
    return (
      hit.record.name.toLocaleLowerCase("tr-TR") === fold ||
      (hit.record.aliases ?? []).some(
        (a: string) => a.toLocaleLowerCase("tr-TR") === fold,
      )
    );
  } catch {
    return false;
  }
}
import {
  findLongestProductPhrase,
  tokenOverlapsProductPhrase,
} from "./product-phrase-lexicon";

const CATEGORY_WORDS = new Set([
  "matbaa",
  "baskı",
  "baski",
  "teknoloji",
  "makine",
  "otomotiv",
  "emlak",
  "hizmet",
  "hizmetler",
  "televizyon",
  "tv",
  "broşür",
  "brosur",
  "ambalaj",
  "mobilya",
  "sağlık",
  "saglik",
  "beyaz eşya",
  "beyaz esya",
]);

const PRODUCT_NOUNS = new Set([
  "televizyon",
  "tv",
  "broşür",
  "brosur",
  "kartvizit",
  "pompa",
  "pompası",
  "pompasi",
  "makinesi",
  "telefon",
  "daire",
  "araba",
]);

const PROVINCE_FOLD = new Set(
  TURKEY_IL_NAMES.map((n) => n.toLocaleLowerCase("tr-TR")),
);

export function isInvalidBrandCandidate(value: string | null | undefined): boolean {
  const t = String(value ?? "")
    .trim()
    .toLocaleLowerCase("tr-TR");
  if (!t) return true;
  if (/^\d+$/.test(t)) return true;
  if (CATEGORY_WORDS.has(t)) return true;
  if (PROVINCE_FOLD.has(t)) return true;
  if (PRODUCT_NOUNS.has(t) && t.length < 12) return true;
  if (
    t === "bebek" ||
    t === "arabası" ||
    t === "arabasi" ||
    t === "çamaşır" ||
    t === "camasir" ||
    t === "bulaşık" ||
    t === "bulasik" ||
    t === "kahve" ||
    t === "mama" ||
    t === "puset"
  ) {
    return true;
  }
  return false;
}

export function isInvalidModelCandidate(input: {
  model: string | null | undefined;
  brand?: string | null;
  productType?: string | null;
  rawInput?: string | null;
}): boolean {
  const model = String(input.model ?? "").trim();
  if (!model) return true;
  const fold = model.toLocaleLowerCase("tr-TR");
  const brand = String(input.brand ?? "")
    .trim()
    .toLocaleLowerCase("tr-TR");
  if (brand && fold === brand) return true;
  if (input.rawInput && fold === input.rawInput.trim().toLocaleLowerCase("tr-TR")) {
    return true;
  }
  if (CATEGORY_WORDS.has(fold)) return true;
  if (PRODUCT_NOUNS.has(fold)) return true;
  if (PROVINCE_FOLD.has(fold)) return true;
  /**
   * SALT-RAKAM MODEL yalnız KATALOG doğruluyorsa geçerlidir (98+ Faz I,
   * 2026-09-01). Eski kural her salt-rakamı reddediyordu; "Alfa Romeo 156"
   * gerçek bir katalog modelidir ve "Uyumlu model" bilgisi kullanıcı
   * yüzeyinden siliniyordu (ölçüldü). Marka bağlamı olmayan çıplak sayı
   * hâlâ reddedilir.
   */
  if (
    /^\d+$/.test(fold) &&
    !(brand && catalogConfirmsNumericModel(brand, model))
  ) {
    return true;
  }
  if (/^\d+\s*(?:adet|broşür|brosur|inç|inc|ekran)/i.test(fold)) return true;
  // Multi-word sentence / location fragment is not a model
  if (model.split(/\s+/).length >= 4) return true;
  if (/\b(?:kiralık|satılık|daire|arıyorum|istiyorum)\b/i.test(fold)) {
    return true;
  }
  // Truncated product fragment: "Serie 6 ç" (lowercase orphan only)
  if (/\s+ç$/u.test(model)) return true;
  // Quantity + product phrase
  if (
    /\b\d{2,}\b/.test(fold) &&
    PRODUCT_NOUNS.has(fold.replace(/\d+/g, "").trim())
  ) {
    return true;
  }
  const product = String(input.productType ?? "")
    .trim()
    .toLocaleLowerCase("tr-TR");
  if (product && fold === product) return true;
  return false;
}

/**
 * Bu markanın bu modelini marka kataloğu ya da teknoloji kataloğu tanıyor
 * mu? Katalogda olmayan "model" ("Kärcher basınçlı yıkama" içindeki
 * "basınçlı yıkama") kimlik sayılmaz.
 */
export function catalogKnowsModel(
  brand: string | null | undefined,
  model: string | null | undefined,
  rawInput?: string | null,
): boolean {
  const b = String(brand ?? "").trim();
  const m = String(model ?? "").trim();
  if (!b || !m) return false;
  if (catalogConfirmsNumericModel(b, m)) return true;
  const product = findTechnologyProduct(normalizeCasualTurkish(rawInput ?? m));
  if (!product || product.brand.toLocaleLowerCase("tr-TR") !== b.toLocaleLowerCase("tr-TR")) {
    return false;
  }
  const names = [
    product.canonical,
    product.canonical.replace(new RegExp(`^${product.brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+`, "iu"), ""),
  ].map((name) => name.toLocaleLowerCase("tr-TR"));
  return names.includes(m.toLocaleLowerCase("tr-TR"));
}

export function sanitizeFactRoles(input: {
  brand?: string | null;
  model?: string | null;
  productType?: string | null;
  rawInput?: string | null;
  categoryId?: string | null;
}): { brand: string | null; model: string | null; productType: string | null } {
  let brand = input.brand?.trim() || null;
  let model = input.model?.trim() || null;
  const productType = input.productType?.trim() || null;

  if (
    input.categoryId === "real-estate" ||
    input.categoryId === "services"
  ) {
    return { brand: null, model: null, productType };
  }

  const productPhrase =
    findLongestProductPhrase(input.rawInput ?? "")?.phrase ?? productType;

  if (brand && isInvalidBrandCandidate(brand)) brand = null;
  if (brand && tokenOverlapsProductPhrase(brand, productPhrase)) brand = null;

  const catalogProduct = findTechnologyProduct(normalizeCasualTurkish(input.rawInput ?? ""));
  /* Katalog adı markayı da taşıyabilir ("Samsung Galaxy S24"); model alanı
     markasız yazılır ("Galaxy S24"). İkisi de aynı kayıttır. */
  const catalogModelNames = catalogProduct
    ? [
        catalogProduct.canonical,
        catalogProduct.canonical.replace(
          new RegExp(`^${catalogProduct.brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+`, "iu"),
          "",
        ),
      ].map((name) => name.toLocaleLowerCase("tr-TR"))
    : [];
  const catalogConfirmsModel = Boolean(
    model && brand && catalogProduct &&
    catalogModelNames.includes(model.toLocaleLowerCase("tr-TR")) &&
    catalogProduct.brand.toLocaleLowerCase("tr-TR") === brand.toLocaleLowerCase("tr-TR"),
  );
  /*
    KATALOĞUN DOĞRULADIĞI MODEL, CÜMLENİN TAMAMI OLSA DA MODELDİR (canlı
    sitede ölçüldü 2026-11-30). Yalnız modeli yazan kişinin ("iphone 15",
    "galaxy s24", "passat", "corolla", "playstation 5") modeli siliniyordu:
    "model tüm cümleye eşitse model değildir" kuralı "bebek arabası" gibi
    ürün adlarının model sanılmasını önlemek için konmuştu ve katalog
    kaydını ayırt etmiyordu. Başlık "Cep telefonu" kalıyor, kart modeli
    yeniden soruyordu. Marka kataloğu ya da teknoloji kataloğu bu markanın
    bu modelini tanıyorsa model korunur; katalogda olmayan ad için eski
    kurallar aynen işler.
  */
  const brandCatalogConfirmsModel = Boolean(
    model && brand && catalogConfirmsNumericModel(brand, model),
  );
  if (
    model &&
    !catalogConfirmsModel &&
    !brandCatalogConfirmsModel &&
    isInvalidModelCandidate({
      model,
      brand,
      productType: productPhrase ?? productType,
      rawInput: input.rawInput,
    })
  ) {
    model = null;
  }
  // A catalog model may contain its family name (PlayStation 5 / PlayStation).
  // An unverified product phrase still cannot become a model.
  /* Otomotiv kataloğunun bu markada tanıdığı model de aynı korumayı alır:
     "Fiat Sedici" yazınca konu adı da "Sedici" olduğu için model, ürün
     ifadesiyle örtüşüyor diye siliniyordu (ölçüldü 2026-11-30). */
  if (model && !catalogConfirmsModel && !brandCatalogConfirmsModel && tokenOverlapsProductPhrase(model, productPhrase)) model = null;
  if (!brand) model = null;
  if (
    brand &&
    model &&
    brand.toLocaleLowerCase("tr-TR") === model.toLocaleLowerCase("tr-TR")
  ) {
    model = null;
  }
  return { brand, model, productType };
}
