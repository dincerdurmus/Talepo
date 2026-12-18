/**
 * Question scheduler: show at most 1–3 highest-importance unanswered questions.
 * Publish-required questions (product identity, quantity, budget, location)
 * come first; total question count is NOT capped — the detail phase keeps
 * every category question askable.
 */

import { isProductRootCategory, isRecommendedQuestion, MAX_RECOMMENDED_FEATURES, withoutRepeatedWhen } from "@/lib/request-composer/v2/recommended-questions";
import type { QuestionCandidate } from "@/lib/request-brain/types";
import { fieldDisplayLabel } from "@/lib/request-composer/ui-helpers";
import {
  getCategoryById,
  isGeneratedCommonField,
  resolveCategoryQuestionContract,
} from "@/lib/request-category-engine";

import {
  isDeliberateNonValueAnswer,
  isInferenceOnlyAnswer,
} from "../answer-authority";
import type { FieldProvenance } from "../types";

import {
  allowsBrandModel,
  importanceRank,
  isRemoteEligibleService,
  listProfilesForCategory,
  resolveProfileForField,
} from "./question-profiles";
import type {
  QuestionImportance,
  QuestionPhase,
  ScheduleResult,
  ScheduledQuestion,
  SoftAnswerStatus,
} from "./question-profile-types";
import {
  globalCoreQuestionProfiles,
  isBudgetSatisfiedForPublish,
  isLocationSatisfiedForPublish,
  parseLocationStatus,
} from "./global-core-profile";

import { APPLICATION_FIELD_KEYS, isPurchaseQuantityComplete, isRentalRequest } from "../application-fields";
import { marketProductTypesForBrand } from "@/lib/knowledge/product-brands";
import { modelOptionsForBrand } from "./option-providers";
import { singleDistrictOf } from "@/lib/geo/turkey-districts";
const MAX_VISIBLE = 3;

/** Yalnız marka yazılınca sorulan ürün sorusunun alanı (kanonik alan değildir). */
export const PRODUCT_IDENTITY_KEY = "productIdentity";
/** Talebin hangi ürün olduğunu söyleyen kanonik alanlar. */
const PRODUCT_IDENTITY_FIELD_KEYS = [
  "productType", "applianceType", "solutionType", "furnitureType", "babyProductType",
  "kitchenProductType", "machineType", "propertyType", "serviceType", "tireItemType",
  "model", "partName", "printProduct",
];

/**
 * AŞAMA BAŞLIKLARI — TEK YETKİLİ (kurucu, 2026-09-12).
 *
 * `/talep` formu ve Maira bu metni buradan okur; iki yüzey ayrı cümle
 * kurmaz. Başlık bir cevap alanı değildir, hiçbir yüzeye değer olarak
 * yazılmaz.
 */
/** Ürün sorularını asistan sorarken panelin başlığı (aynı yetkili kaynak). */
export const ASSISTANT_PHASE_HEADING = "Maira'nın size birkaç sorusu var";

export const PHASE_HEADINGS: Record<QuestionPhase, string> = {
  essentials: "Talebin gerekli bilgilerini tamamla",
  detail: "Talebi detaylandır, daha gerçek teklif al",
};

/**
 * Görünen sorunun aşamasını seçer. Sonradan sorulacak zorunlu alanlar,
 * ürün soruları gösterilirken ekranın aşamasını değiştirmez.
 */
/* Marka, durum ve talep türü özellik tavanına sayılmaz; onlar kurucunun ayrı saydığı sorulardır. */
const PRODUCT_FEATURE_EXEMPT: ReadonlySet<string> = new Set(["needType", "brand", "condition"]);

export function resolveQuestionPhase(
  pending: ReadonlyArray<Pick<ScheduledQuestion, "importance">>,
): QuestionPhase {
  return pending.some((q) => q.importance === "publish_required")
    ? "essentials"
    : "detail";
}

export type FieldAnswerState = {
  kind?: "VALUE" | "ANY" | "NOT_APPLICABLE" | "UNKNOWN" | string;
  value?: string | null;
  softStatus?: SoftAnswerStatus | null;
  /**
   * Değerin kaynağı (KB-17). Taşınmazsa eski davranış korunur; taşındığında
   * yalnız `INFERRED` olan değer soruyu kapatamaz.
   */
  provenance?: FieldProvenance | string | null;
};

/**
 * ARAYÜZ SEÇENEK DEĞERİNİ YAPISAL DURUMA ÇEVİRİR — KAPANIŞ KARARI DEĞİLDİR
 * (B2, 2026-08-27).
 *
 * Bu ayrıştırıcı `/talep` ekranında kullanıcının TIKLADIĞI kaçış seçeneğinin
 * değerini (`unknown`, `no_preference`, `open_to_offers`, `flexible`) ve o
 * seçeneğin görünen metnini yapısal bir duruma çevirir. Tek görevi, arayüz
 * sınırında hangi kanonik modun yazılacağını seçmektir.
 *
 * `isFieldSatisfied` bu fonksiyonu ARTIK ÇAĞIRMAZ. Kapanış kararını
 * yerelleştirilmiş metinden vermek, ekranda yazan sözcüğü bir sözleşme hâline
 * getiriyordu: ölçüldü, profil izin verdiğinde `"Henüz bilmiyorum"` /
 * `"Fark etmez"` / `"Esnek"` metinleri kanonik durum "bu bilinçli bir cevap
 * değil" derken bile soruyu kapatıyordu.
 */
function parseSoftStatus(raw: string | null | undefined): SoftAnswerStatus | null {
  if (!raw?.trim()) return null;
  const fold = raw.trim().toLocaleLowerCase("tr-TR");
  if (
    fold === "teklifleri görmek istiyorum" ||
    fold === "teklif bekliyorum" ||
    fold === "open_to_offers" ||
    fold === "teklif"
  ) {
    return "open_to_offers";
  }
  if (
    fold === "bilmiyorum" ||
    fold === "henüz bilmiyorum" ||
    /* `/talep` "Bilmiyorum" eyleminin taslakta bıraktığı görünen metin. */
    fold === "belirtilmedi" ||
    fold === "unknown"
  ) {
    return "unknown";
  }
  if (
    fold === "fark etmez" ||
    fold === "farketmez" ||
    fold === "fark-etmez" ||
    fold === "no_preference" ||
    fold === "konum fark etmez"
  ) {
    return "no_preference";
  }
  if (fold === "esnek" || fold === "flexible") return "flexible";
  return null;
}

export function isFieldSatisfied(input: {
  fieldKey: string;
  state?: FieldAnswerState | null;
  importance: QuestionImportance;
  allowUnknown: boolean;
  allowDontCare: boolean;
  /** Explicit optional skip — does NOT satisfy publish_required */
  optionallySkipped?: boolean;
}): boolean {
  /**
   * YAPISAL DURUM — ETİKETTEN TÜRETİLMEZ (B2).
   *
   * `softStatus` çağıranın taşıdığı YAPISAL alandır. Taslak dizesinden
   * ayrıştırma kaldırıldı: ekranda yazan metin bir cevap otoritesi değildir.
   */
  const soft = input.state?.softStatus ?? null;
  const kind = input.state?.kind;
  const value = input.state?.value?.trim() ?? "";
  /**
   * FAIL-CLOSED: KANONİK MODU OLMAYAN KAÇIŞ ETİKETİ CEVAP DEĞİLDİR.
   *
   * Eski bir taslak (ya da kanonik modu kaybolmuş bir yol) yalnız
   * `"Henüz bilmiyorum"` / `"Fark etmez"` / `"Esnek"` metnini taşıyabilir.
   * Bu metin ne soruyu kapatır ne de gerçek bir değer yerine geçer — soru
   * AÇIK kalır. Etiket burada yalnız REDDETMEK için tanınır; hiçbir koşulda
   * yetki üretmez. Yetki tek yerden gelir: `isDeliberateNonValueAnswer`.
   */
  const isEscapeLabelOnly =
    !isDeliberateNonValueAnswer(input.state) &&
    parseSoftStatus(input.state?.value) !== null;
  const hasRealValue = value.length > 0 && !isEscapeLabelOnly;

  /**
   * ÇIKARIM CEVAP DEĞİLDİR (KB-17).
   *
   * Kullanıcının yazmadığı ve doğrulanmış bir otoritenin kanıtlamadığı değer
   * soruyu tatmin edemez — bütçe ve konum dâhil. Değer kaybolmaz; soruda
   * ön-seçili öneri olarak kullanıcıya gösterilir ve kararı o verir.
   */
  if (isInferenceOnlyAnswer(input.state)) return false;

  /**
   * BİLİNÇLİ DEĞER TAŞIMAYAN CEVAP — TEK KANONİK ÖLÇÜT (D3f Dilim 1).
   *
   * Burada eskiden karar İKİ ayrı yerden veriliyordu: elle yazılmış bir
   * `kind` listesi (`ANY || NOT_APPLICABLE`) ve `parseSoftStatus` ile
   * YERELLEŞTİRİLMİŞ ETİKETİN ayrıştırılması ("bilmiyorum", "henüz
   * bilmiyorum"). Etiketten karar vermek, kullanıcının gördüğü metni bir
   * sözleşme hâline getiriyordu; metin değişince cevap sessizce kayboluyordu.
   *
   * Karar artık kanonik moddan ve açık kullanıcı kaynağından okunur. PROFİL
   * POLİTİKASI DEĞİŞMEZ: hangi sorunun "Bilmiyorum" ya da "Fark etmez" ile
   * geçilebileceğine profil karar vermeye devam eder.
   */
  if (input.importance === "publish_required" && kind === "UNKNOWN") return false;
  if (input.fieldKey === "quantity" && input.importance === "publish_required") {
    return isPurchaseQuantityComplete(value);
  }
  if (input.fieldKey === "budget") return isBudgetSatisfiedForPublish(value);
  if (isDeliberateNonValueAnswer(input.state)) {
    if (input.importance === "optional") return true;
    return kind === "UNKNOWN" ? input.allowUnknown : input.allowDontCare;
  }

  if (input.fieldKey === "budget") {
    return isBudgetSatisfiedForPublish(value);
  }
  if (input.fieldKey === "city") {
    const loc = parseLocationStatus(value);
    if (
      loc === "nationwide" ||
      loc === "remote" ||
      loc === "no_location_preference"
    ) {
      return true;
    }
    if (value.includes("/")) {
      const [il, ilce] = value.split("/").map((p) => p.trim());
      return Boolean(il && ilce);
    }
    // Çoklu-il seçici yalın il ("Ankara") veya il listesi ("İstanbul, Ankara")
    // üretebilir — ilçe "Tümü" bilinçli bir cevaptır, tatmin sayılır.
    if (hasRealValue) return true;
    if (soft === "unknown" && input.allowUnknown) return true;
    return false;
  }

  if (kind === "VALUE" && hasRealValue) return true;
  if (soft === "open_to_offers" && input.fieldKey === "budget") return true;
  if (soft === "unknown" && input.allowUnknown) return true;
  if (soft === "no_preference" && input.allowDontCare) return true;
  if (soft === "flexible" && input.allowDontCare) return true;
  if (input.optionallySkipped && input.importance !== "publish_required") return true;
  if (hasRealValue) return true;
  return false;
}

function escapesFor(input: {
  fieldKey: string;
  allowUnknown: boolean;
  allowDontCare: boolean;
  importance: QuestionImportance;
  categoryId?: string;
  needType?: string | null;
  remoteEligible?: boolean;
}): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const isRealEstate = input.categoryId === "real-estate";
  /* Yazılım / web projesi her zaman uzaktan yapılabilir (kurucu,
     2026-09-12); ürün sözcüğü imzasına bağlı değildir. */
  const isSoftwareProject =
    input.categoryId === "technology" && input.needType === "software";
  const isServiceLike =
    isSoftwareProject ||
    ((input.categoryId === "services" || input.categoryId === "health") &&
      input.remoteEligible !== false);

  if (input.fieldKey === "budget") {
    // Tek kaçış: teklifleri görmek — bilmiyorum/farketmez bütçede yok (kurucu).
    out.push({
      label: "Teklifleri görmek istiyorum",
      value: "open_to_offers",
    });
    return out;
  }
  if (input.fieldKey === "city") {
    if (isRealEstate) {
      // RE must collect verified il+ilçe — do not soft-bypass with nationwide/remote
      if (input.allowUnknown) {
        out.push({ label: "Henüz bilmiyorum", value: "unknown" });
      }
      return out;
    }
    // Kurucu kararı (2026-08-23): "Türkiye geneli" ve "Konum fark etmez"
    // çipleri kalktı — il listesindeki "Tümü" seçeneği aynı işi görür.
    if (isServiceLike) {
      out.push({ label: "Uzaktan", value: "remote" });
    }
    if (input.allowUnknown) {
      out.push({ label: "Henüz bilmiyorum", value: "unknown" });
    }
    return out;
  }
  if (input.fieldKey === "dimensions") {
    out.push(
      { label: "Ölçüyü bilmiyorum", value: "unknown" },
      { label: "Standart ölçü önerilsin", value: "unknown" },
    );
  }
  if (input.allowUnknown && input.fieldKey !== "dimensions") {
    out.push({ label: "Henüz bilmiyorum", value: "unknown" });
  }
  if (input.allowDontCare) {
    out.push({ label: "Fark etmez", value: "no_preference" });
  }
  /*
    YAYINI KİLİTLEMEYEN HER SORU ATLANABİLİR (kurucu: "bir şey atlanmasın,
    kalsın sorulsun ama elzem olmasın"; 2026-11-30: "isteğe bağlı olan
    bilgileri girmek zorunda kalıyor"). "İSTEĞE BAĞLI" etiketli emlak
    soruları (işlem, emlak tipi, oda, m²) yalnız `optional` önemde atlama
    sunuluyordu; teklif değeri taşıyan isteğe bağlı sorularda hiç çıkış yoktu.
  */
  if (input.importance !== "publish_required") {
    out.push({ label: "Şimdilik geç", value: "skip_optional" });
  }
  return out;
}

function defaultPrompt(fieldKey: string, fallback?: string): string {
  if (fallback) return fallback;
  /* Ortak alanın kendi cümlesi vardır; "Adet bilgisini ekleyelim." gibi
     yedek etiket kullanıcıya gösterilmez (kurucu, 2026-09-12). */
  if (fieldKey === "quantity") return "Satın alma miktarı ve birimi nedir?";
  /* Ham İngilizce anahtar kullanıcıya ASLA gösterilmez; Türkçe etiket
     kanonik haritadan gelir, o da yoksa nötr bir cümleye düşülür. */
  const label = fieldDisplayLabel(fieldKey);
  return label ? `${label} bilgisini ekleyelim.` : "Bir detayı birlikte ekleyelim.";
}

/**
 * Schedule application fields and the next optional product topic.
 */
export function scheduleNextQuestions(input: {
  /** Conversation may show optional topics before city/budget. Publication gates never change. */
  previewRecommended?: boolean;
  optionalProductQuestionsManagedExternally?: boolean;
  /** Wait for the external product stage; retain publication blockers. */
  productQuestionsPending?: boolean;
  /**
   * Maira'nın (dış asistan) isteğe bağlı ürün soruları sürüyor. Yayını
   * kilitleyen sorular yine görünür, yayın kapısı bunu beklemez (kurucu,
   * 2026-11-30: "isteğe bağlı olan bilgileri girmek zorunda kalıyor ... talep
   * yayınla butonu çıkmıyor").
   */
  assistantQuestionsPending?: boolean;
  /** An understood physical product on the non-catalog assistant route. */
  verifiedOutsideProduct?: boolean;
  categoryId: string;
  needType?: string | null;
  /** Talep metni: kiralama gibi satın alma olmayan ihtiyaç miktar sorulmaz. */
  rawText?: string | null;
  /**
   * Detected product/appliance type — activates product-scoped questions
   * (TV → screen size, klima → BTU) and keeps them silent otherwise.
   */
  productType?: string | null;
  hybridCandidates: QuestionCandidate[];
  /** Common + dynamic draft values */
  values: Record<string, string | undefined>;
  /** Hybrid field kinds when available */
  fieldStates?: Record<string, FieldAnswerState | undefined>;
  /** Keys the user optionally skipped (optional only) */
  optionalSkippedKeys?: Set<string> | string[];
  /**
   * Soru editörünün bu talep için anlamsız bulduğu isteğe bağlı sorular
   * (question-edit-apply.ts). Kişinin geçtiği soru gibi kapanır ama ürün
   * özelliği tavanından yer tutmaz; yayını kilitleyen soruyu kapatamaz.
   */
  editorSkippedKeys?: Iterable<string>;
  /** Keys already answered this session */
  answeredKeys?: Set<string> | string[];
  /** Request-scoped shown topics survive text edits and plan changes. */
  shownTopicKeys?: string[];
  activeShownTopicKey?: string | null;
  /** Real-estate: treat city as unsatisfied unless il+ilçe present */
  realEstateLocationComplete?: boolean;
  isRemoteService?: boolean;
}): ScheduleResult {
  const answered = new Set(
    Array.isArray(input.answeredKeys)
      ? input.answeredKeys
      : [...(input.answeredKeys ?? [])],
  );
  const userSkipped = new Set(
    Array.isArray(input.optionalSkippedKeys)
      ? input.optionalSkippedKeys
      : [...(input.optionalSkippedKeys ?? [])],
  );
  const optionalSkipped = new Set([...userSkipped, ...(input.editorSkippedKeys ?? [])]);

  const category = getCategoryById(input.categoryId);
  const commonKeys = new Set(
    (category?.commonFields ?? []).map((f) => f.key),
  );

  // Product context: explicit input wins; otherwise derive from the values /
  // field states every caller already passes — so TV gets its screen-size
  // question no matter which wrapper invoked the scheduler.
  const suppliedProduct =
    input.productType ??
    (input.categoryId === "automotive" &&
      ((input.needType ?? input.values.needType ?? input.fieldStates?.needType?.value) === "service" ||
      (input.needType ?? input.values.needType ?? input.fieldStates?.needType?.value) === "tire")
      ? input.values.serviceType ?? input.values.productType
      : input.values.productType) ??
    input.values.solutionType ??
    input.values.applianceType ??
    input.values.furnitureType ??
    input.values.babyProductType ??
    input.values.kitchenProductType ??
    input.values.machineType ??
    input.values.propertyType ??
    input.values.serviceType ??
    input.values.tireItemType ??
    input.fieldStates?.productType?.value ??
    input.fieldStates?.solutionType?.value ??
    input.fieldStates?.applianceType?.value ??
    input.fieldStates?.furnitureType?.value ??
    input.fieldStates?.babyProductType?.value ??
    input.fieldStates?.kitchenProductType?.value ??
    input.fieldStates?.machineType?.value ??
    input.fieldStates?.propertyType?.value ??
    input.fieldStates?.serviceType?.value ??
    input.fieldStates?.tireItemType?.value ??
    null;

  const needTypeContext =
    input.needType ??
    input.values.needType ??
    input.fieldStates?.needType?.value ??
    null;

  // Bare quantity + product often has no product field. Use only an exact
  // print contract as a question hint. Never write an answer or change category.
  let productTypeContext = suppliedProduct;
  if (!suppliedProduct && input.categoryId === "printing" && input.rawText &&
      (!input.fieldStates?.productType || input.fieldStates.productType.kind === "UNKNOWN")) {
    const phrase = input.rawText.trim().toLocaleLowerCase("tr-TR")
      .replace(/\s+(?:arıyorum|istiyorum)$/u, "");
    const quantity = /^(?:\d{1,3}(?:\.\d{3})+|\d+)\s+adet\s+(.+)$/u.exec(phrase)
      ?? /^(.+?)\s+(?:\d{1,3}(?:\.\d{3})+|\d+)\s+adet$/u.exec(phrase);
    const name = quantity?.[1]?.trim();
    if (name && category?.questionContracts?.some(contract =>
      contract.whenProductTypes?.some(value => value.toLocaleLowerCase("tr-TR") === name))) {
      productTypeContext = name;
    }
  }

  const categoryProfiles = listProfilesForCategory({
    categoryId: input.categoryId,
    needType: needTypeContext,
    productType: productTypeContext,
  });
  const productContract = resolveCategoryQuestionContract({
    categoryId: input.categoryId,
    productType: productTypeContext,
    needType: needTypeContext,
  });
  const hybridCandidates = productContract
    ? input.hybridCandidates.filter((candidate) =>
        productContract.allowedCandidateFieldKeys.includes(candidate.fieldKey),
      )
    : input.hybridCandidates;
  // Global core cannot be overwritten/suppressed by category profiles.
  const listingFromValues =
    input.values.listingType?.trim() ||
    input.fieldStates?.listingType?.value?.trim() ||
    null;
  const propertyTypeFromValues =
    input.values.propertyType?.trim() ||
    input.fieldStates?.propertyType?.value?.trim() ||
    (input.categoryId === "real-estate" ? (input.productType ?? "") : "") ||
    null;
  const globalCore = globalCoreQuestionProfiles(input.categoryId, {
    listingType: listingFromValues,
    needType: needTypeContext,
    propertyType: propertyTypeFromValues,
    verifiedOutsideProduct: input.verifiedOutsideProduct,
    rawText: input.rawText,
  });
  const profileByKey = new Map<string, (typeof globalCore)[number]>();
  for (const p of categoryProfiles) profileByKey.set(p.fieldKey, p);
  for (const p of globalCore) {
    // Core wins on budget/city/delivery — category may only refine prompt via globalCore itself
    profileByKey.set(p.fieldKey, p);
  }

  const keySet = new Set<string>();
  // Always seed global core first
  for (const p of globalCore) {
    if (p.fieldKey === "city" && input.isRemoteService) {
      // Remote already chosen via locationMode — city still satisfied separately
      continue;
    }
    keySet.add(p.fieldKey);
  }
  for (const p of categoryProfiles) {
    if (p.fieldKey === "city" && input.isRemoteService) continue;
    keySet.add(p.fieldKey);
  }
  for (const c of hybridCandidates) keySet.add(c.fieldKey);
  for (const k of commonKeys) {
    /* Üretilen etiket soru olarak zamanlanmaz (D3f 3g — kanonik yetenek). */
    if (isGeneratedCommonField(k)) continue;
    keySet.add(k);
  }
  // Explicit product decisions also apply to shared and inferred time questions.
  if (productContract?.omitDeliveryQuestion) keySet.delete("delivery");

  const hybridByKey = new Map(
    hybridCandidates.map((c) => [c.fieldKey, c]),
  );

  /**
   * SORU OLMAK İÇİN PROFİL GEREKİR (kurucu, 2026-09-12).
   *
   * Ölçüldü (156 senaryo): ürün sözleşmesi olmayan kategorilerde eski form
   * alanları ("Özellikler", "Teknik özellikler", "Kullanım alanı", "Ölçüler",
   * "Uyumlu ürün kimlikleri") aday soru olarak akışa doluyordu. Beyaz eşya,
   * mobilya, ev-mutfak ve sağlıkta senaryo başına 5-7 soru bu sınıftandı;
   * kahve makinesine kurulum, sunucuya ekran boyutu soruluyor, profil
   * sorusu ham alanla iki kez geliyordu (kaç kişilik + kapasite). Kurucu
   * kuralı: sürekli serbest metin yazdırma, her kategoride aynı soru setini
   * kullanma. Karar: yalnız aday listesinden gelen ve hiçbir profil
   * çözmeyen anahtar soru olarak zamanlanmaz; alan düzenleme ekranında
   * kalır. Küresel çekirdek, kategori profilleri ve kategorinin kendi ortak
   * alanları (ör. makinede adet) bu kapıdan etkilenmez. Kategori
   * çözülmemişken ("needDescription" kaçışı) eski davranış korunur.
   */
  const declaredKeys = new Set<string>([
    ...globalCore.map((p) => p.fieldKey),
    ...categoryProfiles.map((p) => p.fieldKey),
    ...commonKeys,
  ]);
  const legacyFieldGate = Boolean(category);

  // Location already answered via mode or soft status
  const currentValue = (key: string) => {
    const canonical = input.fieldStates?.[key];
    return canonical ? (canonical.kind === "VALUE" ? canonical.value : null) : input.values[key];
  };
  const locationSatisfiedEarly = isLocationSatisfiedForPublish({
    cityValue: currentValue("city"),
    locationMode: currentValue("locationMode"),
    realEstateComplete: input.realEstateLocationComplete,
    categoryId: input.categoryId,
  });

  type Pending = ScheduledQuestion & { sortScore: number };
  const pending: Pending[] = [];

const USED_ONLY_FIELD_KEYS: ReadonlySet<string> = new Set([
  "mileage",
  "damageStatus",
  "bodyCondition",
  "operatingHours",
  "inspectionAvailability",
]);

function isExplicitNewCondition(value: string | null | undefined): boolean {
  const norm = (value ?? "").trim().toLocaleLowerCase("tr-TR");
  if (!norm) return false;
  if (/ikinci\s*el|2\.?\s*el|fark\s*etmez|ikisi|olur/iu.test(norm)) return false;
  return /^(sıfır|sifir|yeni|new|brand[_\s-]*new|0\s*km|sıfır\s*km|sifir\s*km|bayi)$/iu.test(norm);
}

function isPastOnlyModelYear(value: string | null | undefined, currentYear = new Date().getFullYear()): boolean {
  const raw = (value ?? "").trim();
  if (!raw) return false;
  // Open-ended minimum ("2020+", "2020 ve sonrası", "2020 üzeri") can still include brand-new years.
  if (/\+|sonra|üzeri|uzeri|ve\s*üstü|ve\s*ustu|min/iu.test(raw)) return false;
  const years = [...raw.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map((m) => Number(m[1]));
  if (years.length === 0) return false;
  const maxYear = Math.max(...years);
  // Allow currentYear and currentYear - 1 for unsold dealer stock; anything older cannot be "Sıfır".
  return maxYear <= currentYear - 2;
}

function hasUsedMileageOrHours(value: string | null | undefined): boolean {
  const raw = (value ?? "").trim();
  if (!raw) return false;
  if (/^(0|sıfır|sifir|0\s*km|0\s*saat|fark\s*etmez)$/iu.test(raw)) return false;
  return /[1-9]/.test(raw);
}

function isPureElectricFuel(value: string | null | undefined): boolean {
  const norm = (value ?? "").trim().toLocaleLowerCase("tr-TR");
  if (!norm || /hibrit|hybrid|benzin|dizel|lpg/iu.test(norm)) return false;
  return /elektrik|electric|\bev\b/iu.test(norm);
}

function isServiceOrRepairNeed(needType: string | null | undefined, categoryId: string | null | undefined): boolean {
  if (categoryId === "services") return true;
  const norm = (needType ?? "").trim().toLocaleLowerCase("tr-TR");
  return /^(service|repair|maintenance|installation|hizmet|tamir|bakım|bakim|servis|montaj|kurulum)$/iu.test(norm);
}

/**
 * MANTIKEN ÇELİŞEN VEYA GEREKSİZ SORULAR SORULMAZ (kurucu, 2026-12-06:
 * "2020 model bir araç arıyorum, sıfır mı ikinci el mi soruyor; çok mantıksız").
 * Mevcut cevaplar bir sorunun yanıtını fiziksel/mantıksal olarak zaten
 * belirliyorsa o soru zamanlayıcıdan düşer.
 */
function isLogicallyContradictedQuestion(input: {
  fieldKey: string;
  categoryId?: string | null;
  needType?: string | null;
  getValue: (key: string) => string | null | undefined;
}): boolean {
  const { fieldKey, categoryId, needType, getValue } = input;
  const isPartNeed = (needType ?? "").trim().toLocaleLowerCase("tr-TR") === "part";
  const conditionVal = getValue("condition");
  const modelYearVal = getValue("modelYear") ?? getValue("year") ?? getValue("yearMax");
  const mileageVal = getValue("mileage");
  const hoursVal = getValue("operatingHours");
  const fuelVal = getValue("fuel") ?? getValue("fuelType");
  const buildingAgeVal = getValue("buildingAge");
  const newBuildVal = getValue("newBuildPreference");

  if (fieldKey === "condition" && !isPartNeed && isPastOnlyModelYear(modelYearVal)) return true;
  if (fieldKey === "condition" && !isPartNeed && (hasUsedMileageOrHours(mileageVal) || hasUsedMileageOrHours(hoursVal))) return true;
  if (fieldKey === "condition" && !isPartNeed && isServiceOrRepairNeed(needType, categoryId)) return true;
  if (isExplicitNewCondition(conditionVal)) {
    if (USED_ONLY_FIELD_KEYS.has(fieldKey)) return true;
    if (fieldKey === "modelYear" && !isPartNeed) return true;
  }
  if (categoryId === "real-estate") {
    if (fieldKey === "newBuildPreference" && (buildingAgeVal ?? "").trim().length > 0) return true;
    if (fieldKey === "buildingAge" && /yeni\s*bina\s*şart|sıfır|sifir/iu.test(newBuildVal ?? "")) return true;
  }
  if (fieldKey === "transmission" && categoryId === "automotive" && isPureElectricFuel(fuelVal)) return true;
  return false;
}

  for (const fieldKey of keySet) {
    // Hybrid candidates can arrive independently of the profile list.
    if (!allowsBrandModel(input.categoryId) && ["brand", "model", "brandPreference"].includes(fieldKey)) continue;
    // One optional-question authority: keep only application/routing controls
    // when the persistent assistant owns product questions and their budget.
    if (input.optionalProductQuestionsManagedExternally &&
      !APPLICATION_FIELD_KEYS.has(fieldKey) && fieldKey !== "title" && fieldKey !== "locationMode" &&
      !(fieldKey === "condition" && needTypeContext === "part") &&
      !["needType", "productType", "applianceType", "solutionType", "furnitureType", "babyProductType", "kitchenProductType", "machineType", "propertyType", "listingType"].includes(fieldKey)) continue;
    if (isGeneratedCommonField(fieldKey)) continue;
    /* Kiralanan ürünün sıfırı ikinci eli sorulmaz (application-fields.ts isRentalRequest). */
    if (fieldKey === "condition" && isRentalRequest({ needType: needTypeContext, rawText: input.rawText })) continue;
    /*
      HİZMETTE TALEP TÜRÜ BİLİNİYORSA SORULMAZ (ölçüldü 2026-12-13). 7 Aralık'ta
      eklenen "Ne tür bir hizmet arıyorsunuz?" sorusu, cümleden zaten "hizmet"
      okunmuşken de sıraya giriyordu ve seçeneği yoktu: "boya badana" yazan
      kişi bütçe ve konumdan sonra boş bir soru görüyordu (canlıda "Sıradaki
      sorular: Talep türü"). Değer okunmuşsa soru sıraya girmez; karttaki
      "Talep türü" satırından serbest cevapla yine açılabilir. Soruya seçenek
      eklenmedi: tek seçenek serbest cevap yolunu kapatıyordu
      (verify-request-composer-v2-controls, verify-maira-answer-contract-v1).
    */
    /* Sayfa talep türünü alan listesinde değil `needType` parametresinde verir; ikisi de okunur (canlıda ölçüldü). */
    if (fieldKey === "needType" && input.categoryId === "services" && String(currentValue("needType") ?? input.needType ?? "").trim()) continue;
    if (isLogicallyContradictedQuestion({
      fieldKey,
      categoryId: input.categoryId,
      needType: needTypeContext,
      getValue: (key) => {
        const val = currentValue(key);
        return val == null ? null : String(val);
      },
    })) continue;
    if (
      fieldKey === "city" &&
      input.categoryId === "real-estate" &&
      input.realEstateLocationComplete
    ) {
      continue;
    }
    if (fieldKey === "city" && (input.isRemoteService || locationSatisfiedEarly)) {
      continue;
    }
    if (
      fieldKey === "locationMode" &&
      (input.isRemoteService ||
        parseLocationStatus(input.values.locationMode) === "remote")
    ) {
      continue;
    }

    const resolvedProfile =
      profileByKey.get(fieldKey) ??
      resolveProfileForField({
        fieldKey,
        categoryId: input.categoryId,
        needType: needTypeContext,
        productType: productTypeContext,
      });
    if (!resolvedProfile && legacyFieldGate && !declaredKeys.has(fieldKey)) {
      continue;
    }
    const profile =
      resolvedProfile ??
      ({
        fieldKey,
        prompt: hybridByKey.get(fieldKey)?.label ?? defaultPrompt(fieldKey),
        /**
         * HAM ANAHTAR ÖZET ETİKETİ OLARAK GÖSTERİLMEZ (P2-11, 2026-09-23).
         *
         * Yedek değer `fieldKey`ti; profili olmayan bir alan ekranda
         * "quantity" diye görünüyordu (ölçüldü: Sağlık ve Makine'de 8 vaka).
         * `prompt` aynı durumda zaten kanonik etiket haritasına düşüyordu —
         * yani doğru cevap iki satır yukarıda vardı ve buraya
         * uygulanmamıştı. Etiket artık aynı otoriteden gelir; hiçbir yeni
         * harita eklenmez.
         */
        summaryLabel:
          hybridByKey.get(fieldKey)?.label ?? fieldDisplayLabel(fieldKey) ?? fieldKey,
        importance: "optional" as const,
        rank: 10,
        allowUnknown: true,
        allowDontCare: true,
      });

    /*
      MODEL LİSTESİ YOKSA MODEL SORULMAZ (kurucu, 2026-12-04: "model tercihi
      soruyorsun da model tercihleri listede yok ki"). Model listesi yalnız
      otomotivde ve teknolojide, o da marka biliniyorsa vardır
      (`modelOptionsForBrand`). Diğer her yerde soru yalnız "Listede yok",
      "Fark etmez" ve "Şimdilik geç" ile geliyordu: ölçüldü, "arçelik buzdolabı"
      akışında yedinci soru buydu. Veri yoksa kolon açılmaz; model yazmak
      isteyen cümlesine ya da karta yazar. Yayını kilitleyen bir model sorusu
      (bugün yok) bu kuralın dışındadır.

      OTOMOTİV BU KURALIN DIŞINDADIR. Orada model aracın kendisidir: parça,
      aksesuar ve servis taleplerinde ("Araba için şanzıman", "PPF kaplama")
      marka seçilmese de aracın modeli sorulur ve kişi yazar; marka seçilince
      liste gelir. Tam batarya bunu gösterdi: kural otomotive de uygulanınca
      iki eski doğrulayıcı (cevap kalıcılığı, PPF akışı) kırmızı verdi.
    */
    if (
      (fieldKey === "model" || fieldKey === "series") &&
      input.categoryId !== "automotive" &&
      profile.importance !== "publish_required" &&
      modelOptionsForBrand({ categoryId: input.categoryId, brand: String(currentValue("brand") ?? ""), productType: productTypeContext }).length === 0
    ) {
      continue;
    }

    /* Mahalle yalnız tek ilçe biliniyorken sorulur: liste o ilçenin listesidir.
       "Tümü" ya da birden çok ilçe seçildiyse sorulacak tek liste yoktur. */
    if (fieldKey === "neighborhoods" && !singleDistrictOf(String(currentValue("city") ?? ""))) continue;

    const state: FieldAnswerState = {
      ...(input.fieldStates?.[fieldKey] ?? {}),
      value: input.fieldStates?.[fieldKey]
        ? input.fieldStates[fieldKey].value ?? null
        : input.values[fieldKey] ?? null,
    };

    /*
      EMLAKTA YALIN İL KONUM CEVABI DEĞİLDİR (canlı sitede ölçüldü,
      2026-11-30). "Ankara'da satılık 3+1 daire arıyorum" yazan kişide şehir
      alanı "Ankara" değerini taşıdığı için bu soru hiç sorulmuyordu; yayın
      kapısı ise emlakta il ve ilçe istiyor. Sonuç: ekranda isteğe bağlı
      sorular dönüyor, "yayına 1 soru" yazıyor, ilçe sorusu hiç gelmiyor ve
      yayın düğmesi çıkmıyordu. Emlakta şehir sorusu yalnız yayın kapısının
      kabul ettiği konumla kapanır; o durumda yukarıda zaten atlanmıştır.
    */
    const realEstateCityOpen = fieldKey === "city" && input.categoryId === "real-estate";
    /*
      TAHMİN EDİLEN TALEP TÜRÜ SORUYU KAPATMAZ (kurucu, 2026-12-02: "yalnız
      ürün adı yazıldıysa hep sor", "emin değilken öneriyle sor"). "televizyon"
      yazınca motor talep türünü donanım diye tahmin ediyor, tahmin değer
      çantasına düşüyor ve soru hiç sorulmuyordu; kişi kurulum ya da servis
      istiyor olabilir. Aday öneri taşıyorsa (onaylanmamış çıkarım) soru
      önerisiyle birlikte sorulur. Cümlenin kendisi olan talep türü
      ("televizyon arıyorum", "laptop tamiri") öneri değil beyandır ve
      sorulmaz. Yalnız talep türü için: öbür alanlarda tahmin bugünkü gibi
      sessizce doldurur.
    */
    /* Geçilen soru geri gelmez: ölçüldü (2026-12-02), "Şimdilik geç" denilen tahminli talep türü
       her seferinde yeniden soruluyordu, çünkü tahmin geçme kaydını da eziyordu. */
    const guessedNeedType =
      fieldKey === "needType" &&
      !optionalSkipped.has(fieldKey) &&
      hybridByKey.get(fieldKey)?.inferredSuggestion?.confirmed === false;
    const satisfied = !realEstateCityOpen && !guessedNeedType && isFieldSatisfied({
      fieldKey,
      state,
      importance: profile.importance,
      allowUnknown: Boolean(profile.allowUnknown),
      allowDontCare: Boolean(profile.allowDontCare),
      optionallySkipped: optionalSkipped.has(fieldKey),
    });
    // A session ledger is not an answer store. Cleared canonical answers must
    // reopen even when their old key is still in the UI's history.
    const draftAnswer = answered.has(fieldKey) &&
      (!input.fieldStates ||
        (!input.fieldStates[fieldKey] && Boolean(input.values[fieldKey]?.trim())));
    if (satisfied || (draftAnswer && profile.importance !== "publish_required")) continue;

    if (fieldKey === "quantity" && profile.importance !== "publish_required" && !input.fieldStates?.quantity && (input.values.quantity ?? "").trim()) {
      continue;
    }

    const hybrid = hybridByKey.get(fieldKey);
    const importance = profile.importance;
    const sortScore =
      importanceRank(importance) +
      (profile.rank ?? 0) +
      (hybrid?.priorityScore ?? 0) * 10;

    let quickChoices = (hybrid?.quickChoices ?? []).filter(
      (c) =>
        !/^fark\s*etmez$/i.test(c.label) &&
        c.value !== "fark-etmez" &&
        c.value !== "no_preference",
    );
    // Product-scoped profiles ship their own one-tap options.
    if (quickChoices.length === 0 && profile.quickChoices?.length) {
      quickChoices = profile.quickChoices;
    }
    if (fieldKey === "locationMode" && quickChoices.length === 0) {
      quickChoices = [
        { label: "Uzaktan uygun", value: "remote" },
        { label: "Yerinde olsun", value: "onsite" },
      ];
    }
    if (fieldKey === "city" && quickChoices.length === 0) {
      quickChoices = [
        { label: "İl ve ilçe belirt", value: "__location_city__" },
      ];
    }
    if (fieldKey === "budget") {
      quickChoices = [
        { label: "Bütçe aralığı belirt", value: "__budget_range__" },
      ];
    }

    // Tahmin cevabı kapatamaz ama boşa da gitmez: ön-seçili öneri olur.
    const inferenceSuggestion = isInferenceOnlyAnswer(state)
      ? (state.value ?? "").trim()
      : "";

    pending.push({
      fieldKey,
      initialValue: fieldKey === "quantity" && !isInferenceOnlyAnswer(state) ? state.value ?? undefined : undefined,
      suggestedValue: inferenceSuggestion || undefined,
      suggestedValueAuthority: inferenceSuggestion
        ? ("INFERENCE_ONLY" as const)
        : undefined,
      prompt: profile.prompt,
      summaryLabel: profile.summaryLabel,
      importance,
      allowUnknown: Boolean(profile.allowUnknown),
      allowDontCare: Boolean(profile.allowDontCare),
      inputHint: profile.inputHint ?? "text",
      budgetBasis: profile.budgetBasis,
      priorityScore: hybrid?.priorityScore ?? 0.5,
      quickChoices:
        fieldKey === "budget" || fieldKey === "city"
          ? undefined
          : quickChoices,
      escapeChoices: escapesFor({
        fieldKey,
        allowUnknown: Boolean(profile.allowUnknown),
        allowDontCare: Boolean(profile.allowDontCare),
        importance,
        categoryId: input.categoryId,
        needType: needTypeContext,
        remoteEligible: isRemoteEligibleService(productTypeContext),
      }),
      placeholder:
        fieldKey === "budget"
          ? profile.budgetBasis === "monthly"
            ? "Örn. 25.000 TL / ay"
            : "Örn. 50.000 TL veya 40–60 bin"
          : fieldKey === "city"
            ? "Örn. İstanbul / Kadıköy"
            : hybrid?.placeholder,
      categoryId: input.categoryId,
      sortScore,
    });
  }

  /**
   * YALNIZ MARKA ÜRÜN DEĞİLDİR; ÜRÜN SORULUR (kurucu, 2026-11-30).
   *
   * "Dyson yazmışım, 1 adet belirtmişim ama dysonun neyini istediğimi
   * yazmamışım; yine de talebi onaylıyorsun." Metin bir marka söylüyor ama
   * ne ürünü ne modeli söylüyorsa tedarikçi neye teklif vereceğini bilemez.
   * Bu durumda ürün sorusu yayın kapısıdır ve ilk sorulur. Seçenekler
   * markanın pazar verisinden gelir (uydurulmaz); veri yoksa soru yazmalıdır.
   * Araçta marka aracın kendisini söyler; emlakta marka yoktur.
   */
  const brandValue =
    (input.fieldStates?.brand?.kind === "VALUE" ? input.fieldStates.brand.value : null) ??
    (input.fieldStates?.brand ? null : input.values.brand) ??
    "";
  const identityKnown = PRODUCT_IDENTITY_FIELD_KEYS.some((key) => {
    const field = input.fieldStates?.[key];
    return field ? field.kind === "VALUE" && Boolean(field.value?.trim()) : Boolean(input.values[key]?.trim());
  });
  const needTypeKnown = Boolean(needTypeContext);
  if (
    brandValue.trim() &&
    !identityKnown &&
    !needTypeKnown &&
    input.categoryId !== "automotive" &&
    input.categoryId !== "real-estate" &&
    !input.values[PRODUCT_IDENTITY_KEY]?.trim() &&
    !answered.has(PRODUCT_IDENTITY_KEY)
  ) {
    const brand = brandValue.trim();
    pending.push({
      fieldKey: PRODUCT_IDENTITY_KEY,
      prompt: `${brand} markasından hangi ürünü arıyorsunuz?`,
      summaryLabel: "Ürün",
      importance: "publish_required",
      allowUnknown: false,
      allowDontCare: false,
      inputHint: "select",
      priorityScore: 1,
      quickChoices: marketProductTypesForBrand(brand),
      escapeChoices: [],
      placeholder: `Örn. ${brand} süpürge, ${brand} V15`,
      categoryId: input.categoryId,
      sortScore: Number.POSITIVE_INFINITY,
    });
  }

  pending.sort((a, b) => b.sortScore - a.sortScore);

  // Required application fields gate publication; product-topic questions remain optional.
  const publishRequired = pending.filter(
    (p) => p.importance === "publish_required",
  );

  /**
   * ÇIKARIM DOĞRULAMASI YAYINI KİLİTLER (kurucu eki, 2026-08-26).
   *
   * Kural DAR tutulur ve iki koşulun BİRLİKTE sağlanmasını ister:
   *   1. Alanın değeri YALNIZ Talepo'nun çıkarımından geliyor (öneri var), ve
   *   2. Alan yönlendirme açısından kritik (`routing_critical`).
   *
   * Gerekçe asimetriktir: boş bırakılmış bir routing sorusu talebi eksik
   * bırakır — kullanıcı ne olduğunu bilir. Doğrulanmamış bir çıkarım ise
   * talebi YANLIŞ havuza gönderir ve kullanıcı bunu hiç görmez. Bu yüzden
   * kural bütün routing alanlarına YAYILMAZ: önerisi olmayan routing sorusu
   * eskisi gibi atlanabilir kalır.
   */
  const unconfirmedInference = pending.filter(
    (p) =>
      p.suggestedValueAuthority === "INFERENCE_ONLY" &&
      p.importance === "routing_critical",
  );

  const blockingCritical = [
    ...publishRequired,
    ...unconfirmedInference.filter(
      (p) => !publishRequired.some((b) => b.fieldKey === p.fieldKey),
    ),
  ];

  /**
   * ÖNCE ZORUNLULAR, SONRA DETAY (kurucu, 2026-09-12; 2026-11-30'da
   * yeniden onaylandı: "alışılagelmiş hangisi ise o olsun").
   *
   * Yayını kilitleyen bir soru açıkken (ürün kimliği, miktar, bütçe,
   * il/ilçe) ekrana yalnız onlar çıkar; hepsi kapanınca "Talebi
   * detaylandır" aşamasında kalan bütün kategori soruları sırayla gelir.
   * Hiçbir soru düşmez ("bir şey atlanmasın, kalsın sorulsun ama elzem
   * olmasın"); detay sorusu atlanabilir ve yayını kilitlemez. 2026-11-30
   * gecesi gelen "en çok iki ürün konusu, kalanlar yalnız çip" kuralı bu
   * yüzden geri alındı. Ekranda en çok üç soru durur (MAX_VISIBLE).
   */
  const isProductTopic = (key: string) => !APPLICATION_FIELD_KEYS.has(key) && key !== "title" &&
    key !== PRODUCT_IDENTITY_KEY &&
    profileByKey.get(key)?.importance !== "routing_critical" &&
    !["needType", "productType", "applianceType", "solutionType", "furnitureType", "babyProductType", "kitchenProductType", "machineType", "propertyType", "listingType"].includes(key);
  const essentialsPhase = resolveQuestionPhase(pending);
  const visibleSource = input.productQuestionsPending
    ? []
    : essentialsPhase === "essentials" || input.assistantQuestionsPending
      ? publishRequired
      : pending;
  const visible = visibleSource.slice(0, MAX_VISIBLE).map((item) => {
    const { sortScore: _score, ...q } = item;
    void _score;
    return { ...q, consumesProductTopic: isProductTopic(q.fieldKey) };
  });
  const phase = resolveQuestionPhase(visible);

  const blocking = blockingCritical.map((c) => c.fieldKey);
  const canEnterReview = !input.productQuestionsPending && blockingCritical.length === 0;

  /* Öne çıkarılan sorular: yalnız talep yayına hazırken, yalnız kurucunun saydıkları, sıralamanın
     kendi sırasıyla. Görünür üçlüden bağımsızdır: "sıfır mı ikinci el mi" dördüncü sırada da olsa gelir. */
  const propertyType = input.fieldStates?.propertyType?.value ?? input.values.propertyType ?? null;
  /* Ürünün kendi özellik sorusu: hazır ürün listesinden ya da yapay zekânın ürün rehberinden (kurucu, 2026-12-03). */
  const isProductFeature = (key: string) => {
    const profile = profileByKey.get(key);
    return Boolean(profile?.productGuide || profile?.contractScope?.whenProductTypes?.length);
  };
  /* Tavan bütün akış içindir: cevaplanan ya da geçilen özellik de bir yer tutar, yoksa
     her geçişte sıradaki özellik açılır ve kişi beş altı özellik sorusuyla karşılaşır. */
  /* Kişinin kendi yazdığı özellik yer tutmaz ("12000 btu" yazana klima tipi yine sorulur). */
  const featuresDone = [...profileByKey.keys()].filter((key) => {
    if (!isProductFeature(key) || PRODUCT_FEATURE_EXEMPT.has(key)) return false;
    if (userSkipped.has(key)) return true;
    const provenance = input.fieldStates?.[key]?.provenance;
    return provenance === "EXPLICIT_BROWSE" || (answered.has(key) && provenance !== "EXPLICIT_TEXT");
  }).length;
  let featureSlots = Math.max(0, MAX_RECOMMENDED_FEATURES - featuresDone);
  const recommended = canEnterReview || input.previewRecommended
    ? withoutRepeatedWhen(
        input.categoryId,
        pending.filter((item) => {
          const productFeature = isProductFeature(item.fieldKey);
          // Keep the chat's relevant application controls available before asking about budget.
          if (input.previewRecommended) {
            if (input.categoryId === "real-estate" && item.fieldKey === "listingType") return true;
            if (input.categoryId === "automotive" && ["tireSize", "tireSeason", "tireQuantity"].includes(item.fieldKey)) return true;
            if (input.categoryId === "technology" && (needTypeContext === "service" || needTypeContext === "software") &&
                ["platform", "userCount", "delivery"].includes(item.fieldKey)) return true;
            if (item.fieldKey === "quantity" && globalCore.some(p => p.fieldKey === "quantity")) return true;
            if (item.fieldKey === "diaperSize") return true;
          }
          if (input.categoryId === "printing" && item.fieldKey === "dimensions" && profileByKey.has("boxType")) return true;
          if (!isRecommendedQuestion({ categoryId: input.categoryId, fieldKey: item.fieldKey, propertyType, productFeature })) return false;
          if (!productFeature || PRODUCT_FEATURE_EXEMPT.has(item.fieldKey) || !isProductRootCategory(input.categoryId)) return true;
          if (featureSlots <= 0) return false;
          featureSlots -= 1;
          return true;
        }),
        profileByKey.keys(),
      ).map((item) => {
          const { sortScore: _score, ...q } = item;
          void _score;
          return { ...q, consumesProductTopic: isProductTopic(q.fieldKey) };
        })
    : [];

  return {
    visible,
    recommended,
    remainingCriticalCount: blockingCritical.length,
    remainingOptionalCount: pending.length - blockingCritical.length,
    canEnterReview,
    blockingFieldKeys: blocking,
    blockingLabels: blockingCritical.map((c) => c.summaryLabel),
    phase,
    phaseHeading: PHASE_HEADINGS[phase],
  };
}

export function softStatusFromAnswerValue(
  value: string,
): SoftAnswerStatus | "skip_optional" | null {
  const fold = value.trim().toLocaleLowerCase("tr-TR");
  if (fold === "skip_optional" || fold === "skip") return "skip_optional";
  return parseSoftStatus(value);
}
