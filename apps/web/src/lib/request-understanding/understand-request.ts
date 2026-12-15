import { readNamedTradeProduct } from "./named-trade-product";
import { LEARNED_ROUTE_EVIDENCE, matchLearnedRoute } from "./learned-routes";
import { GUIDE_BRAND_EVIDENCE, guideBrandKey, matchGuideBrand } from "./guide-brands";
import { readExplicitPurchaseQuantity } from "../request-composer/application-fields";
import {
  decisionStatus,
  UNDERSTANDING_CONFIDENCE_WEIGHTS,
  UNDERSTANDING_PENALTIES,
} from "@/lib/request-understanding/confidence-config";
import { foldTr } from "./tr-fold";
import {
  isRemovedMedicalTestingRequest,
  withinOneEdit,
  readPharmacyScope,
} from "./pharmacy-scope-gate";
import { readProhibitedScope, readSupplyListingForm } from "./prohibited-scope";
import { lastikWheelOrServiceSignal, MISSING_PRODUCT_CONTEXT, NAMED_PRODUCT_EVIDENCE, OUT_OF_SCOPE_PRODUCT_EVIDENCE, RETAIL_ROOTS } from "./category-gate";
import { automotiveServiceName, namesVehicleContext, targetHasAutomotiveSense, targetIsVehicleService, vehicleServiceCompound } from "./vehicle-context";
import {
  getRequestDecisionProvider,
  getRequestDecisionProviderForRequest,
} from "@/lib/request-decisions/get-provider";
import type { JevDecisionBundle } from "@/lib/request-decisions/jev";
import {
  isOutOfTaxonomy,
  markOutOfTaxonomy,
} from "@/lib/request-decisions/out-of-taxonomy";
import { hasNoCategoryMembership } from "@/lib/request-decisions/category-membership-proof";
import {
  collectIntentSignals,
  needTypeForIntent,
  resolveIntentFromSignals,
  subjectKindForIntent,
} from "@/lib/request-understanding/intent-signals";
import { isProductTypePhrase } from "@/lib/product-identity/identity-candidates";
import {
  classifyBrandEvidence,
  extractAssertedBrand,
  type BrandEvidenceStatus,
} from "@/lib/product-identity/brand-extraction";
import { isNonBrandDomainEntity } from "@/lib/catalog";
import { normalizeUnderstandingInput } from "@/lib/request-understanding/normalize";
import { readTireRequestContext, withoutRejectedTireMentions } from "./tire-request-context";
import { withoutRejectedRequestClauses } from "@/lib/ai/parser/negation";
import {
  classifyModelTokenEvidence,
  classifyNumbers,
  looksLikeTelevisionScreenContext,
  looksLikeYearToken,
  modelIdentifierTokens,
  primaryQuantity,
  primaryYear,
  type ClassifiedNumber,
} from "@/lib/request-understanding/number-role";
import {
  assignAttributeIfNotWeaker,
  clamp01,
  partitionFacts,
  uv,
} from "@/lib/request-understanding/provenance";
import type {
  RequestIntent,
  RequestScope,
  RequestUnderstandingResult,
  SubjectKind,
  UnderstandingAmbiguity,
  UnderstandingContradiction,
  UnderstandingDecision,
  UnderstandingValue,
} from "@/lib/request-understanding/types";
import { detectCategoryResult, hasFurnitureObjectNoun, namesVehicleSpeaker } from "@/lib/ai/parser/category";
import { findCanonicalCategoryClaim, isCanonicalWholeProductPhrase } from "@/lib/taxonomy/phrase-classification";
import { founderAlwaysAskFor } from "@/lib/taxonomy/routing-ambiguity-policy";
import { categoryOwnsServiceLeaves } from "@/lib/taxonomy/registry";
import { extractBudgetFromText } from "@/lib/ai/parser/budget";
import { detectCity } from "@/lib/ai/parser/entity";
import { findProvinceAndDistrictInText, textMentionsPlace, withoutBrandPlaceNames } from "@/lib/geo/turkey-districts";
import {
  getStrategyAttributeProfile,
  type PriceStrategyKey,
} from "@/lib/price-intelligence/price-strategy-registry";
import {
  resolvePriceStrategy,
  type PriceStrategyContext,
} from "@/lib/price-intelligence/strategy-resolver";

import {
  requestedTargetBlocksVehicle,
  isRequestedItemNotModel,
} from "@/lib/request-understanding/requested-item-role";
import {
  canonicalParentProductSpan,
  findUnresolvedCompatibilityTarget,
  isConsumedAsParentProduct,
  isUsageContextOnlyDesignator,
  readUsageContextSplit,
  classifyRequestedRelationTarget,
  resolveRelationDomain,
  splitCompatibilityPhrase,
  readRequestedTarget,
} from "@/lib/request-understanding/part-relation";

import {
  APPLIANCE_BRANDS,
  AUTOMOTIVE_BRANDS,
  BABY_BRANDS,
  findAutomotiveModel,
  findBrand,
  findTechnologyProduct,
  FURNITURE_BRANDS,
  HOME_KITCHEN_BRANDS,
  MACHINERY_BRANDS,
  TECHNOLOGY_BRANDS,
} from "@/lib/ai/parser/brand-catalog";

import { applyCatalogEnrichment } from "@/lib/catalog/apply-enrichment";
import { ensureAutomotiveCatalogRegistered } from "@/lib/catalog/automotive/provider";

import {
  brandsOnlyInExclusion,
  extractConstraintSemantics,
  isConditionUsedNegated,
} from "./constraint-semantics";
import { reconcileUnderstanding } from "./reconcile-understanding";
import {
  reconcileParentIdentityTokens,
  resolveSemanticSubject,
  subjectKindFromSemantic,
} from "./semantic-subject";
import { inferConditionFromContext } from "./condition-inference";
import type {
  ResolvedDomainEntityFact,
  SemanticRequestSubject,
} from "./types";
import { isUnsupportedRequestScope } from "./types";

export type UnderstandRequestInput = {
  rawInput: string;
  /** Optional structured hints from form (not required) */
  structured?: {
    categoryId?: string | null;
    city?: string | null;
    district?: string | null;
    fieldValues?: Record<string, string | null | undefined>;
  };
  /**
   * İSTEK BAŞINA KARAR DEMETİ (2026-09-21) — additive ve OPSİYONEL.
   *
   * Karar sözleşmesi senkrondur; ağ üzerinden karar veren bir sağlayıcı bu
   * yüzden sonucunu ÖNCEDEN çekilmiş bir demet olarak alır (bkz.
   * `server/request-decisions/resolve-jev-bundle.ts`). Alan verilmezse
   * davranış birebir eskisidir: yerleşik motor karar verir. Demet verilse
   * bile sağlayıcı geçişi kapalıyken (`USE_JEV_IN_PRODUCTION`) yine yerleşik
   * motor kullanılır — bu alan yolu kurar, anahtarı çevirmez.
   */
  decisionBundle?: JevDecisionBundle | null;
  /**
   * SATICI GİBİ GÖRÜNEN CÜMLEDE KİŞİNİN KENDİ CEVABI (kurucu, 2026-12-02).
   *
   * "sahibinden kiralık ev" ya da "arabamı satıyorum" gibi cümlede sayfa
   * önce sorar: ilanın sahibi misiniz, yoksa sahibinden arıyor musunuz?
   * "Arıyorum" diyen kişinin cümlesi ekranda talep gibi okunur (kapsam
   * DEMAND, kanıtında `supply-buyer-claimed`). Yayın kapısı ise bu cevabı
   * almadan metinden yeniden okur; cevap talebi YAYINLATMAZ, yalnız
   * engellemek yerine incelemeye düşürür (`requestPublishDisposition`).
   */
  supplyRole?: "BUYER" | null;
};

/**
 * Diacritic-insensitive containment. Users routinely type without Turkish
 * characters ("arcelik 55 inc tv"); a canonical value they clearly wrote must
 * still count as EXPLICIT, not be downgraded to an inference.
 */
function textIncludes(haystack: string, needle: string): boolean {
  if (!needle.trim()) return false;
  return foldTr(haystack).includes(foldTr(needle));
}

/** The controlled Hizmetler catalogue. Order keeps narrow phrases ahead of
 * their broader cousins ("boş ev temizliği" before "ev temizliği"). */
function extractPopularServiceType(input: string): { value: string; evidence: string } | null {
  const normalized = foldTr(input);
  const candidates: Array<{ value: string; terms: string[] }> = [
    { value: "Boş ev temizliği", terms: ["bos ev temizligi"] },
    { value: "Grafik ve logo tasarımı", terms: ["logo tasarimi", "grafik tasarim"] },
    { value: "Evde bakım desteği", terms: ["evde bakim destegi", "evde bakim", "hasta refakati", "yasli bakim", "hasta bakim", "yasli bakici", "hasta bakici"] },
    { value: "Ev yardımcısı / ev hizmetlisi", terms: ["ev yardimcisi", "evde yardimci", "ev hizmetlisi", "evde hizmetli", "ev isleri yardimcisi"] },
    { value: "Koltuk yıkama / temizleme", terms: ["koltuk yikama"] },
    { value: "Kombi servisi", terms: ["kombi servisi", "demirdokum kombi", "eca kombi"] },
    { value: "Klima servisi", terms: ["klima servisi", "klima bakim"] },
    { value: "Parça eşya taşıma", terms: ["parca esya tasima"] },
    { value: "Evden eve nakliyat", terms: ["evden eve nakliyat", "evden eve nakliye", "evden eve tasima"] },
    { value: "Halı yıkama / temizleme", terms: ["hali yikama"] },
    { value: "Fayans döşeme", terms: ["fayans doseme"] },
    { value: "Direksiyon dersi", terms: ["direksiyon dersi"] },
    { value: "Duvar dekorasyon", terms: ["duvar dekorasyon"] },
    { value: "Ev dekorasyon", terms: ["ev dekorasyon"] },
    { value: "Cam balkon", terms: ["cam balkon"] },
    { value: "Elektrikçi", terms: ["elektrikci"] },
    { value: "İç mimar", terms: ["ic mimar"] },
    { value: "Boya badana", terms: ["boya badana", "boya", "badana", "boyat"] },
    { value: "Ev temizliği", terms: ["ev temizligi"] },
  ];
  const match = candidates.find((candidate) =>
    candidate.terms.some((term) => normalized.includes(term)),
  );
  return match ? { value: match.value, evidence: match.terms.find((term) => normalized.includes(term))! } : null;
}


function extractCondition(
  normalized: string,
): UnderstandingValue<"NEW" | "USED" | "REFURBISHED" | "UNKNOWN"> | undefined {
  if (
    /\b(sıfır|sifir|0\s*km|brand\s*new)\b/i.test(normalized)
  ) {
    return uv("NEW", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["condition:new"],
    });
  }
  if (
    /\b(ikinci\s*el|2\.?\s*el|used|refurbished|yenilenmiş|yenilenmis)\b/i.test(
      normalized,
    )
  ) {
    // "ikinci el olmasın" is exclusion, not positive USED
    if (isConditionUsedNegated(normalized)) return undefined;
    return uv("USED", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["condition:used"],
    });
  }
  // Salvage / used-part language ("çıkma motor") — part condition, not vehicle ask.
  // JS \\b is ASCII-only; use Unicode letter boundaries for Turkish ç/ı.
  if (
    /(?:^|[^\p{L}\p{N}])(?:çıkma|cikma)(?=[^\p{L}\p{N}]|$)/iu.test(normalized)
  ) {
    return uv("USED", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["condition:cikma-part"],
    });
  }
  return undefined;
}

function extractPreferences(
  normalized: string,
  original: string = normalized,
): Record<string, UnderstandingValue<unknown>> {
  const prefs: Record<string, UnderstandingValue<unknown>> = {};

  if (/\bdüşük\s*km\b|\bdusuk\s*km\b|\baz\s*km\b/i.test(normalized)) {
    prefs.mileagePreference = uv("LOW", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["düşük km"],
    });
  }
  if (/\baz\s*kullanılmış\b|\baz\s*kullanilmis\b/i.test(normalized)) {
    prefs.usagePreference = uv("LOW_USAGE", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["az kullanılmış"],
    });
  }
  if (/\btemiz\b/i.test(normalized)) {
    prefs.cleanlinessPreference = uv("CLEAN", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["temiz"],
    });
  }
  if (/\biyi\s*durumda\b|\bkaliteli\b/i.test(normalized)) {
    prefs.qualityPreference = uv("GOOD", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["quality fuzzy"],
    });
  }
  if (
    /\bfiyat\s*çok\s*uçmasın\b|\bfiyat\s*cok\s*ucmasin\b|\buygun\s*fiyat/i.test(
      normalized,
    )
  ) {
    prefs.budgetPreference = uv("MODERATE", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["fuzzy budget preference"],
    });
  }
  if (/\bacil\b/i.test(normalized)) {
    prefs.urgencyPreference = uv("URGENT", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: ["acil"],
    });
  }
  // Rejected feature clauses must retain their negative meaning, not disappear
  // with the affirmed-product text used by the category resolver.
  const tenantText = original.toLocaleLowerCase("tr-TR");
  // JS \b is ASCII-word only — Turkish ı breaks word boundaries
  if (
    tenantText.includes("kiracılı") ||
    tenantText.includes("kiracili") ||
    tenantText.includes("kiracı") ||
    tenantText.includes("kiraci")
  ) {
    const excluded = /kirac[ıi]l[ıi]\s+(?:olmas[ıi]n|istemiyorum|değil|degil)|kirac[ıi]s[ıi]z/iu.exec(tenantText);
    prefs.tenantOccupied = uv(!excluded, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: [excluded?.[0] ?? "kiracılı"],
    });
  }

  return prefs;
}

function extractRoomLayout(
  normalized: string,
  categoryId?: string | null,
): UnderstandingValue<string> | undefined {
  // Room layouts are real-estate only — never treat "2+1" as quantity elsewhere.
  if (categoryId && categoryId !== "real-estate") return undefined;
  const m = normalized.match(/\b([1-9]\s*\+\s*[0-9])\b/);
  if (!m) return undefined;
  // Avoid math-like noise without RE context when category still unknown:
  // require RE lexical cues in the same text when category not yet resolved.
  if (!categoryId || categoryId === "real-estate") {
    const reCue =
      /\b(ev|daire|konut|villa|müstakil|mustakil|ofis|işyeri|isyeri|satılık|satilik|kiralık|kiralik|oda)\b/i.test(
        normalized,
      );
    if (!categoryId && !reCue) return undefined;
  }
  return uv(m[1]!.replace(/\s+/g, ""), {
    provenance: "EXPLICIT",
    source: "USER_EXPLICIT",
    evidence: [m[0]],
  });
}

/**
 * İLAN TÜRÜ — KULLANICININ YAZDIĞI SÖZ İLE ÇIKARIM AYRI İŞARETLENİR (KB-16).
 *
 * Eski sürüm, niyet RENT/SELL olduğunda kullanıcı "kiralık"/"satılık"
 * yazmamış olsa bile alanı EXPLICIT / USER_EXPLICIT provenance ve
 * `evidence: ["kiralık"]` ile dolduruyordu. Bu iki ayrı kusurdu: kullanıcının
 * yazmadığı bir söz kanıt gibi kaydediliyor, ve üretilen bu "kanıt"
 * `semantic-subject` içindeki emlak dalını besleyerek "Araç kiralamak
 * istiyorum" talebini gayrimenkul yapıyordu.
 *
 * Alan korunur — yalnız hak ettiği statüyle: yazılmışsa EXPLICIT, işlemden
 * türetilmişse INFERRED.
 */
function extractListingType(
  normalized: string,
  intent: RequestIntent,
): UnderstandingValue<string> | undefined {
  /* 98+ Faz I: BÜYÜK HARF yazım için tek yerde tr-katla ("KİRALIK DAİRE"). */
  normalized = normalized.toLocaleLowerCase("tr-TR");
  const saleWord = normalized.match(/\bsatılık\b|\bsatilik\b/i);
  const rentWord = normalized.match(/\bkiralık\b|\bkiralik\b/i);
  // Yazılmış söz her hâlükârda çıkarımı yener; "satılık" ikisi birden
  // geçtiğinde önceliklidir (kiracılı satılık ilanları).
  if (saleWord) {
    return uv("Satılık", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: [saleWord[0]],
    });
  }
  if (rentWord) {
    return uv("Kiralık", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: [rentWord[0]],
    });
  }
  /**
   * FİİL DE AÇIK BEYANDIR (98+ Faz I, 2026-09-01). "Ofis kiralamak
   * istiyorum" yazan kullanıcı ilan türünü SÖYLEMİŞTİR; değer intent
   * çıkarımı değil, yazılı fiilin deterministik okumasıdır. INFERRED
   * bırakılınca soru motoru listingType'ı YENİDEN soruyordu (ölçüldü).
   * "kiraya ver..." arz dilidir ve bu kalıba girmez (SELL yolu ayrı).
   */
  const rentVerb = normalized.match(/\bkirala\w*/iu);
  if (rentVerb && intent === "RENT") {
    return uv("Kiralık", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: [rentVerb[0]],
    });
  }
  if (intent === "SELL") {
    return uv("Satılık", {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      evidence: [`intent=${intent}`],
    });
  }
  if (intent === "RENT") {
    return uv("Kiralık", {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      evidence: [`intent=${intent}`],
    });
  }
  return undefined;
}

function buildUnknownFields(input: {
  strategy: PriceStrategyKey;
  resolvedKeys: Set<string>;
}): string[] {
  const profile = getStrategyAttributeProfile(input.strategy);
  const candidates = [
    ...profile.required,
    ...profile.important,
    ...profile.optional,
    "budget",
    "location",
  ];

  const semanticToField: Record<string, string> = {
    "brand-like": "brand",
    "model-like": "model",
    "series-like": "series",
    "variant-like": "variant",
    "storage-like": "storage",
    "capacity-like": "capacity",
    "condition-like": "condition",
    "year-like": "modelYear",
    "size-like": "size",
    "product-type-like": "productType",
    "part-type-like": "part",
  };

  const unknowns: string[] = [];
  for (const key of candidates) {
    const field = semanticToField[key] ?? key;
    if (input.resolvedKeys.has(field) || input.resolvedKeys.has(key)) continue;
    if (!unknowns.includes(field)) unknowns.push(field);
  }
  return unknowns;
}

function computeUnderstandingConfidence(input: {
  intent: UnderstandingDecision<RequestIntent>;
  category: UnderstandingDecision<string>;
  strategy: UnderstandingDecision<PriceStrategyKey>;
  identityConfidence: number;
  attributeConfidence: number;
  ambiguityCount: number;
  contradictionCount: number;
}): number {
  const w = UNDERSTANDING_CONFIDENCE_WEIGHTS;
  let score =
    input.intent.confidence * w.intent +
    input.category.confidence * w.category +
    input.strategy.confidence * w.strategy +
    input.identityConfidence * w.identity +
    input.attributeConfidence * w.attributes;

  score -= input.ambiguityCount * UNDERSTANDING_PENALTIES.ambiguity;
  score -= input.contradictionCount * UNDERSTANDING_PENALTIES.contradiction;
  if (input.category.status === "TENTATIVE") {
    score -= UNDERSTANDING_PENALTIES.tentativeCategory;
  }
  if (input.intent.value === "UNKNOWN" || input.intent.status === "UNKNOWN") {
    score -= UNDERSTANDING_PENALTIES.unknownIntent;
  }
  return clamp01(score);
}

function yearAmbiguities(
  numbers: ClassifiedNumber[],
  normalized: string,
): UnderstandingAmbiguity[] {
  const years = numbers.filter((n) => n.role === "MODEL_YEAR");
  if (years.length >= 2) {
    return [
      {
        kind: "MODEL_YEAR_RANGE",
        message: "Multiple year references without a single resolved year",
        candidates: years.map((y) => String(y.value)),
      },
    ];
  }
  if (
    years.length === 1 &&
    /sonrası|sonrasi|üstü|ustu|öncesi|oncesi|ama/.test(normalized)
  ) {
    return [
      {
        kind: "MODEL_YEAR_FLEXIBLE",
        message: "Year stated with flexible/conflicting qualifier",
        candidates: [String(years[0]!.value)],
      },
    ];
  }
  return [];
}

/** Test/instrumentation — authoritative Single Brain call count. */
let understandCallCount = 0;

export function getUnderstandCallCount(): number {
  return understandCallCount;
}

export function resetUnderstandCallCount(): void {
  understandCallCount = 0;
}

/** Cached empty shell for consumers when hybrid state is not ready (not a second authority). */
let emptyUnderstandingCache: RequestUnderstandingResult | null = null;

export function emptyRequestUnderstanding(): RequestUnderstandingResult {
  if (!emptyUnderstandingCache) {
    emptyUnderstandingCache = understandRequest("");
  }
  return emptyUnderstandingCache;
}

/**
 * Canonical Request Understanding entry point.
 * Orchestrates existing engines — does not rewrite them.
 */
/**
 * Lastik mevsimi: sözcük sınırlı, ek toleranslı. "yaz" tek başına başka
 * sözcüklerin içinde geçebilir ("yazılım"); bu yüzden harf sınırı aranır ve
 * yalnız lastik bağlamında çağrılır.
 */
function readTireSeason(text: string): { value: string; evidence: string } | null {
  const winter = text.match(/(?<![\p{L}])(k[ıi][şs](?:l[ıi]k)?|winter)(?![\p{L}])/iu);
  if (winter) return { value: "Kış", evidence: winter[1] };
  const allSeason = text.match(/(?<![\p{L}])((?:d[öo]rt|4)\s*mevsim(?:lik)?|all\s*season)(?![\p{L}])/iu);
  if (allSeason) return { value: "Dört mevsim", evidence: allSeason[1] };
  const summer = text.match(/(?<![\p{L}])(yaz(?:l[ıi]k)?|summer)(?![\p{L}])/iu);
  if (summer) return { value: "Yaz", evidence: summer[1] };
  return null;
}

/**
 * Araç gövde adı — tek yetkili tanım. Daha önce hasVehicleRequestSignals
 * içinde satır-içiydi; γ dilimi (2026-09-20) aynı kanıtı özne indirgeme ve
 * marka alan-uyumu kapılarında da okuduğu için modül sabitine çıkarıldı.
 */
const VEHICLE_BODY_NOUN_RE =
  /\b(araba|otomobil|suv|sedan|hatchback|station\s+wagon|pickup|kamyonet|kamyon)\b/i;

/**
 * YALIN "N BİN" KARARI (kurucu, 2026-12-04; ölçüm `number-role` içinde).
 *
 * Karar kategoriye bağlıdır ve kategori ancak cümle okununca bilinir; sayı
 * rolü ise okumanın en başında verilir. Bu yüzden karar burada, okumanın
 * dışında verilir: cümle önce eskisi gibi okunur; yalın "N bin" adet
 * okunduysa cümlenin o sayı çıkarılmış hâlinin kategorisine bakılır (sayının
 * kendisi kategoriyi bozabiliyor: "ajanda" matbaadır, "3 bin ajanda" kategorisiz
 * kalıyordu) ve gerekiyorsa cümle sayı PARA rolüyle baştan okunur. Böylece
 * adet, niyet ve strateji hayalet bir adetle kurulmuş olmaz.
 *
 *   matbaa ya da üretim niyeti            adet   "5 bin broşür"
 *   kategorisi belli, matbaa dışı         bütçe  "telefon 20 bin", "araba 800 bin"
 *   kategori anlaşılmadı, sayı sonda      bütçe  "kamera 30 bin"
 *   kategori anlaşılmadı, sayı ürünün
 *   önünde                                adet   "10 bin maske" (eskisi gibi)
 *
 * Son satır kurucunun kararının dışındadır ve bilerek dokunulmadı: kategori
 * yokken Türkçe söz dizimi tek ipucudur (adet ürünün önünde, fiyat sonunda
 * söylenir). Yalın "N bin" taşımayan cümle bir kez okunur.
 */
const PRICE_TAIL_RE =
  /^\s*(?:$|[.,;!?]|(?:altı|alti|altında|altinda|civarı|civari|civarında|civarinda|arası|arasi|üstü|ustu|bütçe\p{L}*|butce\p{L}*|fiyat\p{L}*|olsun|olur|var|veririm|öderim|oderim)(?![\p{L}]))/iu;

export function understandRequest(
  input: UnderstandRequestInput | string,
): RequestUnderstandingResult {
  understandCallCount += 1;
  const first = understandRequestPass(input, "quantity");
  const bare = first.diagnostics?.numberRoles?.find((n) => n.role === "QUANTITY" && n.bareThousand);
  if (!bare || first.intent?.value === "MANUFACTURE") return first;
  const rawInput = typeof input === "string" ? input : input.rawInput;
  const at = rawInput.toLocaleLowerCase("tr-TR").indexOf(bare.raw.toLocaleLowerCase("tr-TR"));
  if (at < 0) return first;
  const without = `${rawInput.slice(0, at)} ${rawInput.slice(at + bare.raw.length)}`.replace(/\s+/gu, " ").trim();
  const subjectCategory = without
    ? understandRequestPass(typeof input === "string" ? without : { ...input, rawInput: without }, "quantity").category?.value ?? null
    : null;
  if (subjectCategory === "printing") return first;
  if (subjectCategory == null && !PRICE_TAIL_RE.test(rawInput.slice(at + bare.raw.length))) return first;
  return understandRequestPass(input, "money");
}

function understandRequestPass(
  input: UnderstandRequestInput | string,
  bareThousand: "quantity" | "money",
): RequestUnderstandingResult {
  /**
   * Karar sınırı (2026-09-20): kategori, kanonik varlık ve ürün kimliği
   * kararları sözleşme üzerinden alınır (request-decisions). Bugünkü tek
   * sağlayıcı mevcut motorların kendisidir; davranış değişmez, sınır değişir.
   */
  const rawInput = typeof input === "string" ? input : input.rawInput;
  /**
   * İstek başına sağlayıcı (2026-09-21): demet verilmemişse ve geçiş kapalıysa
   * dönen şey yerleşik motorun ta kendisidir, yani bu satır bugün davranışı
   * değiştirmez — yalnız yolu kurar.
   */
  const decisionBundle =
    typeof input === "string" ? null : (input.decisionBundle ?? null);
  const decisions = decisionBundle
    ? getRequestDecisionProviderForRequest(decisionBundle)
    : getRequestDecisionProvider();
  const structured = typeof input === "string" ? undefined : input.structured;
  const normalizedInput = normalizeUnderstandingInput(withoutRejectedTireMentions(withoutRejectedRequestClauses(rawInput)));
  const vehicleUpholstery =
    /(?<![\p{L}\p{N}])(?:oto|araç|arac|araba|otomobil)(?![\p{L}\p{N}])/iu.test(normalizedInput) &&
    /\b(?:koltuk|d[oö][sş]eme)/iu.test(normalizedInput) &&
    /\bkaplama/iu.test(normalizedInput) &&
    !/\b(?:ppf|koruma filmi|folyo|boya|kaporta)\b/iu.test(normalizedInput);

  const numbers = classifyNumbers(normalizedInput, { bareThousand });
  /**
   * İŞLEM KAPSAMI (KB-16): "Kiralık makine için bakım arıyorum" cümlesinde
   * işlem belirteci soldaki KULLANIM BAĞLAMINDADIR; istenen şey bakımdır.
   * İlişkinin iki yakası burada yeniden çözülmez — tek yetkili
   * `readUsageContextSplit` sonucu olduğu gibi işlem otoritesine geçirilir.
   */
  const intentUsageSplit = readUsageContextSplit(normalizedInput);
  const intentHits = collectIntentSignals(normalizedInput, {
    usageContext: intentUsageSplit?.context ?? null,
    requestedTarget: intentUsageSplit?.target ?? null,
  });
  let intentResolved = resolveIntentFromSignals(intentHits);

  const modelTokens = modelIdentifierTokens(numbers);
  const autoModel = findAutomotiveModel(normalizedInput);
  // Phone/tablet catalog must not invent models in television contexts (A55 ≠ Galaxy A55).
  const techProduct = looksLikeTelevisionScreenContext(normalizedInput)
    ? null
    : findTechnologyProduct(normalizedInput);
  /**
   * ÇIPLAK SAYI ARAÇ MODELİ DEĞİLDİR (γ, 2026-09-20 — H-kapısı ölçümü).
   *
   * Eski desen `[a-z]?\d{2,3}` harfi OPSİYONEL tutuyordu; "iPhone 17",
   * "iPad Pro 13", "Surface Pro 11" cümlelerindeki çıplak sayı tek başına
   * araç-modeli kanıtı sayılıp özneyi VEHICLE'a çeviriyordu (ölçüldü:
   * verify-brand-hallucination-shapes-v1 H2, 5 vaka). Harf artık zorunlu:
   * C200/A45/S25 biçimleri araç kanıtı olmayı sürdürür, çıplak sayı olmaz.
   * Gerçek araç talepleri zaten ya model adıyla (autoModel) ya araç
   * gövde adıyla gelir; H3 tuzak ekseni bunu ölçmeye devam eder.
   */
  const hasVehicleModel = Boolean(autoModel) || modelTokens.some((t) =>
    /^[a-z]\d{2,3}[a-z]?$/i.test(t.raw.replace(/\s/g, "")) ||
    /^[cesagl]\d{2,3}/i.test(t.raw),
  );
  /**
   * Araç satın alma talepleri model adı vermek zorunda değildir. "İkinci el
   * araba" ve "0 km SUV" gibi cümlelerde otomotiv kategorisi bulunurken konu
   * daha önce genel PRODUCT'a düşüyordu. Parça/hizmet yolları intent önceliği
   * ile zaten dışarıda kaldığından bu sinyaller yalnız araç talebi için
   * VEHICLE üretir.
   */
  const hasVehicleRequestSignals =
    !requestedTargetBlocksVehicle(normalizedInput) &&
    !requestedTargetBlocksVehicle(readRequestedTarget(splitCompatibilityPhrase(normalizedInput)?.requested ?? normalizedInput).value ?? "") && (hasVehicleModel ||
    VEHICLE_BODY_NOUN_RE.test(normalizedInput));

  const hasPropertySignals =
    (/\b(ev|daire|dükkan|dukkan|mağaza|magaza|villa|konut|arsa|tarla|imarli|imarlı|ofis|depo|antrepo|fabrika|imalathane|otel|devren|müştemilat|mustemilat|kooperatif|turistik|2\s*\+\s*1|3\s*\+\s*1)\b|\bdevre\s+(mülk|mulk)\b/i.test(
      normalizedInput,
    ) ||
      Boolean(extractRoomLayout(normalizedInput)) ||
      (/\bofis\b/i.test(normalizedInput) &&
        /kiralık|kiralik|satılık|satilik|kiralamak|metrekare|\bm2\b|m²/.test(
          normalizedInput,
        ))) &&
    !hasFurnitureObjectNoun(normalizedInput);

  const hasMachineSignals =
    /\b(makine|pres|cnc|heidelberg|kompresör|kompresor)\b/i.test(normalizedInput);

  const hasProductSignals =
    modelTokens.length > 0 ||
    /\b(makinesi|telefon|iphone|süpürge|supurge|araba|cihaz)\b/i.test(
      normalizedInput,
    );

  const subjectKind = subjectKindForIntent(intentResolved.intent, {
    hasVehicleModel:
      hasVehicleRequestSignals &&
      intentResolved.intent !== "PART" &&
      intentResolved.intent !== "SERVICE",
    hasPropertySignals,
    hasMachineSignals:
      hasMachineSignals && intentResolved.intent !== "SERVICE",
    hasProductSignals,
  });

  // Force PART/SERVICE subject from strong intent
  const subjectValue: SubjectKind =
    intentResolved.intent === "PART"
      ? "PART"
      : intentResolved.intent === "SERVICE"
        ? "SERVICE"
        : intentResolved.intent === "MANUFACTURE"
          ? "MANUFACTURED_GOOD"
          : subjectKind;

  const intentDecision: UnderstandingDecision<RequestIntent> = {
    value: intentResolved.intent,
    confidence: intentResolved.confidence,
    status: decisionStatus(intentResolved.confidence, {
      forceUnknown: intentResolved.intent === "UNKNOWN",
    }),
    evidence: intentResolved.evidence,
  };

  const subjectDecision: UnderstandingDecision<SubjectKind> = {
    value: subjectValue,
    confidence: intentResolved.confidence,
    status: decisionStatus(intentResolved.confidence, {
      forceUnknown: subjectValue === "UNKNOWN",
    }),
    evidence: [`subjectFromIntent=${intentResolved.intent}`],
  };

  let category = decisions.decideRequestCategory({
    text: normalizedInput,
    intent: intentResolved.intent,
  });

  /**
   * KANONİK İDDİA SONRAKİ TAHMİNLERLE EZİLMEZ (2026-08-30).
   *
   * Kategori kararı (category-gate) metindeki EN UZUN tam kanonik yaprak eşleşmesiyle kesin
   * karar verdiyse, daha KISA span'lı semantik tahminler (tek kelimelik
   * domain izi, hizmet sözcüğü) o kararı geri alamaz — öncelik sözleşmesi
   * tam bu sırayı kurar. Kullanıcının kendi seçimi (STRUCTURED_FIELD) bu
   * kuralın ÜSTÜNDEDİR ve kendi dalında zaten kazanır.
   */
  const categoryFromCanonicalClaim = () =>
    category.evidence?.[0] === "canonical-claim" &&
    category.status === "CONFIDENT";

  // STRUCTURED OVERRIDE wins over inference (user locked category / form pick)
  const structuredCategoryId = structured?.categoryId?.trim() || null;
  if (structuredCategoryId) {
    category = {
      value: structuredCategoryId,
      confidence: 0.98,
      status: "CONFIDENT",
      evidence: [
        "STRUCTURED_FIELD",
        `categoryOverride=${structuredCategoryId}`,
      ],
      alternatives: category.value
        ? [
            {
              value: category.value,
              confidence: category.confidence,
              evidence: category.evidence,
            },
          ]
        : category.alternatives,
    };
  }

  /**
   * KULLANIM BAĞLAMI KATEGORİYİ BELİRLEYEMEZ (1H).
   *
   * "X için Y" yapısında sağ taraf bütün bir ÜRÜN ya da HİZMET ise asıl talep
   * konusu Y'dir; X yalnız kullanım amacı, hedef kitle, yer ya da kurum
   * bağlamıdır. Kategori dedektörü ham cümlenin TAMAMINI tarıyor ve soldaki
   * bağlamı asıl ürün sanıyordu:
   *   "Ev için klima arıyorum"           → real-estate (oysa klima talebi)
   *   "WordPress için teknik destek"     → machinery   (oysa hizmet talebi)
   *
   * Kategori bu durumda SAĞ hedeften yeniden türetilir. Kural yetki sırasını
   * bozmaz: kullanıcının kilitlediği / formdan seçtiği kategori (structured
   * override) yukarıda belirlenmiştir ve burada ezilmez. Sağ hedef kategori
   * üretemiyorsa mevcut karar olduğu gibi kalır — rastgele kategori seçilmez.
   */
  const usageContext = structuredCategoryId
    ? null
    : readUsageContextSplit(normalizedInput);
  /**
   * UZMANLIK ALANI, İHTİYAÇ TÜRÜNDEN AYRI BİR EKSENDİR (1I).
   *
   * Doğrulanmış ürün/platform kanıtı (kanonik parça taşıyan düğüm ya da
   * katalog markası) alanı belirler; hizmet olmak bu alanı silmez.
   * Kullanıcının kilitlediği kategori burada da dokunulmaz kalır.
   */
  const relationDomain = structuredCategoryId
    ? null
    : /bulaşık\s+deterjanı|bulasik\s+deterjani/iu.test(normalizedInput)
      ? null
      : resolveRelationDomain(normalizedInput);
  /**
   * Talepte geçen tipli alan varlıkları — kategori kararından BAĞIMSIZ
   * olarak kaydedilir. Kullanıcı kategoriyi kilitlemiş olsa bile talebin
   * hangi platform/makine hakkında olduğu bilgisi kaybolmamalıdır (1K).
   */
  const domainEntityHit = decisions.resolveCanonicalEntity({
    text: normalizedInput,
  });
  const resolvedDomainEntities: ResolvedDomainEntityFact[] =
    domainEntityHit.status !== "NONE" && domainEntityHit.entity
      ? [
          {
            canonicalId: domainEntityHit.entity.canonicalId,
            entityType: domainEntityHit.entity.entityType,
            canonicalLabel: domainEntityHit.entity.label,
            domainId: domainEntityHit.entity.domainCategoryId,
            ...(domainEntityHit.matchedAlias
              ? { matchedAlias: domainEntityHit.matchedAlias }
              : {}),
            confidence:
              domainEntityHit.evidenceStrength === "VERIFIED" ? 0.8 : 0.5,
            source: `${domainEntityHit.entity.provenance.sourceType}:${domainEntityHit.entity.provenance.sourceName}`,
            verificationStatus:
              domainEntityHit.entity.provenance.verificationStatus,
          },
        ]
      : [];
  /*
   * Parça uyumluluk alanı `X için Y` kullanım bölmesinden daha güçlüdür.
   * `Torna tezgahı için yedek parça` cümlesinde sağ tarafın genel alias'ı
   * (`yedek parça`) Beyaz Eşya'ya düşebilir; relationDomain zaten sol ürünün
   * Makine alanını doğrulamışsa usage-context-split bunu geri alamaz.
   */
  /* Araç için hoparlör araç parçasıdır (kurucu, 2026-12-04): sağ hedef "hoparlör" tek başına
     teknolojiye gider ve kullanım bölmesi otomotiv kararını geri almamalıdır. */
  if (usageContext && !categoryFromCanonicalClaim() && !relationDomain?.categoryId && !namesVehicleSpeaker(normalizedInput)) {
    /* Bağlacın kendisi kanonik yaprak ADININ içindeyse ("Mobilyalar için
       Zemin Koruyucular") bu bir kullanım bağlamı cümlesi değil, ürünün
       adıdır; bölme mantığı iddiayı ezemez (ölçüldü). */
    const fromTarget = decisions.decideRequestCategory({
      text: usageContext.target,
      intent: intentResolved.intent,
    });
    if (
      fromTarget.value &&
      fromTarget.status !== "UNKNOWN" &&
      fromTarget.value !== category.value
    ) {
      category = {
        ...fromTarget,
        evidence: [
          "usage-context-split",
          `target=${usageContext.target}`,
          ...(fromTarget.evidence ?? []),
        ],
        alternatives: category.value
          ? [
              {
                value: category.value,
                confidence: category.confidence,
                evidence: category.evidence,
              },
            ]
          : fromTarget.alternatives,
      };
    } else if (
      !fromTarget.value &&
      !relationDomain &&
      category.value &&
      /**
       * BU RET YALNIZ ROLÜ ÇÖZÜLMÜŞ HEDEFLER İÇİNDİR (S2A kapsam koruması).
       *
       * Kural, sağdaki hedefin bütün ürün ya da hizmet olduğu — yani kendi
       * kategorisini taşıyabildiği — cümleler için yazıldı. S2A ile bölme
       * rolü BİLİNMEYEN hedefleri de kapsıyor; orada hedefin kategori
       * üretmemesi olağandır ve elde kalan tek kanıtı da atmak talebi
       * yönlendirilemez hâle getirir (ölçüldü: "Matbaa için mürekkep"
       * printing → null). Zayıf bağlam kanıtı, hiç kategori olmamasından
       * iyidir; kesinlik iddiası zaten `status` ile taşınır.
       */
      usageContext.role !== "UNKNOWN" &&
      classifyRequestedRelationTarget(usageContext.context, usageContext.target).domain !== category.value
    ) {
      /**
       * Sağ hedef kategori üretemedi ve solda DOĞRULANMIŞ bir ürün/platform
       * yok: geriye yalnız ham cümlenin bağlam yakasından gelen zayıf
       * anahtar kelime kalıyor. Ölçülen gürültü: "WordPress için teknik
       * destek" → machinery (WordPress'in içindeki "press"), "CNC tezgahı
       * için teknik servis" → furniture ("tezgah"). Böyle bir kanıt alan
       * kararı taşıyamaz; karar çözülmemiş bırakılır ve aşağıdaki genel
       * hizmet yedeği devreye girer.
       */
      category = {
        value: null,
        confidence: 0,
        status: "UNKNOWN",
        evidence: [
          "usage-context-split",
          `target=${usageContext.target}`,
          "context-only-category-evidence-rejected",
        ],
        alternatives: [
          {
            value: category.value,
            confidence: category.confidence,
            evidence: category.evidence,
          },
        ],
      };
    }
  }
  if (
    relationDomain &&
    relationDomain.categoryId !== category.value &&
    /* Ölçüldü: "Klima gaz dolumu" (3 sözcüklü kanonik hizmet yaprağı) tek
       sözcüklük "Klima" domain izine yenilip appliances'a taşınıyordu. */
    !categoryFromCanonicalClaim() &&
    /**
     * DOĞRULANMAMIŞ ALAN İZİ, EMİN BİR KARARI GERİ ALAMAZ (2026-11-27).
     *
     * Ölçüldü (taze cümle seti, `verify-fresh-holdout-routing-v1`): "bebek
     * arabası travel sistem" — kategori kapısı `baby` için 6 puanla EMİN
     * karar vermişti; "sistem" sözcüğünün rol dağarcığı izi
     * (`verified: false`) kararı `technology` TENTATIVE'e çevirdi. Yani EMİN
     * ve doğru bir karar, kendisinin "kesinlik iddia etmiyorum" dediği bir
     * kanıtla hem yanlış köke taşındı hem de belirsizleşti; onaysız yayında
     * talep bebek ürünleri tedarikçisi yerine teknoloji tedarikçisine düşer.
     * DOĞRULANMIŞ iz (kanonik parça taşıyan düğüm, katalog markası) eskisi
     * gibi kazanır; yalnız doğrulanmamış iz emin bir ÜRÜN KÖKÜ kararının
     * önüne geçemez.
     *
     * `services` BİLEREK DIŞARIDA. İlk yazımda koruma bütün emin kararları
     * kapsıyordu ve batarya bunu yakaladı: "Sunucu bakım hizmeti arıyorum"
     * (kapsam senaryosu tech-11) `technology` yerine `services`te kaldı,
     * kapsam 7 → 8 düşüşe çıktı. Orada emin olan karar genel hizmet köküdür
     * ve doğrulanmamış iz UZMANLIK ALANINI adlandırır (1I: uzmanlık alanı,
     * ihtiyaç türünden ayrı bir eksendir); iz o kararı düzeltmek için vardır.
     * Ürün kökünde ise iz, cümledeki tek bir genel sözcükten ("sistem")
     * gelir ve ürünün kendi adının verdiği kararı geri alamaz.
     */
    !(
      category.status === "CONFIDENT" &&
      !relationDomain.verified &&
      category.value !== "services"
    ) &&
    /**
     * MARKANIN KATALOĞU, ADI YAZILMIŞ ÜRÜNÜN KARARINI GERİ ALAMAZ
     * (2026-12-04, ölçüldü). Tek katalogda duran marka alan izi sayılır ve
     * doğrulanmış olduğu için kazanıyordu: "arçelik yemek takımı" ev ve
     * mutfak için EMİN karar almışken beyaz eşyaya, "arçelik laptop"
     * teknolojiden beyaz eşyaya taşınıyordu. Markanın alanı parça ve hizmet
     * taleplerinde uzmanlığı adlandırmak için vardır ("arçelik servisi");
     * ürünün kendi adının verdiği kararın önüne geçmez. Kural perakende markasının
     * alanı için geçerlidir; araç markası aracın kendisini adlandırır. Karar emin
     * olmasa da geçmez: "bosch ssd" teknolojiye onay isteyerek gider, markanın
     * kataloğu onu emin biçimde beyaz eşyaya taşıyamaz.
     */
    !(
      relationDomain.code === "domain:catalog-brand" &&
      category.status !== "UNKNOWN" &&
      category.value != null &&
      /* İhtiyat: kapı hizmet kararına iz koymaz, ama karar bu noktaya gelene kadar hizmete çevrilmiş olabilir. */
      category.value !== "services" &&
      RETAIL_ROOTS.has(relationDomain.categoryId) &&
      /* Kapı, kararın ürünün adından geldiğini kendisi işaretler; ürün adı kök göstermiyorsa
         ("corsair kamera") iz yoktur ve markanın alanı eskisi gibi düzeltir. */
      (category.evidence ?? []).includes(NAMED_PRODUCT_EVIDENCE)
    ) &&
    /* Kapı ürünün kapsam dışı olduğunu ölçtüyse markanın kataloğu ona kök veremez ("osram ampul", "karaca havlu"). */
    !(
      relationDomain.code === "domain:catalog-brand" &&
      (category.evidence ?? []).some(tag =>
        tag === OUT_OF_SCOPE_PRODUCT_EVIDENCE || tag === MISSING_PRODUCT_CONTEXT
      )
    )
  ) {
    category = {
      value: relationDomain.categoryId,
      confidence: relationDomain.verified
        ? Math.max(category.confidence, 0.8)
        : Math.max(category.confidence, 0.5),
      status: relationDomain.verified ? "CONFIDENT" : "TENTATIVE",
      evidence: [relationDomain.code, `domainSpan=${relationDomain.span}`],
      alternatives: category.value
        ? [
            {
              value: category.value,
              confidence: category.confidence,
              evidence: category.evidence,
            },
          ]
        : category.alternatives,
    };
  }

  // Automotive accessories are explicit product signals. They must not be
  // pulled into Technology merely because "tavan" is also a role-vocabulary
  // token; the accessory phrase itself is the stronger domain evidence.
  if (
    !structuredCategoryId &&
    /çeki\s+demiri|ceki\s+demiri|tavan\s+bagaj|bagaj\s+sistemi/iu.test(
      normalizedInput,
    ) &&
    category.value !== "automotive"
  ) {
    category = {
      value: "automotive",
      confidence: Math.max(category.confidence, 0.9),
      status: "CONFIDENT",
      evidence: ["automotive-accessory-signal"],
      alternatives: category.value
        ? [
            {
              value: category.value,
              confidence: category.confidence,
              evidence: category.evidence,
            },
          ]
        : category.alternatives,
    };
  }

  /* Araç için yazılan ve otomotivde de adı olan şey araç parçasıdır (bkz. vehicle-context.ts). */
  const vehicleSplit = structuredCategoryId || category.value === "automotive" ? null : splitCompatibilityPhrase(normalizedInput);
  const vehicleTarget = vehicleSplit && namesVehicleContext(vehicleSplit.parent)
    ? readRequestedTarget(vehicleSplit.requested).value ?? vehicleSplit.requested
    : null;
  const vehicleService = structuredCategoryId || category.value === "automotive" ? null : vehicleServiceCompound(normalizedInput);
  const vehicleObject = vehicleTarget && (targetHasAutomotiveSense(vehicleTarget) || targetIsVehicleService(vehicleTarget))
    ? vehicleTarget
    : vehicleService;
  if (vehicleObject) {
    category = {
      value: "automotive",
      confidence: Math.max(category.confidence, 0.85),
      status: "CONFIDENT",
      evidence: ["vehicle-usage-context", `target=${vehicleObject}`],
      alternatives: category.value
        ? [{ value: category.value, confidence: category.confidence, evidence: category.evidence }]
        : category.alternatives,
    };
  }

  /**
   * KANONİK ÜST ÜRÜN KATEGORİNİN DE KAYNAĞIDIR (1D).
   *
   * "X için Y" yapısında X kanonik olarak parça taşıyan bir ürün ise
   * kategorinin o ürünün ALANI olması gerekir. Ölçülen hata: "Klima için dış
   * ünite fan motoru arıyorum" → `automotive` (çünkü "klima" aynı zamanda
   * otomotiv yedek parça grubunun adı) — oysa solda beyaz eşya "Klima"
   * düğümü kanonik olarak tüketilmişti.
   *
   * Yalnız kategori KESİN DEĞİLKEN devreye girer: kullanıcının kilitlediği
   * ya da yüksek güvenli bir kategori kararı ezilmez.
   */
  const canonicalParent = canonicalParentProductSpan(normalizedInput);
  if (
    canonicalParent &&
    category.status !== "CONFIDENT" &&
    canonicalParent.node.categoryId !== category.value
  ) {
    category = {
      value: canonicalParent.node.categoryId,
      confidence: 0.8,
      status: "CONFIDENT",
      evidence: [
        "canonical-parent-product",
        `parentNode=${canonicalParent.node.id}`,
      ],
      alternatives: category.value
        ? [
            {
              value: category.value,
              confidence: category.confidence,
              evidence: category.evidence,
            },
          ]
        : category.alternatives,
    };
  }

  /**
   * ARAÇ ÖZNESİ ALAN KANITI İSTER (γ, 2026-09-20 — H-kapısı ölçümü).
   *
   * Ölçülen kusur: "Galaxy S25 arıyorum" — otomotiv model kataloğundaki
   * Ford Galaxy çarpışması özneyi VEHICLE'a çeviriyordu; kategori kararı
   * ise CONFIDENT technology idi. Sözlük çarpışması alan kanıtını yenemez:
   * kategori kararı KESİN ve otomotiv-dışıysa, cümlede araç gövde adı ve
   * lastik bağlamı da yoksa, yalnız ad/sayı çarpışmasından gelen VEHICLE
   * öznesi PRODUCT'a indirilir. Gerçek araç talepleri (gövde adı, otomotiv
   * kategorisi, lastik bağlamı) bu kuralın dışında kalır ve H3 tuzak
   * ekseni bunu her koşuda ölçer.
   */
  if (
    subjectDecision.value === "VEHICLE" &&
    category.value != null &&
    category.value !== "automotive" &&
    category.status === "CONFIDENT" &&
    !VEHICLE_BODY_NOUN_RE.test(normalizedInput) &&
    !lastikWheelOrServiceSignal(normalizedInput)
  ) {
    subjectDecision.value = "PRODUCT";
    subjectDecision.evidence = [
      ...(subjectDecision.evidence ?? []),
      `vehicle-downgrade:non-automotive-category=${category.value}`,
    ];
  }

  // Product identity (reuse V1.1) — use gated category or empty slug
  const categorySlugForIdentity =
    category.status === "CONFIDENT" && category.value
      ? category.value
      : category.status === "TENTATIVE" && category.value
        ? category.value
        : "unknown";

  const identity = decisions.buildProductIdentity({
    categoryId: categorySlugForIdentity,
    categorySlug: categorySlugForIdentity,
    title: normalizedInput,
    fieldValues: structured?.fieldValues
      ? Object.entries(structured.fieldValues)
          .filter(([, v]) => v != null && String(v).trim())
          .map(([key, value]) => ({ key, value: String(value) }))
      : undefined,
    city: structured?.city,
    district: structured?.district,
  });

  const attributes: Record<string, UnderstandingValue<unknown>> = {};
  const preferences = extractPreferences(normalizedInput, rawInput);

  // Metin de verilir: çok ürünlü cümlede "10 adet lazım" gibi bir İHTİYAÇ
  // BEYANI, ortadaki ikinci ürüne bağlanmış sayıyı geçer (P1-5).
  const qty = primaryQuantity(numbers, normalizedInput);
  const quantity = qty
    ? uv(
        { value: qty.value, unit: qty.unit },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: qty.evidence,
        },
      )
    : undefined;

  const year = primaryYear(numbers);
  const years = numbers.filter((n) => n.role === "MODEL_YEAR");
  const yearRelation = /sonrası|sonrasi|üstü|ustu/.test(normalizedInput)
    ? "min"
    : /öncesi|oncesi|altı|alti/.test(normalizedInput)
      ? "max"
      : "exact";
  if (year && years.length === 1) {
    if (yearRelation === "exact" && !/ama/.test(normalizedInput)) {
      attributes.modelYear = uv(year.value!, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: year.evidence,
      });
    } else if (yearRelation === "min") {
      attributes.yearMin = uv(year.value!, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [...year.evidence, "year-relation:min"],
      });
    } else if (yearRelation === "max") {
      attributes.yearMax = uv(year.value!, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [...year.evidence, "year-relation:max"],
      });
    }
  }

  if (category.value === "automotive") {
    const fuel = /\b(dizel|benzin|hibrit|elektrikli?|lpg)\b/i.exec(normalizedInput);
    if (fuel?.[1]) {
      const folded = fuel[1].toLocaleLowerCase("tr-TR");
      const value = folded.startsWith("elektrik")
        ? "Elektrik"
        : folded === "lpg"
          ? "LPG"
          : folded[0]!.toLocaleUpperCase("tr-TR") + folded.slice(1);
      attributes.fuel = uv(value, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [fuel[0]],
      });
    }

    const transmission = /\b(yarı\s+otomatik|yari\s+otomatik|otomatik|manuel|düz\s+vites|duz\s+vites)\b/i.exec(
      normalizedInput,
    );
    if (transmission?.[1]) {
      const folded = transmission[1].toLocaleLowerCase("tr-TR");
      const value = /yarı|yari/.test(folded)
        ? "Yarı otomatik"
        : /manuel|düz|duz/.test(folded)
          ? "Manuel"
          : "Otomatik";
      attributes.transmission = uv(value, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [transmission[0]],
      });
    }
  }

  for (const n of numbers) {
    if (n.role === "PIECE_COUNT" && n.value != null) {
      attributes.pieceCount = uv(n.value, { provenance: "EXPLICIT", source: "USER_EXPLICIT", evidence: n.evidence });
    }
    if (n.role === "WEIGHT" && n.value != null) {
      attributes.weight = uv(
        { value: n.value, unit: n.unit },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: n.evidence,
        },
      );
      if (n.unit === "gr" || n.unit === "gram") {
        attributes.paperWeight = uv(n.value, {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: n.evidence,
        });
      }
    }
    if (n.role === "AREA" && n.value != null) {
      attributes.area = uv(
        { value: n.value, unit: "m2" },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: n.evidence,
        },
      );
    }
    if (n.role === "TIRE_SIZE") {
      // Kanonik yazım: "205/55 R16" — schema anahtarı automotive/lastik-ve-jant.tireSize
      const canonical = n.raw
        .toLocaleUpperCase("tr-TR")
        .replace(/\s*\/\s*/, "/")
        .replace(/(\d)\s*Z?R\s*(\d)/, "$1 R$2");
      attributes.tireSize = uv(canonical, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: n.evidence,
      });
    }
    if (n.role === "CAPACITY" && n.unit === "btu" && n.value != null) {
      // Schema anahtarı: appliances.capacityBtu (birim BTU)
      attributes.capacityBtu = uv(n.value, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: n.evidence,
      });
    }
    if (n.role === "SEATING" && n.value != null) {
      // Additive tipli attribute: kişi/oturma kapasitesi ("6 kişilik").
      attributes.seatingCapacity = uv(
        { value: n.value, unit: "kişilik" },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: n.evidence,
        },
      );
    }
    if (n.role === "STORAGE" && n.value != null) {
      // Yalnız RAM olarak nitelenen kapasiteyi ayır. Aynı cümlede SSD de olabilir.
      const before = normalizedInput.slice(0, n.index);
      const after = normalizedInput.slice(n.index + n.raw.length);
      if (/^\s*(?:ram|bellek)\b/iu.test(after) ||
          (/(?:^|\s)(?:ram|bellek)\s*:?\s*$/iu.test(before) &&
           !/^\s*(?:ssd|hdd|depolama)\b/iu.test(after))) continue;
      attributes.storage = uv(
        { value: n.value, unit: n.unit },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: n.evidence,
        },
      );
    }
    if (n.role === "SCREEN_SIZE" && n.value != null) {
      attributes.screenSize = uv(String(n.value), {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: n.evidence,
      });
    }
    /**
     * ÖLÇÜ SPAN'İ ALANA BAĞLANIR (KB-15).
     *
     * Sayı otoritesi "20x15x10" span'ini ZATEN `DIMENSION` diye işaretliyordu;
     * eksik olan çıkarım değil, BAĞLAMAYDI. Buradaki her dal `n.value != null`
     * istiyor, ölçü ise skaler değil bileşik bir span olduğu için `value`
     * taşımıyor ve hiçbir dala giremiyordu. Sonuç: kullanıcı ölçüyü yazıyor,
     * `dimensions` alanı boş kalıyor ve soru tekrar soruluyordu.
     *
     * Kanıt yetmiyorsa bağlanmaz: iki bileşenli "20x15" tek başına ölçü
     * sayılmaz (logo, fotoğraf, etiket boyu da olabilir); üç bileşen ya da
     * açık bir ölçü işareti ("ölçü", "ebat", "boyut", "cm", "mm") gerekir.
     * Kural kelimeye değil, span'in yapısına bakar.
     */
    if (n.role === "DIMENSION" && n.raw) {
      const span = String(n.raw);
      const threePart = /\d+\s*[x×]\s*\d+\s*[x×]\s*\d+/i.test(span);
      const dimensionCue =
        /(?:^|[^\p{L}])(?:ölçü|olcu|ebat|boyut|en\s*x|cm|mm|santim)/iu.test(
          normalizedInput,
        );
      if (threePart || dimensionCue) {
        /**
         * YAZILMIŞ BİRİM KORUNUR, YAZILMAYAN UYDURULMAZ.
         *
         * Span'in hemen ardından bir birim geliyorsa ("20x15x10 cm") o birim
         * kullanıcının ifadesinin parçasıdır ve saklanır. Birim yazılmamışsa
         * varsayılan bir birim EKLENMEZ — "20x15x10" olduğu gibi kalır.
         */
        const compact = span.replace(/\s+/g, "");
        const trailingUnit = normalizedInput
          .slice(normalizedInput.indexOf(span) + span.length)
          .match(/^\s*(cm|mm|m|inç|inc)\b/i);
        attributes.dimensions = uv(
          trailingUnit ? `${compact} ${trailingUnit[1].toLowerCase()}` : compact,
          {
            provenance: "EXPLICIT",
            source: "USER_EXPLICIT",
            evidence: n.evidence,
          },
        );
      }
    }
    if (n.role === "MILEAGE" && n.value != null) {
      attributes.mileage = uv(
        { value: n.value, unit: "km" },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: n.evidence,
        },
      );
    }
  }

  const room = extractRoomLayout(normalizedInput, null);
  if (room) attributes.roomCount = room;

  const listing = extractListingType(normalizedInput, intentResolved.intent);
  if (listing) attributes.listingType = listing;

  if (intentResolved.intent === "PART") {
    attributes.needType = uv("part", {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      evidence: intentResolved.evidence,
    });
    attributes.part = uv("parça", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      evidence: intentResolved.evidence,
    });
  }
  // A component-looking noun can still be the object of an automotive
  // service ("motor yağı değişimi", "fren tamiri"). Resolve that concrete
  // service phrase before the generic PART attribute becomes authoritative.
  if (category.value === "automotive") {
    const specificService = normalizedInput.match(
      /(?:^|[^\p{L}\p{N}])((?:[\p{L}][\p{L}ığüşöçİĞÜŞÖÇ]*\s+){1,3})(tamiri|tamir|bakımı|bakimi|onarımı|onarimi|değişimi|degisimi|dolumu)(?=[^\p{L}\p{N}]|$)/iu,
    );
    if (specificService?.[1] && specificService[2]) {
      attributes.needType = uv("service", {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: ["automotive-specific-service-target"],
      });
      attributes.serviceType = uv(automotiveServiceName(specificService[1], specificService[2]), {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: ["automotive-specific-service-target"],
      });
    }
  }
  // Controlled service leaves may be written as a noun phrase ("cam balkon
  // istiyorum") without an explicit service verb. Category evidence is enough
  // to enter the same service path; otherwise the exact leaf would be lost to
  // the broad requested-item extractor later in the pipeline.
  if (intentResolved.intent === "SERVICE" || category.value === "services") {
    attributes.needType = uv("service", {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      evidence: intentResolved.evidence,
    });
    const isAutomotivePpf =
      category.value === "automotive" &&
      !vehicleUpholstery && /\b(ppf|koruma filmi|kaplama)\b/iu.test(normalizedInput);
    const popularService = extractPopularServiceType(normalizedInput);
    if (isAutomotivePpf) {
      attributes.serviceType = uv("Koruma filmi / kaplama", {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: ["automotive-ppf"],
      });
    } else if (popularService) {
      attributes.serviceType = uv(popularService.value, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [popularService.evidence],
      });
    }
    // Preserve the concrete automotive service target in phrases such as
    // "motor yağı değişimi" and "fren tamiri".  The generic semantic head
    // ("motor" / "tamir") otherwise routes the request through the spare-part
    // lane or produces the target-less summary "tamir arıyorum".
    if (category.value === "automotive") {
      const specificService = normalizedInput.match(
        /(?:^|[^\p{L}\p{N}])((?:[\p{L}][\p{L}ığüşöçİĞÜŞÖÇ]*\s+){1,3})(tamiri|tamir|bakımı|bakimi|onarımı|onarimi|değişimi|degisimi|dolumu)(?=[^\p{L}\p{N}]|$)/iu,
      );
      if (specificService?.[1] && specificService[2]) {
        attributes.serviceType = uv(automotiveServiceName(specificService[1], specificService[2]), {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: ["automotive-specific-service-target"],
        });
      }
    }
  }
  // Automotive lastik/jant is a product purchase, not a generic PART or
  // whole-vehicle request. Keep the wheel/tire family as a first-class
  // product context so the jant contract can replace the tire contract.
  if (
    category.value === "automotive" &&
    // A tire-domain browse pin does not pin the Lastik/Jant family.
    // Read a new explicit family even while preserving that domain.
    (!structured?.fieldValues?.needType || structured.fieldValues.needType === "tire") &&
    (lastikWheelOrServiceSignal(normalizedInput))
  ) {
    attributes.needType = uv("tire", {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: 0.95,
      evidence: ["automotive-tire-or-wheel"],
    });
    const tireContext = readTireRequestContext(normalizedInput);
    const tireFamily = tireContext?.family;
    if (tireContext?.serviceType) {
      attributes.serviceType = uv(tireContext.serviceType, { provenance: "EXPLICIT", source: "USER_EXPLICIT", evidence: [tireContext.serviceType] });
      // Service leaves share the tire domain but have a distinct question
      // contract. Keep the product context aligned with that leaf so profile
      // resolution cannot fall back to tire-purchase questions.
      attributes.productType = uv(tireContext.serviceType, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: ["automotive-tire-service"],
      });
    }
    if (qty?.value != null) attributes.tireQuantity = uv(qty.value, { provenance: "EXPLICIT", source: "USER_EXPLICIT", evidence: qty.evidence });
    const season = normalizedInput.match(/(?<![\p{L}])(?:dört\s+mevsim|dort\s+mevsim|4\s+mevsim|yazlık|yazlik|kışlık|kislik)(?![\p{L}])/iu);
    if (season) {
      const value = /^yaz/iu.test(season[0]) ? "Yaz" : /^k/iu.test(season[0]) ? "Kış" : "Dört mevsim";
      attributes.tireSeason = uv(value, { provenance: "EXPLICIT", source: "USER_EXPLICIT", evidence: [season[0]] });
    }
    if (tireFamily) {
      attributes.tireItemType = uv(
        tireFamily,
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: ["automotive-tire-or-wheel"],
        },
      );
    }
    /**
     * MEVSİM METİNDEN OKUNUR (kurucu, 2026-09-12): "kışlık lastik" yazan
     * kullanıcıya "Mevsim tercihiniz nedir?" yeniden sorulmaz. Kanonik
     * seçenek kaydı (Yaz / Kış / Dört mevsim) yalnız tam sözcüğü bağlar;
     * Türkçe sıfat eki ("kışlık", "yazlık") ve yaygın yazımlar burada aynı
     * kanonik değere indirgenir. Yeni bir seçenek üretilmez.
     */
    const tireSeason = readTireSeason(normalizedInput);
    if (tireSeason) {
      attributes.tireSeason = uv(tireSeason.value, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [tireSeason.evidence],
      });
    }
  }
  // Accessory leaves already identify the commercial need. Use the existing
  // part lane internally so the user is not asked to choose a need again.
  // Their taxonomy leaf keeps the short accessory question contract.
  if (category.value === "automotive" && !structured?.fieldValues?.needType) {
    const targetText = splitCompatibilityPhrase(normalizedInput)?.requested ?? normalizedInput;
    const accessoryClaim = findCanonicalCategoryClaim(readRequestedTarget(targetText).value ?? targetText);
    if (accessoryClaim?.kind === "unique" &&
      accessoryClaim.node.id.startsWith("tax:automotive:diger:diger-otomotiv:aksesuar:")) {
      attributes.needType = uv("part", {
        provenance: "EXPLICIT",
        source: "NORMALIZED_EXPLICIT",
        evidence: [`accessory-leaf=${accessoryClaim.node.id}`],
      });
      if (!attributes.part) attributes.part = uv(accessoryClaim.phrase, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [accessoryClaim.phrase],
      });
    }
  }
  // Wheel purchases use tireSize for diameter. Read the explicit unit so
  // quantities and vehicle years cannot become wheel sizes on text sync.
  // This also runs with a structured needType pin from a previous browse.
  if (category.value === "automotive" && /\bjant\b/iu.test(normalizedInput)) {
    const diameter = normalizedInput.match(
      /\b(\d{1,2}(?:[.,]\d+)?)\s*(?:inç|inc|inch|["″])(?=\s|[,.;]|$)/iu,
    );
    if (diameter) {
      attributes.tireSize = uv(diameter[1], {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [diameter[0]],
      });
    }
  }
  if (intentResolved.intent === "MANUFACTURE" && quantity) {
    // help manufacturing strategy
  }

  const needType = needTypeForIntent(intentResolved.intent, subjectValue);
  if (needType && !attributes.needType) {
    attributes.needType = uv(needType, {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      evidence: [`intent=${intentResolved.intent}`],
    });
  }
  if (
    subjectValue === "VEHICLE" &&
    intentResolved.intent === "BUY" &&
    !attributes.needType
  ) {
    attributes.needType = uv("vehicle", {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      evidence: ["subject=VEHICLE"],
    });
  }
  if (
    subjectValue === "MACHINE" &&
    intentResolved.intent === "BUY" &&
    !attributes.needType
  ) {
    attributes.needType = uv("machine", {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      evidence: ["subject=MACHINE"],
    });
  }

  // Structured form overrides beat inference (manual corrections stick)
  if (structured?.fieldValues) {
    for (const [key, raw] of Object.entries(structured.fieldValues)) {
      if (raw == null || !String(raw).trim()) continue;
      attributes[key] = uv(String(raw).trim(), {
        provenance: "EXPLICIT",
        source: "STRUCTURED_FIELD",
        confidence: 0.98,
        evidence: [`structured:${key}`],
      });
    }
  }

  let condition = extractCondition(normalizedInput);
  if (!condition) {
    condition = inferConditionFromContext({
      normalizedInput,
      categoryId: category.value,
      subjectKind: subjectValue,
      intent: intentResolved.intent,
      modelYear:
        typeof attributes.modelYear?.value === "number"
          ? attributes.modelYear.value
          : null,
    });
  }
  const structuredCondition = structured?.fieldValues?.condition?.trim();
  if (structuredCondition) {
    const lower = structuredCondition.toLocaleLowerCase("tr-TR");
    const mapped =
      /sıfır|sifir|new|yeni/.test(lower)
        ? ("NEW" as const)
        : /ikinci|used|2\.?\s*el/.test(lower)
          ? ("USED" as const)
          : null;
    if (mapped) {
      condition = uv(mapped, {
        provenance: "EXPLICIT",
        source: "STRUCTURED_FIELD",
        confidence: 0.98,
        evidence: [structuredCondition],
      });
    }
  }

  const budgetDetected = extractBudgetFromText(normalizedInput);
  // Reject fuzzy-only budget — extractBudgetFromText requires money signals
  const budget = budgetDetected
    ? uv(
        {
          min: budgetDetected.min,
          max: budgetDetected.max ?? budgetDetected.amount,
          currency: "TRY",
        },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: [budgetDetected.display],
        },
      )
    : undefined;

  /**
   * COĞRAFİ KANIT KULLANICININ YAZDIĞINDAN OKUNUR (2026-08-26).
   *
   * `normalizeUnderstandingInput` eksik Türkçe harfleri tamamlar ("arcelik" →
   * "arçelik"). Bu, marka/ürün eşleştirmesi için doğrudur ama yer adlarında
   * OLMAYAN bir kanıt üretebiliyor: "aracın bakımı" ifadesindeki ünsüz
   * yumuşamasını "araçın" diye geri çevirince, Kastamonu'nun Araç ilçesi
   * bulunma ekiyle geçmiş gibi görünüyor ve kullanıcının hiç yazmadığı bir
   * konum EXPLICIT kanıtla doluyordu.
   *
   * Kural: yer kanıtı yalnız HAM metinden okunur. Ölçüldü — 108 senaryoluk
   * corpus'ta iki okuma arasında tek bir fark yok; eksik diyakritikle yazılan
   * il adları (`istanbulda`, `izmirde`) zaten ham metinde de çözülüyor,
   * çözülemeyenler (`cankayada`) normalize edilmiş metinde de çözülmüyordu.
   */
  /**
   * REDDEDİLEN YAN CÜMLE YER KANITI DEĞİLDİR (2026-09-25).
   *
   * Yukarıdaki kural "yer kanıtı yalnız HAM metinden okunur" der ve doğrudur:
   * NORMALİZASYON (ünsüz yumuşaması geri çevirme) uydurma ilçe üretiyordu.
   * Ama kullanıcının AÇIKÇA REDDETTİĞİ bir yan cümleyi silmek normalizasyon
   * değildir; `withoutRejectedRequestClauses` sözcükleri değiştirmez, yalnız
   * reddedilen aralığı boşlukla maskeler ve OFSETLERİ KORUR — o yüzden bu
   * kuralın gerekçesine dokunmaz.
   *
   * Ölçüldü (`qa/open-set` E kümesi): "Buzdolabı arıyorum, Kadıköy'de değil
   * Üsküdar'da" cümlesinde ilçe `Kadıköy` olarak EXPLICIT doluyordu — yani
   * kullanıcının reddettiği ilçe onun beyanı sayılıyor, konum sorusu
   * atlanıyor ve talep yanlış ilçenin profesyonellerine gidiyordu. Aynı kusur
   * il ekseninde de vardı ("İstanbul'da değil Ankara'da olsun" → İstanbul).
   * Masker bu deponun tek yetkili "olumlu görünüm" katmanıdır; marka/model
   * çıkarımı ve besteci zaten onu okuyor, konum okumuyordu.
   */
  /**
   * KATALOG ÜRÜN ADININ İÇİNDEKİ SÖZCÜK YER DEĞİLDİR (2026-12-01, toplu
   * taramada ölçüldü). Kutucuklardaki "Dilsiz Uşak" (mobilya ucu) okununca
   * konum Uşak doluyordu: il adı çıplak hâliyle de yer sayılır ve "uşak"
   * gündelik bir sözcüktür. Cümlede birden çok sözcüklü bir katalog adı tek
   * anlamlı eşleşiyorsa o öbek yer kanıtı aranırken maskelenir; öbeğin
   * dışında yazılan yer ("dilsiz uşak lazım, Uşak'ta") okunmaya devam eder.
   * Maske sözcükleri değiştirmez, ofsetleri korur.
   */
  const geoEvidenceInput = (() => {
    /* Marka adının içindeki yer adı da yer değildir ("kütahya porselen yemek takımı"); katalog adı
       maskelenmeden ÖNCE örtülür, yoksa "porselen yemek takımı" silinince geriye yalın "kütahya" kalır. */
    const positive = withoutBrandPlaceNames(withoutRejectedRequestClauses(rawInput));
    const claim = findCanonicalCategoryClaim(positive);
    if (claim?.kind !== "unique" || !claim.phrase.trim().includes(" ")) return positive;
    const pattern = claim.phrase
      .trim()
      .split(/\s+/u)
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+");
    return positive.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "giu"),
      (match) => " ".repeat(match.length),
    );
  })();

  const cityRaw =
    structured?.city?.trim() ||
    (typeof structured?.fieldValues?.city === "string"
      ? structured.fieldValues.city.trim()
      : "") ||
    detectCity(geoEvidenceInput);
  const cityFromStructured =
    Boolean(structured?.city?.trim()) ||
    Boolean(
      typeof structured?.fieldValues?.city === "string" &&
        structured.fieldValues.city.trim(),
    );
  const geo = findProvinceAndDistrictInText(geoEvidenceInput);
  const location =
    cityRaw || geo?.il
      ? {
          city: geo && !cityFromStructured
            ? uv(geo.il, {
                provenance: textMentionsPlace(geoEvidenceInput, geo.il) ? "EXPLICIT" : "INFERRED",
                source: textMentionsPlace(geoEvidenceInput, geo.il) ? "USER_EXPLICIT" : "GEO_CATALOG",
                evidence: textMentionsPlace(geoEvidenceInput, geo.il) ? [geo.il] : [geo.ilce, `geo:${geo.il}/${geo.ilce}`],
              })
            : cityRaw
            ? uv(cityRaw, {
                provenance: "EXPLICIT",
                source: cityFromStructured
                  ? "STRUCTURED_FIELD"
                  : "USER_EXPLICIT",
                evidence: [cityRaw],
              })
              : undefined,
          district:
            structured?.district?.trim()
              ? uv(structured.district.trim(), {
                  provenance: "EXPLICIT",
                  source: "STRUCTURED_FIELD",
                  evidence: [structured.district.trim()],
                })
              : geo?.ilce
                ? uv(geo.ilce, {
                    provenance: "EXPLICIT",
                    source: "USER_EXPLICIT",
                    evidence: [geo.ilce],
                  })
                : undefined,
        }
      : undefined;

  // Identity provenance
  const identityBlock: RequestUnderstandingResult["identity"] = {
    fingerprint: identity.fingerprint ?? undefined,
    confidence: identity.confidence,
  };

  const explicitModelFromText = techProduct
    ? (() => {
        const canonical = techProduct.canonical;
        const b = techProduct.brand;
        if (
          b &&
          canonical.toLocaleLowerCase("tr-TR").startsWith(b.toLocaleLowerCase("tr-TR"))
        ) {
          return canonical.slice(b.length).trim() || canonical;
        }
        return canonical;
      })()
    : autoModel && textIncludes(normalizedInput, autoModel)
      ? autoModel
      : undefined;

  /**
   * MARKA KANIT KAPISI (RC_BRAND dilimi, 2026-08-25).
   *
   * Ölçülen kusur: metinde geçen her jeton `EXPLICIT / 0.95` markaya
   * dönüşüyordu — "RAM", "Ticari", "Torna", "Kompresör", "Tekerlekli",
   * "Toptan", "Kürek", "Çelik", "Logolu", "E-ticaret" kesin marka olarak
   * snapshot ve routing envelope'a giriyordu. Metinde geçmek kanıt değildir.
   *
   * Kesin marka yalnız iki kanıtla yazılır:
   *   VERIFIED_CATALOG — kanonik katalog doğrulaması,
   *   USER_ASSERTED    — açık marka sözdizimi ("X marka/markası/markalı").
   * Kanıtsız aday CANDIDATE olarak `attributes.brandCandidate`ta korunur;
   * marka DEĞİL sınıfları (özellik, ürün başı, sıfat, kanonik rol) düşer.
   * Karar tek yetkiliden okunur: `classifyBrandEvidence`.
   */
  let brandEvidenceStatus: BrandEvidenceStatus | null = null;
  if (
    identity.brand &&
    !looksLikeYearToken(identity.brand) &&
    // Üst ürün olarak tüketilen span marka olamaz (1D).
    !isConsumedAsParentProduct(normalizedInput, identity.brand)
  ) {
    const evidence = classifyBrandEvidence(normalizedInput, identity.brand);
    brandEvidenceStatus = evidence.status;
    /**
     * KATALOG DOĞRULAMASI ALAN UYUMU İSTER (γ, 2026-09-20 — H-kapısı).
     *
     * Ölçülen kusur: "Smart TV 55 inç" → marka SMART, "Mini fırın" → marka
     * MINI, "Galaxy S25" → marka FORD. Üçünde de katalog doğrulaması gerçek
     * (Smart/MINI/Ford otomotiv markasıdır) ama ALAN yanlış: talep kesin
     * olarak otomotiv-dışı bir kategoriye çözülmüşken cümlede araç kanıtı
     * yok. Yalnız otomotiv kataloğunda yaşayan bir markanın doğrulaması,
     * otomotiv bağlamı olmadan kesin marka yazamaz; aday statüsüne düşer
     * (brandCandidate) ve kürasyon/soru motoru için korunur. Açık kullanıcı
     * beyanı (USER_ASSERTED, "Smart marka ...") bu kuralın ÜSTÜNDEDİR.
     */
    const automotiveOnlyBrand =
      Boolean(findBrand(identity.brand, AUTOMOTIVE_BRANDS)) &&
      !findBrand(identity.brand, TECHNOLOGY_BRANDS) &&
      !findBrand(identity.brand, APPLIANCE_BRANDS) &&
      !findBrand(identity.brand, HOME_KITCHEN_BRANDS) &&
      !findBrand(identity.brand, MACHINERY_BRANDS) &&
      !findBrand(identity.brand, FURNITURE_BRANDS) &&
      !findBrand(identity.brand, BABY_BRANDS);
    const automotiveDomainAgreement =
      category.value === "automotive" ||
      category.value == null ||
      subjectDecision.value === "VEHICLE" ||
      VEHICLE_BODY_NOUN_RE.test(normalizedInput) ||
      lastikWheelOrServiceSignal(normalizedInput);
    const catalogBrandDomainMismatch =
      evidence.status === "VERIFIED_CATALOG" &&
      automotiveOnlyBrand &&
      !automotiveDomainAgreement;
    if (
      (evidence.status === "VERIFIED_CATALOG" && !catalogBrandDomainMismatch) ||
      evidence.status === "USER_ASSERTED"
    ) {
      const explicitBrand = textIncludes(normalizedInput, identity.brand);
      identityBlock.brand = uv(identity.brand, {
        provenance: explicitBrand ? "EXPLICIT" : "INFERRED",
        source: explicitBrand ? "USER_EXPLICIT" : "PRODUCT_IDENTITY",
        confidence:
          evidence.status === "USER_ASSERTED"
            ? 0.85
            : explicitBrand
              ? 0.95
              : Math.min(0.75, identity.confidence ?? 0.5),
        evidence: [
          evidence.status,
          ...(explicitBrand ? [identity.brand] : ["product-identity-inference"]),
        ],
      });
    } else {
      /* Selam bir marka adayı olamaz (2026-12-01, ölçüldü): "Merhaba, 3 tane
         deri çanta lazım" cümlesinde aday "Merhaba" oluyor ve kurulan cümle
         "Merhaba arıyorum." çıkıyordu. Cümle başındaki büyük harf yanıltıyor. */
      const greeting = /^(?:merhaba(?:lar)?|selam(?:lar)?|günaydın|gunaydin|iyi\s+günler|kolay\s+gelsin)$/iu.test(
        String(identity.brand ?? "").trim(),
      );
      if (!greeting && (evidence.status === "CANDIDATE" || catalogBrandDomainMismatch)) {
        // Aday korunur ama kesinleşmez; soru motoru/kürasyon için kalıcıdır.
        attributes.brandCandidate = uv(identity.brand, {
          provenance: "INFERRED",
          source: "DETERMINISTIC_INFERENCE",
          confidence: 0.3,
          evidence: [
            "brand-candidate",
            catalogBrandDomainMismatch
              ? "automotive-brand-without-vehicle-context"
              : evidence.reason,
          ],
        });
      }
      // Reddedilen aday yan kapıdan dönemez (1B/1H deseni).
      identity.brand = null;
    }
  } else if (
    identity.brand &&
    isConsumedAsParentProduct(normalizedInput, identity.brand)
  ) {
    /**
     * Üst ürün olarak tüketilen span (1D) yalnız `identityBlock`tan değil,
     * publish'teki `?? identity.brand` yedeğinden de düşmelidir — ölçülen
     * yan kapı: "Klima için dış ünite fan motoru" → envelope.brand="Klima".
     */
    identity.brand = null;
  }

  /**
   * AÇIK MARKA BEYANI, YAZIM BİÇİMİNDEN BAĞIMSIZDIR (RC_BRAND takip dilimi).
   *
   * Kimlik katmanı küçük harfli jetonları hiç marka adayı yapmıyor; "eufy
   * marka bebek arabası" beyanı bu yüzden kanıt kapısına ulaşamıyordu
   * (ölçüldü: marka null). Kullanıcı "X marka" dilbilgisi kullandıysa jeton
   * doğrudan beyandan çıkarılır ve AYNI kanıt otoritesinden geçirilir.
   */
  if (!identityBlock.brand) {
    const asserted = extractAssertedBrand(normalizedInput);
    if (asserted && !looksLikeYearToken(asserted)) {
      const evidence = classifyBrandEvidence(normalizedInput, asserted);
      if (
        evidence.status === "USER_ASSERTED" ||
        evidence.status === "VERIFIED_CATALOG"
      ) {
        brandEvidenceStatus = evidence.status;
        identity.brand = asserted;
        delete attributes.brandCandidate;
        identityBlock.brand = uv(asserted, {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          confidence: evidence.status === "USER_ASSERTED" ? 0.85 : 0.95,
          evidence: [evidence.status, "brand-syntax"],
        });
      }
    }
  }

  /*
    REHBER MARKASI (kurucu, 2026-12-03: "insan oraya yazdığı zaman marka olarak
    bilelim"). Katalog ve "X marka" beyanı bir marka bulamadıysa, yapay zekânın
    ürün rehberinde bu kök için saydığı markalar cümlede aranır. Kategori
    kararına girmez: kök yukarıda verilmiştir ve marka yalnız o kökte tanınır
    (guide-brands.ts). Liste boşsa hiçbir şey değişmez.
  */
  const applyGuideBrand = () => {
    /* Katalog doğrulamadıysa rehberin adı kişinin yazdığı parçayı tamamlar: "wee baby emzik"te marka
       "Wee" değil "Wee Baby", "omron marka"da "omron" değil "Omron" olur. Başka bir markayı ezmez. */
    const unverifiedBrand = identityBlock.brand && brandEvidenceStatus !== "VERIFIED_CATALOG"
      ? guideBrandKey(String(identityBlock.brand.value ?? ""))
      : null;
    if (!identityBlock.brand || unverifiedBrand) {
      const matched = matchGuideBrand(normalizedInput, category.value);
      const guideBrand = matched && (!unverifiedBrand || ` ${guideBrandKey(matched)} `.includes(` ${unverifiedBrand} `)) ? matched : null;
      if (guideBrand && !isConsumedAsParentProduct(normalizedInput, guideBrand)) {
        brandEvidenceStatus = "USER_ASSERTED";
        identity.brand = guideBrand;
        delete attributes.brandCandidate;
        identityBlock.brand = uv(guideBrand, {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          confidence: 0.85,
          evidence: [`${GUIDE_BRAND_EVIDENCE}:${guideBrand}`],
        });
        /* Adın parçası model değildir: "wee baby emzik"te "Baby" model sayılıp marka "Wee"ye iniyordu. */
        const brandWords = ` ${guideBrandKey(guideBrand)} `;
        for (const key of ["model", "series"] as const) {
          const part = identityBlock[key]?.value ? guideBrandKey(String(identityBlock[key]!.value)) : "";
          if (part && brandWords.includes(` ${part} `)) {
            delete identityBlock[key];
            if (key === "model") identity.model = null;
          }
        }
      }
    }
  };
  applyGuideBrand();

  /**
   * MODEL KANIT KAPISI (I44) — marka kanıt sisteminin model ikizi. Katalog
   * doğrulaması sayısız modelleri ("Clio", "Passat", "MacBook Pro") geçirir;
   * geri kalan her aday tek sayı-birim otoritesinden geçer: miktar/ölçü
   * span'iyle çakışan ya da yalın-sayı olup MODEL_IDENTIFIER kararı olmayan
   * jeton exact model olamaz.
   */
  const modelHasCatalogEvidence = (value: string): boolean => {
    const lc = value.toLocaleLowerCase("tr-TR");
    if (autoModel && autoModel.toLocaleLowerCase("tr-TR") === lc) return true;
    if (
      techProduct &&
      techProduct.canonical.toLocaleLowerCase("tr-TR").includes(lc)
    ) {
      return true;
    }
    /**
     * KATALOG MARKASINI İZLEYEN YAZIM (marka kanıt sisteminin devamı):
     * VERIFIED_CATALOG bir markanın hemen ardından gelen span model
     * kanıtıdır ("Chicco Goody Plus"). CANDIDATE marka bu kanıtı VEREMEZ —
     * "Torna tezgahı" bu yüzden geçemez.
     */
    if (
      identityBlock.brand?.value &&
      brandEvidenceStatus === "VERIFIED_CATALOG"
    ) {
      const lt = normalizedInput.toLocaleLowerCase("tr-TR");
      const bi = lt.indexOf(
        String(identityBlock.brand.value).toLocaleLowerCase("tr-TR"),
      );
      if (bi >= 0) {
        const after = lt
          .slice(bi + String(identityBlock.brand.value).length)
          .replace(/^[\s,:–-]+/, "");
        if (lc && after.startsWith(lc)) {
          /**
           * BAŞ-KONUM İSTİSNASI (98+ Faz I, 2026-09-01). Marka-ardılı span
           * kanıtı, adayın hemen ardından kanonik bir BÜTÜN ÜRÜN adı
           * geliyorsa geçersizdir: "Bosch anastre fırın" cümlesinde
           * "anastre" fırının NİTELEYİCİSİDİR (yazım hatalı bir sıfat),
           * modeli değil — Türkçede baş sondadır. Rakam içeren adaylar
           * ("A123 buzdolabı") gerçek model kodudur ve istisnadan muaftır.
           */
          if (/\d/.test(lc)) return true;
          const rest = after.slice(lc.length).replace(/^[\s,:–-]+/, "");
          const nextWord = rest.match(/^([\p{L}][\p{L}-]*)/u)?.[1] ?? null;
          if (nextWord && isCanonicalWholeProductPhrase(nextWord)) {
            return false;
          }
          return true;
        }
      }
    }
    return false;
  };
  const modelPassesEvidenceGate = (value: unknown): boolean => {
    const token = String(value ?? "").trim();
    if (!token) return false;
    return (
      classifyModelTokenEvidence(normalizedInput, token, {
        catalogVerified: modelHasCatalogEvidence(token),
      }) === "VERIFIED_MODEL"
    );
  };

  const modelValue =
    explicitModelFromText ??
    identity.model ??
    (techProduct ? null : modelTokens[0] ? modelTokens[0].raw : null);
  if (
    modelValue &&
    modelPassesEvidenceGate(modelValue) &&
    !looksLikeYearToken(String(modelValue)) &&
    // A product-type phrase names WHAT the thing is, never which model —
    // "hava temizleyicisi" must not ship as "Model: hava temizleyicisi".
    !isProductTypePhrase(String(modelValue)) &&
    // Nor may the REQUESTED ITEM be the parent's model (KB-12) — see below.
    !isRequestedItemNotModel(normalizedInput, String(modelValue)) &&
    // Nor may the canonical PARENT PRODUCT span double as a model (1D).
    !isConsumedAsParentProduct(normalizedInput, String(modelValue))
  ) {
    const explicitModel = textIncludes(normalizedInput, String(modelValue));
    identityBlock.model = uv(String(modelValue), {
      provenance: explicitModel ? "EXPLICIT" : "INFERRED",
      source: explicitModel ? "USER_EXPLICIT" : "PRODUCT_IDENTITY",
      confidence: explicitModel ? 0.95 : 0.6,
      evidence: explicitModel
        ? [String(modelValue)]
        : ["product-identity-model"],
    });
  }
  if (identity.series) {
    identityBlock.series = uv(identity.series, {
      provenance: textIncludes(normalizedInput, identity.series)
        ? "EXPLICIT"
        : "INFERRED",
      source: "PRODUCT_IDENTITY",
    });
  }
  if (identity.variant) {
    identityBlock.variant = uv(identity.variant, {
      provenance: textIncludes(normalizedInput, identity.variant)
        ? "EXPLICIT"
        : "INFERRED",
      source: "PRODUCT_IDENTITY",
    });
  }
  if (modelTokens.length > 0) {
    identityBlock.identifiers = modelTokens.map((t) =>
      uv(t.raw, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: t.evidence,
      }),
    );
  }

  // Phase 2 constraints — Single Brain authority (before subject reconcile)
  const constraintBundle = extractConstraintSemantics(normalizeUnderstandingInput(rawInput));

  // Brands only in "olmasın" windows must not become positive identity
  const exclusionOnlyBrands = brandsOnlyInExclusion(normalizedInput);
  if (
    identityBlock.brand?.value &&
    exclusionOnlyBrands.has(String(identityBlock.brand.value))
  ) {
    delete identityBlock.brand;
  }

  const excludedModels = (constraintBundle.byField.model?.excludedValues ?? []).map(
    (v) => v.toLocaleLowerCase("tr-TR"),
  );
  if (identityBlock.model?.value && excludedModels.length) {
    const mv = String(identityBlock.model.value).toLocaleLowerCase("tr-TR");
    if (
      excludedModels.some((e) => mv === e || mv.includes(e) || e.includes(mv))
    ) {
      delete identityBlock.model;
    }
  }

  // Multi-value brand preference: do not collapse to a single identity.brand
  const preferredBrands = constraintBundle.byField.brand?.preferredValues ?? [];
  if (preferredBrands.length >= 2) {
    delete identityBlock.brand;
  }

  // Constraint extractor recovers / cleans single brand (identity often garbles)
  const constraintBrand = constraintBundle.byField.brand?.value;
  if (
    constraintBrand &&
    preferredBrands.length < 2 &&
    !exclusionOnlyBrands.has(constraintBrand) &&
    !constraintBundle.conflicts.some((c) => c.fields?.includes("brand"))
  ) {
    // Kısıt yolundan gelen aday da aynı kanıt kapısından geçer (RC_BRAND).
    const evidence = classifyBrandEvidence(normalizedInput, constraintBrand);
    const current = identityBlock.brand?.value
      ? String(identityBlock.brand.value)
      : "";
    if (
      (evidence.status === "VERIFIED_CATALOG" ||
        evidence.status === "USER_ASSERTED") &&
      (!current ||
        current.toLocaleLowerCase("tr-TR") !==
          constraintBrand.toLocaleLowerCase("tr-TR"))
    ) {
      brandEvidenceStatus = evidence.status;
      identityBlock.brand = uv(constraintBrand, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: evidence.status === "USER_ASSERTED" ? 0.85 : 0.95,
        evidence: [evidence.status, "constraint-brand"],
      });
    }
  }


  /**
   * KANIT ETİKETİ KALICI OLUR (RC_BRAND): kesinleşen her markanın NEDENİ
   * denetlenebilir. `attributes` publish snapshot'ına ve oradan routing
   * envelope'a akar — USER_ASSERTED bir marka katalog doğrulaması gibi
   * görünemez.
   */
  if (identityBlock.brand?.value && brandEvidenceStatus) {
    /**
     * KNOWN-OPEN 9 KAYDIN KAPANIŞI (Wave K, 2026-08-31; `7aa6990` tabanında
     * adlarıyla dondurulmuştu). Sertifika kaydının KENDİ merdiven yeri,
     * belgelediği şeyi yansıtır: katalog doğrulaması VERIFIED kaynaktır
     * (PRODUCT_IDENTITY), kullanıcının "X marka" beyanı USER_EXPLICIT'tir.
     * Eski hâli her ikisini de DETERMINISTIC_INFERENCE yazıyor, bu yüzden
     * değeri VERIFIED_CATALOG olan kayıt bile merdivende INFERRED kalıyor
     * ve güvenilir marka sayısı (7/108) sahte düşük ölçülüyordu.
     */
    attributes.brandEvidence = uv(brandEvidenceStatus, {
      provenance:
        brandEvidenceStatus === "USER_ASSERTED" ? "EXPLICIT" : "INFERRED",
      source:
        brandEvidenceStatus === "USER_ASSERTED"
          ? "USER_EXPLICIT"
          : "PRODUCT_IDENTITY",
      confidence: 1,
      evidence: ["brand-evidence", brandEvidenceStatus],
    });
  }

  // Multi model preference — avoid collapsing to first token only
  const preferredModels = constraintBundle.byField.model?.preferredValues ?? [];
  if (preferredModels.length >= 2) {
    delete identityBlock.model;
  }

  // Brand include+exclude contradiction — do not invent a final brand
  if (
    constraintBundle.conflicts.some(
      (c) => c.kind === "BRAND_INCLUDE_EXCLUDE" && c.fields?.includes("brand"),
    )
  ) {
    delete identityBlock.brand;
  }

  /**
   * KULLANIM BAĞLAMI MARKA YA DA MODEL OLAMAZ (1H).
   *
   * `isRequestedItemNotModel` (KB-12) kardeş kuraldır: o "bağlacın SAĞI model
   * olamaz" der, bu "bağlacın SOLU yalnız bağlamsa marka olamaz" der.
   *
   * Kural kelime listesiyle DEĞİL kanıtla çalışır. Üç koşul birlikte aranır:
   *   1) uyumluluk bağlacı var ve sağdaki hedefin rolü bütün ürün ya da
   *      hizmet (`readUsageContextSplit`),
   *   2) aday YALNIZ solda geçiyor — sağdaki hedefte yok,
   *   3) sol taraf ne kanonik üst ürün kanıtı taşıyor (`resolvePartBearingParent`)
   *      ne de taksonomi dışı bir özel ad: taksonomide düğümü OLAN bir ifade
   *      ortak addır, marka değildir. Taksonomi marka adı barındırmaz.
   *
   * Ölçülen hata: "Restoran için POS yazılımı arıyorum" → marka "Restoran".
   * Aynı kural "WordPress için teknik destek" cümlesinde WordPress'i KORUR:
   * WordPress taksonomide bir düğüm değildir, ortak ad sayılmaz.
   */
  /**
   * PLATFORM VE MAKİNE TÜRÜ MARKA DEĞİLDİR (1J).
   *
   * `identity.brand` kullanıcıya "Marka" olarak gösterilir, snapshot'a marka
   * olarak yazılır ve Matching V3'te `brandHit` üretir. WordPress bir
   * platform, SAP ve Logo birer yazılım ailesi, CNC tezgâhı bir makine
   * türüdür; hiçbiri üretici markası değildir. Tipli kanonik varlık kaydı
   * BRAND değilse aday marka alanından düşürülür — ad kullanıcı metninde
   * korunmaya devam eder, yalnız yanlış ROL taşımaz.
   */
  {
    const brandIsNonBrandEntity = (value: unknown): boolean => {
      const token = String(value ?? "").trim();
      if (!token) return false;
      return isNonBrandDomainEntity(token);
    };
    if (brandIsNonBrandEntity(identityBlock.brand?.value)) {
      delete identityBlock.brand;
    }
    if (brandIsNonBrandEntity(identityBlock.model?.value)) {
      delete identityBlock.model;
    }
    if (brandIsNonBrandEntity(identity.brand)) {
      identity.brand = null;
    }
  }

  {
    const parentIdentity = {
      brand: identityBlock.brand?.value ? String(identityBlock.brand.value) : null,
      model: identityBlock.model?.value ? String(identityBlock.model.value) : null,
      catalogModel: autoModel,
    };
    if (
      isUsageContextOnlyDesignator(
        normalizedInput,
        identityBlock.brand,
        parentIdentity,
      )
    ) {
      delete identityBlock.brand;
    }
    if (
      isUsageContextOnlyDesignator(
        normalizedInput,
        identityBlock.model,
        parentIdentity,
      )
    ) {
      delete identityBlock.model;
    }
    /**
     * REDDEDİLEN MARKA YAN KAPIDAN GERİ GELEMEZ (1B ile aynı desen).
     *
     * Aşağıdaki iki çağrı `identityBlock.brand?.value ?? identity.brand`
     * yedeğini kullanıyor; blok temizlense bile ham kimlik adayı geri
     * dönüyordu ("Restoran" markası `parentEntity` üzerinden `fields.brand`'e
     * ulaşıyordu — ölçüldü). Yedek de aynı kapıdan geçirilir.
     */
    if (
      isUsageContextOnlyDesignator(
        normalizedInput,
        { value: identity.brand },
        parentIdentity,
      )
    ) {
      identity.brand = null;
    }
  }

  // B3.7 — semantic subject / relationship (after identity, before strategy)
  const structuredNeedType =
    typeof structured?.fieldValues?.needType === "string"
      ? structured.fieldValues.needType.trim()
      : null;
  const nonAutoCategory = [
    "technology",
    "appliances",
    "home-kitchen",
    "furniture",
    "health",
    "baby",
    "printing",
    "real-estate",
    "services",
  ].includes(category.value ?? "");
  // Do not inject numeric false-positive auto models into non-auto domains
  const automotiveModelForSubject =
    nonAutoCategory || !autoModel ? null : autoModel;

  let requestSubject: SemanticRequestSubject = resolveSemanticSubject({
    normalizedInput,
    identity: {
      brand: identityBlock.brand?.value ?? identity.brand,
      /**
       * REDDEDİLEN MODEL YAN KAPIDAN GERİ GELEMEZ (1B).
       *
       * `identityBlock.model` yukarıda üç kez REDDEDİLEBİLİR: yıl jetonu,
       * ürün TÜRÜ ifadesi (`isProductTypePhrase`) ve istenen parça
       * (`isRequestedItemNotModel`). Eski `?? identity.model` yedeği tam da
       * bu reddedilen ham değeri geri getiriyordu: "Siemens fırın için
       * termostat" talebinde `identityBlock.model` doğru biçimde boşaltılıyor,
       * ama semantik katmana yine "fırın" gidiyor ve
       * `parentEntity.model = "fırın"` olarak yazılıyordu — bir ürün TÜRÜ,
       * model alanında.
       *
       * Karar katmanı modeli reddettiyse karar budur; yedek yoktur.
       */
      model: identityBlock.model?.value ?? null,
      series: identityBlock.series?.value ?? identity.series,
      variant: identityBlock.variant?.value ?? identity.variant,
    },
    intent: intentResolved.intent,
    categoryId: category.value,
    quantity: quantity?.value?.value ?? null,
    area:
      attributes.area?.value &&
      typeof attributes.area.value === "object" &&
      attributes.area.value !== null &&
      "value" in (attributes.area.value as object)
        ? Number((attributes.area.value as { value: number }).value)
        : null,
    roomCount: attributes.roomCount
      ? String(attributes.roomCount.value)
      : null,
    listingType: attributes.listingType
      ? String(attributes.listingType.value)
      : null,
    automotiveModel: automotiveModelForSubject,
    forcedNeedType: structuredNeedType,
  });

  // Reconcile identity with parent tokens (generic dedupe brand⊃model)
  const parentTokens = reconcileParentIdentityTokens(
    {
      brand: identityBlock.brand?.value ?? null,
      model: identityBlock.model?.value ?? null,
      series: identityBlock.series?.value ?? null,
    },
    {
      automotiveModel: automotiveModelForSubject,
      wholeBrand: (identityBlock.brand?.evidence ?? []).some((item) => String(item).startsWith(`${GUIDE_BRAND_EVIDENCE}:`)),
    },
  );
  if (parentTokens.brand && identityBlock.brand) {
    identityBlock.brand = {
      ...identityBlock.brand,
      value: parentTokens.brand,
    };
  } else if (
    parentTokens.brand &&
    !identityBlock.brand &&
    /**
     * KAÇIŞ YOLU KAPALI (RC_BRAND takip dilimi): parent-token yolu ayrı bir
     * güven kapısı DEĞİLDİR. Girdisi bugün kapıdan geçmiş kimlikten türese
     * de, bu yazım noktası da aynı kanıt otoritesinden geçer — kanıtsız
     * jeton buradan da EXPLICIT marka olamaz.
     */
    (() => {
      const ev = classifyBrandEvidence(normalizedInput, parentTokens.brand);
      if (ev.status === "VERIFIED_CATALOG" || ev.status === "USER_ASSERTED") {
        brandEvidenceStatus = ev.status;
        return true;
      }
      if (ev.status === "CANDIDATE" && !attributes.brandCandidate) {
        attributes.brandCandidate = uv(parentTokens.brand, {
          provenance: "INFERRED",
          source: "DETERMINISTIC_INFERENCE",
          confidence: 0.3,
          evidence: ["brand-candidate", ev.reason],
        });
      }
      return false;
    })()
  ) {
    identityBlock.brand = uv(parentTokens.brand, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: 0.9,
      evidence: [brandEvidenceStatus ?? "VERIFIED_CATALOG", parentTokens.brand],
    });
    if (!attributes.brandEvidence && brandEvidenceStatus) {
      attributes.brandEvidence = uv(brandEvidenceStatus, {
        provenance: "INFERRED",
        source: "DETERMINISTIC_INFERENCE",
        confidence: 1,
        evidence: ["brand-evidence"],
      });
    }
  }
  if (parentTokens.model && modelPassesEvidenceGate(parentTokens.model)) {
    identityBlock.model = uv(parentTokens.model, {
      provenance: textIncludes(normalizedInput, parentTokens.model)
        ? "EXPLICIT"
        : "INFERRED",
      source: textIncludes(normalizedInput, parentTokens.model)
        ? "USER_EXPLICIT"
        : "PRODUCT_IDENTITY",
      confidence: 0.9,
      evidence: [parentTokens.model],
    });
  }

  // Preserve the product name even if the catalog has no root for it.
  const trade = readNamedTradeProduct(normalizedInput);
  if (trade && requestSubject.name?.evidence?.includes(trade.family)) {
    subjectDecision.value = subjectKindFromSemantic(requestSubject.kind.value);
    subjectDecision.status = requestSubject.kind.status;
    subjectDecision.confidence = requestSubject.kind.confidence;
    subjectDecision.evidence = requestSubject.kind.evidence;
    attributes.productType ??= requestSubject.name;
    if (trade.family === "cargo-container" && category.value === "machinery") {
      attributes.machineType ??= requestSubject.name;
    }
    if (attributes.brandCandidate?.source !== "STRUCTURED_FIELD") delete attributes.brandCandidate;
  }

  // Strong semantic PART/ACCESSORY/SERVICE overrides intent & subject
  const semKind = requestSubject.kind.value;
  const semConfident =
    requestSubject.kind.status === "CONFIDENT" ||
    requestSubject.kind.status === "TENTATIVE";

  if (
    semConfident &&
    (semKind === "PART" || semKind === "ACCESSORY") &&
    // A concrete automotive service phrase (e.g. motor yağı değişimi) may
    // contain a component noun; it must keep the service lane selected above.
    !attributes.serviceType
  ) {
    intentResolved = {
      intent: "PART",
      confidence: Math.max(intentResolved.confidence, requestSubject.kind.confidence),
      evidence: [
        ...intentResolved.evidence,
        ...(requestSubject.kind.evidence ?? []),
      ],
    };
    intentDecision.value = "PART";
    intentDecision.confidence = intentResolved.confidence;
    intentDecision.status = decisionStatus(intentResolved.confidence);
    intentDecision.evidence = intentResolved.evidence;

    subjectDecision.value = "PART";
    subjectDecision.confidence = requestSubject.kind.confidence;
    subjectDecision.status = requestSubject.kind.status;
    subjectDecision.evidence = [
      ...(requestSubject.kind.evidence ?? []),
      "semantic-subject",
    ];

    /**
     * AÇIK KULLANICI SEÇİMİ ÇIKARIMLA EZİLEMEZ (kurucu, 2026-08-26).
     *
     * Bu dal semantik özneden PART çıkardığında `needType`i koşulsuz olarak
     * yeniden yazıyordu; kullanıcı o alanı yapısal olarak seçmiş olsa bile
     * değer `INFERRED` seviyesine düşüyor, soru yeniden açılıyor ve seçim
     * kayboluyordu. Karar burada verilmez: otorite sırası tek yerde tanımlı.
     */
    assignAttributeIfNotWeaker(
      attributes,
      "needType",
      uv("part", {
        provenance: "INFERRED",
        source: "DETERMINISTIC_INFERENCE",
        confidence: requestSubject.kind.confidence,
        evidence: requestSubject.kind.evidence,
      }),
    );

    const partPhrase =
      requestSubject.displayPhrase?.value ??
      requestSubject.name?.value ??
      "parça";
    attributes.part = uv(partPhrase, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: 0.9,
      evidence: requestSubject.name?.evidence,
    });
    if (requestSubject.position) {
      attributes.partPosition = requestSubject.position;
    }

    // Parent entity wins for identity surface
    if (requestSubject.parentEntity?.brand) {
      identityBlock.brand = requestSubject.parentEntity.brand;
    }
    if (
      requestSubject.parentEntity?.model &&
      modelPassesEvidenceGate(requestSubject.parentEntity.model.value)
    ) {
      identityBlock.model = requestSubject.parentEntity.model;
    }

    // Automotive part without category → automotive
    if (
      requestSubject.parentEntity?.kind === "VEHICLE" &&
      (!category.value ||
        category.status === "UNKNOWN" ||
        category.value === "services")
    ) {
      category = {
        value: "automotive",
        confidence: Math.max(category.confidence, 0.8),
        status: "CONFIDENT",
        evidence: [
          ...(category.evidence ?? []),
          "semantic-part-vehicle-parent",
        ],
        alternatives: category.alternatives,
      };
    }
  }

  if (semConfident && semKind === "SERVICE") {
    intentResolved = {
      intent: "SERVICE",
      confidence: Math.max(intentResolved.confidence, requestSubject.kind.confidence),
      evidence: [
        ...intentResolved.evidence,
        ...(requestSubject.kind.evidence ?? []),
      ],
    };
    intentDecision.value = "SERVICE";
    intentDecision.confidence = intentResolved.confidence;
    intentDecision.status = decisionStatus(intentResolved.confidence);
    intentDecision.evidence = intentResolved.evidence;

    subjectDecision.value = "SERVICE";
    subjectDecision.confidence = requestSubject.kind.confidence;
    subjectDecision.status = requestSubject.kind.status;

    // Açık kullanıcı seçimi çıkarımla ezilemez — bkz. PART dalındaki gerekçe.
    assignAttributeIfNotWeaker(
      attributes,
      "needType",
      uv("service", {
        provenance: "INFERRED",
        source: "DETERMINISTIC_INFERENCE",
        confidence: requestSubject.kind.confidence,
        evidence: requestSubject.kind.evidence,
      }),
    );
    if (requestSubject.serviceType && !attributes.serviceType) {
      attributes.serviceType = requestSubject.serviceType;
    }
    if (
      category.value === "automotive" &&
      !vehicleUpholstery && /\b(ppf|koruma filmi|kaplama)\b/iu.test(normalizedInput)
    ) {
      // The semantic SERVICE pass can run after the initial category pass
      // (where PPF may still be classified as generic services). Re-assert
      // the automotive PPF contract once the final category is known.
      attributes.serviceType = uv("Koruma filmi / kaplama", {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: ["automotive-ppf"],
      });
    }
    if (requestSubject.target) {
      attributes.serviceTarget = requestSubject.target;
    }

    /**
     * GENEL HİZMET PAZARI YALNIZ BİR YEDEKTİR (1I).
     *
     * Önceki sözleşme (2026-08-23) otomotiv ve makine dışındaki BÜTÜN hizmet
     * taleplerini `services` kategorisine yönlendiriyordu; kategori ekseni
     * ihtiyaç türü ekseniyle çakışıyordu. Otomotiv istisnası aslında doğru
     * kuralın kendisiydi: uzmanlık alanı korunur.
     *
     * Artık alan kanıtı varsa (doğrulanmış ürün/platform ya da rol sözcük
     * dağarcığı) talep o alanda kalır — "klima servisi" beyaz eşya,
     * "Renault Clio bakımı" otomotiv, "Heidelberg SM 74 bakımı" makine.
     * Kanıt yoksa genel hizmet pazarı devreye girer — "ev temizliği",
     * "hukuk danışmanlığı".
     */
    /* Kanonik iddia da bir ALAN kanıtıdır: "Detaylı ekspertiz" otomotiv
       bakım yaprağıdır ve genel hizmet pazarına düşmez (ölçüldü). Otomotiv
       istisnası kurucu kuralın kendisidir: araç üzerindeki hizmet
       (arac-bakim) genel pazara sürülmez — "araba bakımı yaptırmak
       istiyorum" otomotivde kalır (ölçüldü). */
    /**
     * BU YEDEK BİLEREK GENİŞ KALDI (2026-09-25 ölçümü).
     *
     * Yedeğe dayanak şartı eklemek denendi ("11 kökte karşılık yoksa `services`
     * yazma") ve ÖLÇÜMLE reddedildi: 1077 vakalık korpusta "Matematik özel ders
     * arıyorum" ve "Düğün fotoğrafçısı arıyorum" gibi 32 taban cümle
     * kategorisiz kalıyordu. Korpus kurucunun kararını taşıyor: `services`
     * kökü Talepo'nun GENEL HİZMET PAZARIDIR, hizmet taksonomi dosyasının 20
     * yaprağıyla sınırlı değil. Bu yüzden bir hizmet talebi taksonomi dışı
     * sayılmaz; yedek çalışmaya devam eder.
     */
    /*
      ARAÇ ÜZERİNDEKİ HİZMET OTOMOTİVDE KALIR, ARAÇ ADI "OTO" DİYE YAZILSA DA
      (2026-12-01, taze cümle ölçümü). Kurucu kuralı zaten bu; ama kural
      kategorinin otomotiv okunmuş olmasına bakıyordu ve "oto ekspertiz
      yaptıracağım" ile "oto döşeme deri koltuk kaplama" cümlelerinde motor
      otomotivi hiç görmüyor, talep genel Hizmetler'e EMİN düşüyordu. Cümle
      aracı kendi sözcüğüyle adlandırıyorsa (oto, araç, araba, otomobil) hizmet
      talebi otomotive yazılır.

      Araç koltuğu ve döşemesinde kaplama, boya koruma filmi anlamına gelmez.
    */
    const namesVehicle =
      /(?<![\p{L}\p{N}])(?:oto|araç|arac|araba|otomobil)(?![\p{L}\p{N}])/iu.test(rawInput) &&
      (vehicleUpholstery || !/kaplama/iu.test(rawInput));
    if (!relationDomain && !categoryFromCanonicalClaim() && category.value !== "automotive" && namesVehicle) {
      category = {
        value: "automotive",
        confidence: Math.max(category.confidence, requestSubject.kind.confidence),
        status: "CONFIDENT",
        evidence: [...(category.evidence ?? []), "vehicle-service-stays-automotive"],
        alternatives: category.alternatives,
      };
    }
    if (vehicleUpholstery && category.value === "automotive") {
      const upholstery = uv(/\bderi\b/iu.test(normalizedInput) ? "Oto deri koltuk döşeme" : "Oto koltuk döşeme", {
        provenance: "EXPLICIT", source: "USER_EXPLICIT", evidence: ["vehicle-upholstery"],
      });
      attributes.serviceType = upholstery;
      attributes.productType = upholstery;
    }
    /*
      ÜRÜNE UYGULANAN HİZMET HİZMETLER'E GİDER (kurucu, 2026-08-23; ölçüldü
      2026-12-06). Kurucu kuralı "kombi bakımı, buzdolabı tamiri, web sitesi
      yaptırmak Hizmetler'e yönlenir" der. Ama hizmetin uygulandığı ürün
      taksonomide parça taşıyan bir düğümse (buzdolabı, klima, çamaşır
      makinesi) `relationDomain` doluyor ve bu blok hiç çalışmıyordu: "kahve
      makinesi tamiri" Hizmetler'e, "buzdolabı tamiri" ve "çamaşır makinesi
      tamiri su almıyor" Beyaz Eşya'ya gidiyordu (taze 300 cümle). Kurucu
      2026-12-06'da açıkça seçti: beyaz eşyanın tamiri, montajı ve bakımı
      Hizmet'e gider. Alan kanıtı bu yüzden Beyaz Eşya'da kararı artık tutmaz
      (Beyaz Eşya kendi hizmet yaprağını taşımadığı sürece). Diğer köklerde
      (makine servisi, otomotiv bakımı) alan kanıtı eskisi gibi kararı tutar;
      onlar için ayrı bir kurucu kararı yok.
    */
    const relationDomainHoldsService =
      relationDomain != null &&
      !(relationDomain.categoryId === "appliances" && !categoryOwnsServiceLeaves("appliances"));
    if (
      !relationDomainHoldsService &&
      !categoryFromCanonicalClaim() &&
      category.value !== "automotive" &&
      // Yazılım yaptırmak teknolojinin yazılım akışında kalır. Web sitesi
      // yaptırmak kalmaz: kurucu kararı (2026-11-30, "hizmet") ile genel
      // Hizmetler yedeğine düşer; "kurumsal web sitesi" gibi taksonomi
      // yaprağını adlandıran talep yukarıdaki kanonik iddiayla teknolojide kalır.
      !(category.value === "technology" && /yaz[ıi]l[ıi]m/iu.test(String(requestSubject.serviceType?.value ?? ""))) &&
      // Matbaa üretim talebi hizmet fiiliyle yazılabilir ("kartvizit
      // yaptırmak"). Baskı alanı zaten ürünün ticari evidir; genel Hizmetler
      // yedeği bunu ezemez.
      category.value !== "printing"
    ) {
      category = {
        value: "services",
        confidence: Math.max(category.confidence, requestSubject.kind.confidence),
        status: "CONFIDENT",
        evidence: [
          ...(category.evidence ?? []),
          "semantic-service-category",
        ],
        alternatives: category.alternatives,
      };
    }
  }

  if (semConfident && semKind === "VEHICLE") {
    subjectDecision.value = "VEHICLE";
    subjectDecision.confidence = requestSubject.kind.confidence;
    subjectDecision.status = requestSubject.kind.status;
    if (!attributes.needType) {
      attributes.needType = uv("vehicle", {
        provenance: "INFERRED",
        source: "DETERMINISTIC_INFERENCE",
        evidence: ["semantic-vehicle"],
      });
    }
  }

  if (semConfident && semKind === "MANUFACTURED_ITEM") {
    // Custom furniture manufacture retains its object and commercial domain.
    if (/(?:özel|ozel)\s+(?:ölçü|olcu)\s+dolap/iu.test(String(requestSubject.displayPhrase?.value ?? requestSubject.name?.value ?? ""))) {
      category = { value: "furniture", confidence: 0.9, status: "CONFIDENT", evidence: ["özel ölçü dolap", "manufacture-furniture-object"] };
      attributes.productType = uv("Özel ölçü dolap", { provenance: "EXPLICIT", source: "USER_EXPLICIT", evidence: ["özel ölçü dolap"] });
      delete attributes.serviceType;
    }
    intentDecision.value = "MANUFACTURE";
    intentDecision.confidence = Math.max(
      intentDecision.confidence,
      requestSubject.kind.confidence,
    );
    intentDecision.status = decisionStatus(intentDecision.confidence);
    subjectDecision.value = "MANUFACTURED_GOOD";
  }

  /*
    YAPAY ZEKÂDAN ÖĞRENİLEN KALIP (kurucu, 2026-12-03). Admin onayladığı ürün
    adı geçen talep, motorun önceki kararı ne olursa olsun o köke EMİN gider;
    motorun eski kökü aday olarak kalır. Liste boşsa hiçbir şey değişmez.
    Aşağıdaki "dört adda hep sor" kuralı ve kapsam hükümleri bundan sonra
    uygulanır; öğrenilen kalıp onları aşamaz.
  */
  /* Kişinin kendi seçtiği kategori (STRUCTURED_FIELD) öğrenilen kalıptan üstündür. */
  const candidate = structuredCategoryId ? null : matchLearnedRoute(rawInput);
  // A rule learned for a wedding favor does not own the box or label ordered for it.
  const learnedRoute = candidate && trade?.family !== "wedding-favor" &&
    readNamedTradeProduct(candidate.phrase)?.family === "wedding-favor" ? null : candidate;
  if (learnedRoute && !(category.value === learnedRoute.categoryId && category.status === "CONFIDENT")) {
    const previous = category.value && category.value !== learnedRoute.categoryId
      ? [{ value: category.value, confidence: Math.min(category.confidence, 0.6), evidence: ["engine-before-learned-route"] }]
      : [];
    category = {
      value: learnedRoute.categoryId,
      confidence: 0.95,
      status: "CONFIDENT",
      evidence: [...(category.evidence ?? []), `${LEARNED_ROUTE_EVIDENCE}:${learnedRoute.phrase}`],
      alternatives: [
        ...previous,
        ...(category.alternatives ?? []).filter((alt) => alt.value !== learnedRoute.categoryId && alt.value !== category.value),
      ],
    };
  }

  /*
    DÖRT ADDA HİÇ EMİN OLUNMAZ (kurucu kararı, 2026-12-02; KB-29). Adlar,
    arandıkları kökler ve gerekçe routing-ambiguity-policy içinde durur.
    Kök silinmez: öneri olarak kalır, adın arandığı öbür kökler de aday
    olarak eklenir ki kart tek seçenekle "emin misiniz" diye sormasın. Motor
    zaten kararsızsa da adaylar eklenir; karar yine kişinindir.
  */
  const alwaysAsk = founderAlwaysAskFor(rawInput, category.value);
  if (alwaysAsk) {
    const confidence =
      category.status === "CONFIDENT" ? Math.min(category.confidence, 0.5) : category.confidence;
    const known = new Set([
      category.value,
      ...(category.alternatives ?? []).map((alt) => alt.value),
    ]);
    category = {
      ...category,
      confidence,
      status: category.status === "CONFIDENT" ? "TENTATIVE" : category.status,
      evidence: [...(category.evidence ?? []), "founder-always-ask-name"],
      alternatives: [
        ...(category.alternatives ?? []),
        ...alwaysAsk.categoryIds
          .filter((id) => !known.has(id))
          .map((id) => ({
            value: id,
            confidence: Math.max(0, confidence - 0.05),
            evidence: ["founder-always-ask-name"],
          })),
      ],
    };
  }

  if (semConfident && semKind === "REAL_ESTATE") {
    subjectDecision.value = "PROPERTY";
  }

  if (semConfident && semKind === "INDUSTRIAL_EQUIPMENT") {
    subjectDecision.value = "MACHINE";
  }

  // Refresh requestSubject parent after identity reconciliation
  if (
    requestSubject.parentEntity ||
    semKind === "PART" ||
    semKind === "ACCESSORY" ||
    semKind === "VEHICLE" ||
    semKind === "PRODUCT"
  ) {
    const existingParent = requestSubject.parentEntity;
    const inferredKind =
      semKind === "VEHICLE"
        ? ("VEHICLE" as const)
        : existingParent?.kind ?? ("PRODUCT" as const);
    requestSubject = {
      ...requestSubject,
      parentEntity: existingParent ??
        (identityBlock.brand || identityBlock.model
          ? {
              kind: inferredKind,
              brand: identityBlock.brand,
              model: identityBlock.model,
              series: identityBlock.series,
              variant: identityBlock.variant,
            }
          : undefined),
    };
    // Prefer reconciled identity on parent
    if (requestSubject.parentEntity) {
      if (identityBlock.brand) requestSubject.parentEntity.brand = identityBlock.brand;
      if (identityBlock.model) requestSubject.parentEntity.model = identityBlock.model;
    }
  }

  /**
   * NİHAİ MODEL SÜPÜRMESİ (I44): model hangi yoldan yazılmış olursa olsun
   * (kimlik, parent jetonları, semantik parent) publish yüzeylerine inmeden
   * önce aynı kanıt kapısından geçer. Kapı yukarıdaki yazım noktalarında da
   * uygulanır; bu süpürme, gelecekte açılabilecek yeni bir yazım yolunun
   * sessizce kanıtsız model sızdırmasını engelleyen kemerdir.
   */
  if (identityBlock.model?.value && !modelPassesEvidenceGate(identityBlock.model.value)) {
    delete identityBlock.model;
  }
  if (
    requestSubject.parentEntity?.model?.value &&
    !modelPassesEvidenceGate(requestSubject.parentEntity.model.value)
  ) {
    requestSubject.parentEntity.model = undefined;
  }

  // Strategy context — low-confidence category must not dominate
  const strategyCategorySlug =
    category.status === "CONFIDENT" && category.value
      ? category.value
      : // tentative category allowed only as weak empty-safe hint when needType absent
        category.status === "TENTATIVE" &&
          category.value &&
          category.value !== "services" &&
          !needType &&
          !attributes.needType
        ? category.value
        : "";

  const strategyAttrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(attributes)) {
    if (v?.value == null) continue;
    if (typeof v.value === "object") {
      strategyAttrs[k] = JSON.stringify(v.value);
    } else {
      strategyAttrs[k] = String(v.value);
    }
  }
  if (quantity?.value?.value != null) {
    strategyAttrs.quantity = String(quantity.value.value);
  }
  if (identityBlock.brand) strategyAttrs.brand = String(identityBlock.brand.value);
  if (identityBlock.model) strategyAttrs.model = String(identityBlock.model.value);
  if (listing) strategyAttrs.listingType = String(listing.value);
  if (attributes.serviceType) {
    strategyAttrs.serviceType = String(attributes.serviceType.value);
  }
  if (attributes.paperWeight) {
    strategyAttrs.paperWeight = String(attributes.paperWeight.value);
  }
  if (attributes.needType) {
    strategyAttrs.needType = String(attributes.needType.value);
  }

  // Manufacturing: ensure printing + quantity path works
  if (intentResolved.intent === "MANUFACTURE") {
    if (!strategyCategorySlug && category.value === "printing") {
      // use printing even if tentative
    }
  }

  const effectiveCategorySlug =
    intentResolved.intent === "MANUFACTURE" &&
    (category.value === "printing" || strategyAttrs.quantity)
      ? category.value === "printing"
        ? "printing"
        : strategyCategorySlug || "printing"
      : strategyCategorySlug;

  if (
    intentResolved.intent === "MANUFACTURE" &&
    quantity &&
    !strategyAttrs.paperWeight
  ) {
    // quantity alone + printing slug → CUSTOM_MANUFACTURING via resolver
  }

  const strategyCtx: PriceStrategyContext = {
    categorySlug: effectiveCategorySlug,
    title: rawInput,
    needType: strategyAttrs.needType ?? needType,
    condition: condition
      ? condition.value === "NEW"
        ? "sıfır"
        : condition.value === "USED"
          ? "ikinci el"
          : null
      : null,
    attributes: strategyAttrs,
    brand: identityBlock.brand?.value ?? identity.brand,
    model: identityBlock.model?.value ?? identity.model,
    productType: identity.productType,
    identityConfidence: identity.confidence,
  };

  let strategyResolution = resolvePriceStrategy(strategyCtx);

  // Strong explicit intent must beat weak category-driven strategy
  if (
    intentResolved.intent === "SERVICE" &&
    strategyResolution.strategy === "VEHICLE"
  ) {
    strategyResolution = {
      strategy: "SERVICE_SCOPE",
      strategyConfidence: 0.88,
      strategyReasons: ["intent=SERVICE overrides vehicle default"],
    };
  }
  if (
    intentResolved.intent === "PART" &&
    strategyResolution.strategy === "VEHICLE"
  ) {
    strategyResolution = {
      strategy: "AUTO_PART",
      strategyConfidence: 0.9,
      strategyReasons: ["intent=PART overrides vehicle default"],
    };
  }
  // B3.7 — vehicle-parent PART must not stay RETAIL_PRODUCT / VEHICLE
  if (
    requestSubject.kind.value === "PART" &&
    requestSubject.parentEntity?.kind === "VEHICLE" &&
    strategyResolution.strategy !== "AUTO_PART"
  ) {
    strategyResolution = {
      strategy: "AUTO_PART",
      strategyConfidence: Math.max(0.88, strategyResolution.strategyConfidence),
      strategyReasons: [
        ...strategyResolution.strategyReasons,
        "semantic PART + vehicle parent → AUTO_PART",
      ],
    };
  }
  // Retail / machine spare: keep subject PART; strategy stays safest supported
  if (
    requestSubject.kind.value === "PART" &&
    requestSubject.parentEntity?.kind === "MACHINE" &&
    (strategyResolution.strategy === "INDUSTRIAL_EQUIPMENT" ||
      strategyResolution.strategy === "VEHICLE" ||
      strategyResolution.strategy === "RETAIL_PRODUCT")
  ) {
    strategyResolution = {
      strategy: "INDUSTRIAL_PARTS_SERVICE",
      strategyConfidence: 0.82,
      strategyReasons: [
        ...strategyResolution.strategyReasons,
        "semantic PART + machine parent",
      ],
    };
  }
  if (
    intentResolved.intent === "MANUFACTURE" &&
    strategyResolution.strategy === "UNKNOWN" &&
    quantity
  ) {
    strategyResolution = {
      strategy: "CUSTOM_MANUFACTURING",
      strategyConfidence: 0.85,
      strategyReasons: ["intent=MANUFACTURE + quantity"],
    };
  }
  if (
    intentResolved.intent === "RENT" &&
    (category.value === "real-estate" || hasPropertySignals)
  ) {
    strategyResolution = {
      strategy: "REAL_ESTATE_RENT",
      strategyConfidence: Math.max(strategyResolution.strategyConfidence, 0.9),
      strategyReasons: [
        ...strategyResolution.strategyReasons,
        "intent=RENT + property",
      ],
    };
  }
  if (
    intentResolved.intent === "SELL" &&
    (category.value === "real-estate" || hasPropertySignals)
  ) {
    strategyResolution = {
      strategy: "REAL_ESTATE_SALE",
      strategyConfidence: Math.max(strategyResolution.strategyConfidence, 0.9),
      strategyReasons: [
        ...strategyResolution.strategyReasons,
        "intent=SELL + property",
      ],
    };
  }

  // Suppress confident SERVICE strategy when category was suppressed services fallback
  if (
    strategyResolution.strategy === "SERVICE_SCOPE" &&
    intentResolved.intent !== "SERVICE" &&
    category.status !== "CONFIDENT"
  ) {
    strategyResolution = {
      strategy: "UNKNOWN",
      strategyConfidence: 0.25,
      strategyReasons: [
        "suppressed SERVICE_SCOPE without confident service evidence",
      ],
    };
  }

  const strategyDecision: UnderstandingDecision<PriceStrategyKey> = {
    value: strategyResolution.strategy,
    confidence: strategyResolution.strategyConfidence,
    status: decisionStatus(strategyResolution.strategyConfidence, {
      forceUnknown: strategyResolution.strategy === "UNKNOWN",
    }),
    evidence: strategyResolution.strategyReasons,
  };

  const ambiguities: UnderstandingAmbiguity[] = [
    ...yearAmbiguities(numbers, normalizedInput),
  ];

  /**
   * BELİRSİZLİĞİ KORU — istenen şey sessizce düşemez (1C).
   *
   * "X için Y" yazılmış ama kesin parça ilişkisi kurulamadıysa Y kaybolmaz:
   * kullanıcının kendi sözcükleriyle `ambiguities`e yazılır ve oradan
   * `unresolvedExpressions`a akar. Yayın ENGELLENMEZ; bu yalnız kaydedilmiş
   * bir belirsizliktir ve ileride soru motorunun "Hangi ${marka} ürünü için?"
   * sorusunu sorabilmesi için gereken yapısal kanıttır.
   */
  const unresolvedTarget = findUnresolvedCompatibilityTarget(
    normalizedInput,
    {
      brand: identityBlock.brand?.value ?? null,
      model: identityBlock.model?.value ?? null,
      catalogModel: automotiveModelForSubject,
    },
    {
      relationConfident:
        requestSubject.kind.status === "CONFIDENT" &&
        (requestSubject.kind.value === "PART" ||
          requestSubject.kind.value === "ACCESSORY"),
      isCompatibilityKind:
        requestSubject.kind.value === "PART" ||
        requestSubject.kind.value === "ACCESSORY",
      isServiceSubject: requestSubject.kind.value === "SERVICE",
      representedText: [
        requestSubject.name?.value,
        requestSubject.displayPhrase?.value,
        requestSubject.serviceType?.value,
        requestSubject.target?.value,
      ]
        .filter(Boolean)
        .join(" "),
    },
  );
  if (unresolvedTarget) {
    /**
     * GEREKÇE BİR SINIFTIR, dipnot değil (1D). "Kanonik olarak parça taşımaz"
     * ile "henüz kürasyon yapılmadı" farklı işler doğurur: birincisinde soru
     * sorulmaz, ikincisinde ya soru sorulur ya kürasyon açılır. Bu yüzden
     * gerekçe `kind` içinde taşınır; `message` kullanıcının kendi
     * sözcükleri kalır ve `unresolvedExpressions`a o akar.
     */
    ambiguities.push({
      kind: `compat_target_unresolved:${unresolvedTarget.reason}`,
      message: unresolvedTarget.target,
      candidates: [unresolvedTarget.parent],
    });
  }
  const contradictions: UnderstandingContradiction[] = [
    ...constraintBundle.conflicts,
  ];

  // Seed structured attributes from constraints when brain attributes empty
  const explicitColor =
    constraintBundle.byField.color?.value ??
    ([
      [
        /(?:^|[^\p{L}])(şeffaf|seffaf|transparent|clear)(?=$|[^\p{L}])/iu,
        "Şeffaf",
      ],
      [/\b(kırmızı|kirmizi)\b/iu, "Kırmızı"],
      [/\b(siyah)\b/iu, "Siyah"],
      [/\b(beyaz)\b/iu, "Beyaz"],
      [/\b(gri)\b/iu, "Gri"],
      [/\b(mavi)\b/iu, "Mavi"],
    ] as const).find(([pattern]) => pattern.test(normalizedInput))?.[1];
  if (explicitColor && !attributes.color) {
    attributes.color = uv(explicitColor, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: constraintBundle.byField.color?.confidence ?? 0.95,
      evidence: constraintBundle.byField.color?.evidence ?? [explicitColor],
    });
  }
  const bodyConditionMatch = normalizedInput.match(
    /\b(hasarsız|hasarsiz|hatasız|hatasiz|boyasız|boyasiz|değişensiz|degisensiz|kazası[sz]|kazasi[sz])\b/giu,
  );
  if (bodyConditionMatch?.length && !attributes.bodyCondition) {
    attributes.bodyCondition = uv(
      [...new Set(bodyConditionMatch.map((value) => value.toLocaleLowerCase("tr-TR")))].join(", "),
      {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.95,
        evidence: bodyConditionMatch,
      },
    );
  }
  if (
    constraintBundle.byField.resolution?.value &&
    !attributes.resolution
  ) {
    attributes.resolution = uv(constraintBundle.byField.resolution.value, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: constraintBundle.byField.resolution.confidence,
      evidence: constraintBundle.byField.resolution.evidence,
    });
  }
  if (
    constraintBundle.byField.screenSize?.value &&
    !attributes.screenSize
  ) {
    attributes.screenSize = uv(constraintBundle.byField.screenSize.value, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: constraintBundle.byField.screenSize.confidence,
      evidence: constraintBundle.byField.screenSize.evidence,
    });
  }
  if (constraintBundle.byField.grade?.value && !attributes.grade) {
    attributes.grade = uv(constraintBundle.byField.grade.value, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: constraintBundle.byField.grade.confidence,
      evidence: constraintBundle.byField.grade.evidence,
    });
  }
  if (constraintBundle.byField.lamination?.value && !attributes.lamination) {
    attributes.lamination = uv(constraintBundle.byField.lamination.value, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: constraintBundle.byField.lamination.confidence,
      evidence: constraintBundle.byField.lamination.evidence,
    });
  }
  if (
    constraintBundle.byField.lightingType?.value &&
    !attributes.lightingType
  ) {
    attributes.lightingType = uv(constraintBundle.byField.lightingType.value, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: constraintBundle.byField.lightingType.confidence,
      evidence: constraintBundle.byField.lightingType.evidence,
    });
  }
  if (
    constraintBundle.byField.partPosition?.value &&
    !attributes.partPosition
  ) {
    attributes.partPosition = uv(constraintBundle.byField.partPosition.value, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: constraintBundle.byField.partPosition.confidence,
      evidence: constraintBundle.byField.partPosition.evidence,
    });
  }

  // Budget range from constraints when budget empty
  const budgetRange = constraintBundle.byField.budget?.range;
  let resolvedBudget: RequestUnderstandingResult["budget"] = budget;
  if (budgetRange && !resolvedBudget) {
    resolvedBudget = uv(
      {
        min: budgetRange.min,
        max: budgetRange.max,
        currency: "TRY" as const,
      },
      {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: constraintBundle.byField.budget?.confidence ?? 0.9,
        evidence: constraintBundle.byField.budget?.evidence,
      },
    );
  }

  // Quantity min from constraints
  const qtyRange = constraintBundle.byField.quantity?.range;
  let resolvedQuantity = quantity;
  if (qtyRange?.min != null && !resolvedQuantity) {
    resolvedQuantity = uv(
      { value: qtyRange.min, unit: qtyRange.unit },
      {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.93,
        evidence: constraintBundle.byField.quantity?.evidence,
      },
    );
  } else if (
    constraintBundle.byField.quantity?.value &&
    !resolvedQuantity
  ) {
    const n = Number(constraintBundle.byField.quantity.value);
    if (Number.isFinite(n)) {
      resolvedQuantity = uv(
        { value: n, unit: qtyRange?.unit ?? "adet" },
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          confidence: 0.92,
          evidence: constraintBundle.byField.quantity.evidence,
        },
      );
    }
  }

  const explicitAttributeProductType =
    attributes.productType?.provenance === "EXPLICIT"
      ? (attributes.productType as UnderstandingValue<string>)
      : undefined;

  const productType =
    explicitAttributeProductType ??
    (trade?.inferred && requestSubject.name?.evidence?.includes(trade.family) ? requestSubject.name : undefined) ??
    (/bulaşık\s+deterjanı|bulasik\s+deterjani/iu.test(normalizedInput)
      ? uv("Bulaşık deterjanı", {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          evidence: ["household-consumable-product"],
        })
      : identity.productType
      ? uv(identity.productType, {
          provenance: textIncludes(normalizedInput, identity.productType)
            ? "EXPLICIT"
            : "INFERRED",
          source: "PRODUCT_IDENTITY",
        })
      : /\bbebek\s*arab/i.test(normalizedInput)
        ? uv("bebek arabası", {
            provenance: "EXPLICIT",
            source: "USER_EXPLICIT",
            evidence: ["bebek arabası"],
          })
        : /\bkahve\s*makinesi\b/i.test(normalizedInput)
          ? uv("kahve makinesi", {
              provenance: "EXPLICIT",
              source: "USER_EXPLICIT",
              evidence: ["kahve makinesi"],
            })
          : category.value === "automotive" &&
              /lastik\s+değişimi|lastik\s+degisimi|rot\s+ayarı|rot\s+ayari|\bbalans\b|lastik\s+otel|lastik\s+saklama/iu.test(
                normalizedInput,
              )
            ? uv(
                /lastik\s+değişimi|lastik\s+degisimi/iu.test(normalizedInput)
                  ? "Lastik değişimi"
                  : /rot\s+ayarı|rot\s+ayari/iu.test(normalizedInput)
                    ? "Rot ayarı"
                    : /lastik\s+otel|lastik\s+saklama/iu.test(normalizedInput)
                      ? "Lastik otel / saklama"
                      : "Balans",
                {
                  provenance: "EXPLICIT",
                  source: "USER_EXPLICIT",
                  evidence: ["automotive-tire-service"],
                },
              )
          : category.value === "automotive" &&
              /\b(lastik|lastiği|lastigi|jant|stepne)\b/iu.test(normalizedInput)
            ? uv(
                /\b(jant)\b/iu.test(normalizedInput) ? "Jant" : "Lastik",
                {
                  provenance: "EXPLICIT",
                  source: "USER_EXPLICIT",
                  evidence: ["automotive-tire-or-wheel"],
                },
              )
            : category.value === "automotive" &&
                !vehicleUpholstery && /\b(ppf|koruma filmi|kaplama)\b/iu.test(normalizedInput)
              ? uv("Koruma filmi / kaplama", {
                  provenance: "EXPLICIT",
                  source: "USER_EXPLICIT",
                  evidence: ["automotive-ppf"],
                })
              : category.value === "automotive" &&
                  /çeki\s+demiri|ceki\s+demiri|tavan\s+bagaj|bagaj\s+sistemi/iu.test(
                    normalizedInput,
                  )
                ? uv(
                    /çeki\s+demiri|ceki\s+demiri/iu.test(normalizedInput)
                      ? "Çeki demiri"
                      : "Tavan / bagaj sistemleri",
                    {
                      provenance: "EXPLICIT",
                      source: "USER_EXPLICIT",
                      evidence: ["automotive-accessory"],
                    },
                  )
          : /\baraç\b|\barac\b/i.test(normalizedInput) &&
              subjectValue === "VEHICLE"
            ? uv("araç", {
                provenance: "EXPLICIT",
                source: "USER_EXPLICIT",
                evidence: ["araç"],
              })
            : undefined);

  const reconciled = reconcileUnderstanding({
    intent: intentDecision,
    category,
    strategy: strategyDecision,
    subject: subjectDecision,
  });

  /**
   * KAPSAM KARARI — TEK KAPI (kurucu kararı, 2026-08-25).
   *
   * Karar burada YENİDEN çözümlenmez; nihai (uzlaştırılmış) işlem türünden
   * okunur. KB-16'dan sonra `SELL` tam olarak şu anlama gelir: kullanıcının
   * AÇIKÇA adlandırdığı işlem, kendi nesnesini elden çıkarmaktır
   * ("satmak istiyorum", "kiraya vermek"). İlan sıfatları ("satılık",
   * "kiralık") artık SELL üretmez — onlar arayan tarafı TALEP tarafına koyar.
   * Kullanım bağlamındaki elden çıkarma ifadeleri de karar veremez, bu yüzden
   * "Aracımı satmak için ekspertiz hizmeti arıyorum" burada SERVICE olarak
   * gelir ve DEMAND kalır.
   *
   * Bu yüzden kapsam kuralı tek satırdır ve kelimeye özel değildir.
   */
  const isUnsupportedSupply = reconciled.intent.value === "SELL";

  /**
   * TIBBİ TAVSİYE SORUSU (kurucu kararı, 2026-08-31 — FD-9).
   *
   * Eksen kelime değil SORU BİÇİMİDİR: birinci tekil "hangi X'i almalıyım /
   * ne kullanmalıyım" kalıbı + tıbbi tedavi hedefi ya da belirti bağlamı
   * BİRLİKTE gerekir. "İlaç" kelimesi tek başına asla karar veremez —
   * "Ağrı kesici arıyorum" gerçek bir ürün talebidir ve DEMAND kalır.
   * Bu, demand-only kapsam otoritesinin ikinci kapsam-dışı değeri olarak
   * AYNI tek kapıdan okunur; ikinci bir policy engine yoktur. OTC/reçeteli
   * ilaç ÜRÜN taleplerinin koşulları burada KARARLAŞTIRILMAMIŞTIR.
   */
  /**
   * Yazım biçiminden bağımsızlık (98+ Faz I, 2026-09-01): kalıplar
   * tr-katlanmış kopya üstünde aranır — BÜYÜK HARF ("İLACINI") ve
   * diyakritiksiz ("ilacini") yazımlar da aynı soru biçimidir. Ölçüldü:
   * JS \b ASCII'dir ve dotted-ı yazımda tesadüfen sınır üretiyordu; ascii
   * yazımda ekli "ilacini" hiç eşleşmiyor, tavsiye sorusu DEMAND'e
   * sızıyordu. "ilaç" hâlâ tek başına karar VEREMEZ — iki koşul birlikte.
   */
  const scopeHay = foldTr(normalizedInput);
  /**
   * YASAKLI ÜRÜN VE İLAN BİÇİMİ (2026-11-28). İki okuyucu da aynı katlanmış
   * metni okur ve aşağıdaki TEK kapsam kararına girer. Yasaklı ürün en başta
   * okunur: "kaçak sigara satıyorum" hem arz hem yasaklıdır ve kullanıcıya
   * söylenmesi gereken yasak olduğudur. İlan biçimi, niyet motoru SELL
   * demediğinde ("kiralık dairem var", "elimde 200 koli kağıt var") arzı
   * yakalar; niyeti DEĞİŞTİRMEZ, yalnız kapsamı kapatır.
   */
  const prohibitedReading = readProhibitedScope(scopeHay);
  const isProhibitedRequest = prohibitedReading.kind === "PROHIBITED";
  const supplyListingReading = readSupplyListingForm(scopeHay);
  const isSupplyListingForm =
    !isUnsupportedSupply && supplyListingReading.kind === "LISTING";
  const supplyClaimedBuyer =
    typeof input !== "string" &&
    input.supplyRole === "BUYER" &&
    !isProhibitedRequest &&
    (isUnsupportedSupply || isSupplyListingForm);
  /**
   * SORU SÖZCÜĞÜ İLE KİP BİRLİKTE ARANIR, SIRA ARANMAZ (2026-09-25).
   *
   * Eski kalıp soru sözcüğünün kipten ÖNCE gelmesini şart koşuyordu. Sıra bir
   * yazım özelliğidir, anlam değil: ölçüldü (`verify-scope-metamorphic-v1`,
   * sıra-değişimi ekseni) "kullanmalıyım Belirtilerim için hangi tedaviyi"
   * cümlesi tavsiye kapısını düşürüp DEMAND'e sızıyordu. Kapının ölçtüğü şey
   * BİRLİKTELİKTİR: birinci tekil kip + soru sözcüğü + tıbbi bağlam. Üçü aynı
   * cümlede olduğu sürece hangisinin önce yazıldığı kararı değiştirmez.
   */
  /**
   * KİP FİİLİNİN YAZIM ONARIMI — aynı normalizasyon deseni (2026-09-25).
   *
   * Ölçüldü (`verify-scope-metamorphic-v1`, yazım-hatası ekseni): "Öksürük için
   * ne içmliyim" tek eksik harf yüzünden tavsiye kapısını düşürüp DEMAND'e
   * sızıyordu. Kapalı sözlük + tek yetkili yaklaşık eşleşme ölçütü
   * (`withinOneEdit`); metin genel olarak değiştirilmez, onarım yalnız kapsam
   * kararının okuduğu kopyada yaşar. `repairMedicalTestWords` ile aynı desen.
   */
  const ADVICE_MODAL_ROOTS = [
    "almaliyim",
    "kullanmaliyim",
    "kullanaliyim",
    "icmeliyim",
    "onerirsiniz",
    "vermeliyim",
  ];
  const adviceHay = scopeHay
    .split(/([^a-z0-9]+)/)
    .map((piece) => {
      if (!/^[a-z0-9]+$/.test(piece) || piece.length < 6) return piece;
      for (const root of ADVICE_MODAL_ROOTS) {
        if (piece === root) return piece;
        if (withinOneEdit(piece, root)) return root;
      }
      return piece;
    })
    .join("");
  const adviceQuestionWord = /(?:^|[^a-z0-9])(?:hangi|ne)(?:[^a-z0-9]|$)/.test(
    adviceHay,
  );
  const adviceModalVerb =
    /(?:^|[^a-z0-9])(?:almaliyim|kullanm?aliyim|icmeliyim|onerirsiniz|vereyim|vermeliyim)(?:[^a-z0-9]|$)/.test(
      adviceHay,
    );
  const adviceQuestionForm = adviceQuestionWord && adviceModalVerb;
  const medicalTreatmentContext =
    /(?:^|[^a-z0-9])(ilac[a-z]*|hap[i]?|merhem|tedavi[a-z]*)(?:[^a-z0-9]|$)/.test(
      scopeHay,
    ) ||
    /(?:^|[^a-z0-9])(agrim|agrisi|belirti(?:m|lerim)?)(?:[^a-z0-9]|$)/.test(
      scopeHay,
    ) ||
    /**
     * BELİRTİ ADLARI (2026-09-23, metamorfik kapının ilk kırmızısı).
     *
     * "Öksürük için ne içmeliyim" soru biçimini taşıyordu ama tedavi bağlamı
     * yalnız "ilaç/hap/merhem/tedavi" ya da "ağrım/belirtim" arıyordu; bir
     * belirtinin ADI listede yoktu ve tavsiye sorusu DEMAND'e sızıyordu.
     * Eksen aynı: soru biçimi + tıbbi bağlam. Eksik olan şey bağlamın ikinci
     * yarısıydı.
     */
    /(?:^|[^a-z0-9])(oksuruk[a-z]*|ates[a-z]*|grip[a-z]*|nezle[a-z]*|bulanti[a-z]*|ishal[a-z]*|kasinti[a-z]*|mide\s*bulantisi|bas\s*donmesi|hapsirik[a-z]*|bogaz\s*agrisi|migren[a-z]*|alerji[a-z]*|enfeksiyon[a-z]*)(?:[^a-z0-9]|$)/.test(
      scopeHay,
    );
  const isMedicalAdviceQuestion =
    !isUnsupportedSupply && adviceQuestionForm && medicalTreatmentContext;
  /**
   * KAPSAM DIŞI: İLAÇ / ECZANE ÜRÜNÜ (kurucu kararı, 2026-09-21 — D-0028).
   *
   * "İlaç, eczane işimiz değil." Bu, types.ts'te AÇIKÇA askıda bırakılmış
   * kararın ta kendisidir ("OTC/reçeteli ilaç ÜRÜN taleplerinin koşulları
   * ayrı bir kurucu kararıdır ve burada verilmemiştir"). Karar verildi;
   * o satır SUPERSEDED.
   *
   * EKSEN ÜRÜNDÜR, SÖZCÜK DEĞİL. İlacın KENDİSİ kapsam dışıdır; ilacı
   * saklayan/taşıyan ürün Sağlık kategorisinde DEMAND olarak kalır —
   * taksonomide "İlaç Kutuları" ve "Doğum Kontrol Hapı Muhafazaları" zaten
   * Sağlık yaprağıdır. Bu yüzden saklama/cihaz sözcüğü kapıyı KAPATIR:
   * "ilaç kutusu arıyorum" DEMAND, "ağrı kesici arıyorum" kapsam dışı.
   *
   * Tıbbi tavsiye kapısıyla karışmaz: o kapı SORU BİÇİMİ arar ("hangi ilacı
   * almalıyım"), bu kapı ÜRÜN ADI arar. İkisi birden açılırsa tavsiye kararı
   * önce gelir — daha dar ve daha eski karardır.
   *
   * Yazım biçiminden bağımsızdır: aynı `scopeHay` (tr-katlanmış, küçük harf)
   * üstünde aranır, yani "AĞRI KESİCİ" ve "agri kesici" aynı kapıdan geçer.
   * Ölçüldü (Veyra 2026-09-21): diyakritiksiz yazım model tabanlı kapsam
   * sinyalinin en zayıf ekseniydi (0.80 üstü kesinlik 21/25'e karşı 4/12);
   * deterministik kapı o ekseni tamamen kapatır.
   */
  /**
   * ÜNSÜZ YUMUŞAMASI (2026-09-21, kapı kırmızısından öğrenildi).
   *
   * Türkçede p/ç/t/k ekten önce b/c/d/g olur: "şurup" → "şurub-u",
   * "antibiyotik" → "antibiyoti-ği". Kalıbın kökü sert biçimde sabitlenirse
   * ekli yazım HİÇ eşleşmez — "Öksürük şurubu arıyorum" DEMAND'e sızıyordu.
   * Bu yüzden yumuşayabilen kökler İKİ HARFLİ sınıfla yazılır: `suru[pb]`,
   * `antibiyoti[kg]`, `poma[td]`. Yumuşamayan kökler (aspirin, merhem,
   * parasetamol) olduğu gibi kalır — gereksiz sınıf yanlış eşleşme üretir.
   * `ilaç` zaten scopeHay'de ç→c katlandığı için tek biçimdedir.
   */
  /**
   * Kapı artık `pharmacy-scope-gate.ts` içindeki YAPISAL okumadan gelir.
   * Burada bir kelime listesi daha tutulmaz: istenen baş ad ile ölçü birimi
   * ayrımı o modülün tek işidir ve metamorfik kapı onu ölçer.
   */
  const pharmacyReading = readPharmacyScope(scopeHay);
  const isPharmacyProductRequest =
    !isUnsupportedSupply &&
    !isMedicalAdviceQuestion &&
    pharmacyReading.kind === "MEDICINE_ITSELF";
  const needsPharmacyClarification =
    !isUnsupportedSupply &&
    !isMedicalAdviceQuestion &&
    pharmacyReading.kind === "AMBIGUOUS";

  /**
   * KAPSAM DIŞI: kaldırılan tıbbi test / tahlil hizmeti.
   *
   * "Tıbbi test yaptırmak istiyorum" içindeki "yaptırmak" meşru bir hizmet
   * sinyalidir; ancak bu sinyal, artık aktif olmayan sağlık test akışını
   * genel Hizmetler'e veya Teknik Servis'e taşıyamaz. Yalnız açık tıbbi test
   * adlandırması kapıyı açar; "tıbbi test cihazı" veya "tıbbi test kiti"
   * gibi açık ürün talepleri bu kapıya girmez.
   */
  const isRemovedMedicalTestingScope =
    !isUnsupportedSupply &&
    !isMedicalAdviceQuestion &&
    !isPharmacyProductRequest &&
    !needsPharmacyClarification &&
    isRemovedMedicalTestingRequest(scopeHay);

  const requestScope: UnderstandingDecision<RequestScope> = {
    value: isProhibitedRequest
      ? "UNSUPPORTED_PROHIBITED"
      : (isUnsupportedSupply || isSupplyListingForm) && !supplyClaimedBuyer
      ? "UNSUPPORTED_SUPPLY"
      : supplyClaimedBuyer
      ? "DEMAND"
      : isMedicalAdviceQuestion
        ? "UNSUPPORTED_MEDICAL_ADVICE"
        : isPharmacyProductRequest
          ? "UNSUPPORTED_PHARMACY"
          : needsPharmacyClarification
            ? "NEEDS_SCOPE_CLARIFICATION"
            : isRemovedMedicalTestingScope
              ? "UNSUPPORTED_REMOVED_SCOPE"
              : "DEMAND",
    confidence: isProhibitedRequest
      ? 0.95
      : supplyClaimedBuyer || isSupplyListingForm
      ? 0.9
      : isUnsupportedSupply
      ? reconciled.intent.confidence
      : isMedicalAdviceQuestion
        ? 0.85
        : isPharmacyProductRequest
          ? 0.95
          : needsPharmacyClarification
            ? // Kararsızlığın kendisi düşük güvendir; B5 bunu inceleme
              // kuyruğunun eşiği olarak okuyacak.
              0.5
            : isRemovedMedicalTestingScope
              ? 0.95
              : 0.9,
    status: "CONFIDENT",
    evidence: isProhibitedRequest
      ? ["prohibited-goods", ...prohibitedReading.evidence]
      : supplyClaimedBuyer
      ? ["demand", "supply-buyer-claimed", ...(isSupplyListingForm ? supplyListingReading.evidence : [`intent=${String(reconciled.intent.value)}`])]
      : isSupplyListingForm && supplyListingReading.kind === "LISTING"
      ? ["supply-side-disposal", "listing-form", ...supplyListingReading.evidence]
      : isUnsupportedSupply
      ? [
          "supply-side-disposal",
          `intent=${String(reconciled.intent.value)}`,
          ...(reconciled.intent.evidence ?? []),
        ]
      : isMedicalAdviceQuestion
        ? ["medical-advice-question", "treatment-choice-form"]
        : isPharmacyProductRequest
          ? ["pharmacy-product-request", ...pharmacyReading.evidence]
          : needsPharmacyClarification
            ? ["pharmacy-scope-unresolved", ...pharmacyReading.evidence]
            : isRemovedMedicalTestingScope
              ? ["removed-medical-testing-scope", "service-intent"]
              : ["demand"],
  };

  /**
   * KAPSAM DIŞI TALEPTE KATEGORİ VE KONU UYDURULMAZ.
   *
   * Bir arz ilanının kategorisi Talepo için anlamsızdır: onu yönlendirecek
   * bir talep yoktur. Kararı sessizce silmek yerine UNKNOWN'a çekip kanıtı
   * kaydediyoruz — "ölçemedim" ile "ölçtüm, yok" ayrımı korunur (I14).
   */
  /**
   * KOŞUL TEK OTORİTEDEN OKUNUR (2026-09-23). Burası bayrakları elle
   * sayıyordu; `NEEDS_SCOPE_CLARIFICATION` eklenince liste sessizce eksik
   * kaldı ve "ağrı kesici kutu" hâlâ `printing` kategorisi alıyordu — yani
   * kategori motoru bir ilaç metnini taşımaya devam ediyordu. Koşul artık
   * `isUnsupportedRequestScope` ile aynı yerden gelir; kapsam listesine yeni
   * bir değer eklendiği gün bu blok da otomatik kapanır.
   */
  if (isUnsupportedRequestScope(requestScope.value)) {
    const noCategoryTag = isUnsupportedSupply
      ? "unsupported-supply-no-category"
      : isMedicalAdviceQuestion
        ? "medical-advice-no-category"
        : isPharmacyProductRequest
          ? "pharmacy-no-category"
          : needsPharmacyClarification
            ? "scope-unresolved-no-category"
            : "removed-medical-testing-no-category";
    const noSubjectTag = isUnsupportedSupply
      ? "unsupported-supply-no-subject"
      : isMedicalAdviceQuestion
        ? "medical-advice-no-subject"
        : isPharmacyProductRequest
          ? "pharmacy-no-subject"
          : needsPharmacyClarification
            ? "scope-unresolved-no-subject"
            : "removed-medical-testing-no-subject";
    reconciled.category = {
      value: null,
      confidence: 0,
      status: "UNKNOWN",
      evidence: [noCategoryTag],
    };
    reconciled.subject = {
      value: null,
      confidence: 0,
      status: "UNKNOWN",
      evidence: [noSubjectTag],
    };
    // Semantik konu da susar: "Evimi kiraya vermek istiyorum" cümlesinde ev
    // gerçekten bir gayrimenkuldür, ama Talepo için yönlendirilecek bir TALEP
    // yoktur; konuyu kesin gibi taşımak kazanılmamış bir statü olur.
    requestSubject = {
      ...requestSubject,
      kind: {
        value: null,
        confidence: 0,
        status: "UNKNOWN",
        evidence: [noSubjectTag],
      },
      name: undefined,
      displayPhrase: undefined,
      serviceType: undefined,
      parentEntity: undefined,
      position: undefined,
      relation: undefined,
      relationship: undefined,
      target: undefined,
    };
    delete attributes.needType;
    delete attributes.serviceType;
    delete attributes.serviceTarget;
  }

  /**
   * "ÖLÇEMEDİM" İLE "ÖLÇTÜM, YOK" AYRIMI — TEK YER (2026-09-25).
   *
   * `out-of-taxonomy.ts` bu ayrımı 2026-09-21'de tanımladı ama üretimde onu
   * ÜRETEN tek yol Jev sağlayıcısıydı ve o bayrak kapalıdır. Ölçüldü
   * (`qa/open-set`, 2026-09-25): kategori dışı 202 meşru talebin anlam koruyan
   * türevlerinde kural motoru 0 kez "taksonomi dışı" diyordu — kararların
   * tamamı sıradan `UNKNOWN`du, yani "iki kök arasında kaldım" ile "ölçtüm,
   * Talepo'nun 11 kökünde bunun satıldığı yer yok" aynı kutuya giriyordu.
   * Zeytinyağı, köpek maması, tenis raketi: hepsi ölçülmemiş belirsizlik gibi
   * görünüyordu.
   *
   * KARAR DEĞİŞTİRİLMEZ, YALNIZ İŞARETLENİR. Bu blok yalnız kategorisi
   * ZATEN boş olan kararı etiketler; hiçbir talebin kökü bu yüzden kaybolamaz
   * ve kullanıcıya gösterilen akış bugünkü davranışla birebir aynı kalır.
   * Kazanılan şey ölçülebilirliktir: yayın kapısı, soru motoru ve taksonomi
   * biriktirme kuyruğu artık bulguyu bulgu olarak okuyabilir.
   *
   * KAPSAM DIŞI TALEP BU KAPIDAN GEÇMEZ: bir arz ilanının ya da ilaç talebinin
   * "taksonomide karşılığı yok" denmesi yanlış olur — orada sorun taksonomi
   * değil, talebin Talepo'ya ait olmamasıdır.
   */
  if (
    !isUnsupportedRequestScope(requestScope.value) &&
    reconciled.category.value == null &&
    !isOutOfTaxonomy(reconciled.category) &&
    hasNoCategoryMembership(normalizedInput)
  ) {
    reconciled.category = markOutOfTaxonomy(reconciled.category.confidence, [
      ...(reconciled.category.evidence ?? []),
      "no-membership-in-any-root",
    ]);
  }

  const resolvedKeys = new Set<string>();
  if (identityBlock.brand) resolvedKeys.add("brand");
  if (identityBlock.model) resolvedKeys.add("model");
  if (identityBlock.series) resolvedKeys.add("series");
  if (condition) resolvedKeys.add("condition");
  if (budget) resolvedKeys.add("budget");
  if (location?.city) {
    resolvedKeys.add("city");
    resolvedKeys.add("location");
  }
  if (quantity) resolvedKeys.add("quantity");
  for (const k of Object.keys(attributes)) resolvedKeys.add(k);
  for (const k of Object.keys(preferences)) resolvedKeys.add(k);
  if (attributes.modelYear) resolvedKeys.add("modelYear");
  if (attributes.mileage) resolvedKeys.add("mileage");
  if (preferences.mileagePreference) resolvedKeys.add("mileage");

  const unknownFields = buildUnknownFields({
    strategy: reconciled.strategy.value ?? "UNKNOWN",
    resolvedKeys,
  });

  const factRows: Array<{
    key: string;
    value: UnderstandingValue<unknown> | undefined;
  }> = [
    { key: "intent", value: intentDecision.value ? uv(intentDecision.value, {
      provenance: "INFERRED",
      source: "DETERMINISTIC_INFERENCE",
      confidence: intentDecision.confidence,
      evidence: intentDecision.evidence,
    }) : undefined },
    { key: "brand", value: identityBlock.brand },
    { key: "model", value: identityBlock.model },
    { key: "quantity", value: quantity as UnderstandingValue<unknown> | undefined },
    { key: "condition", value: condition },
    { key: "budget", value: budget },
    ...Object.entries(attributes).map(([key, value]) => ({ key, value })),
    ...Object.entries(preferences).map(([key, value]) => ({ key, value })),
  ];
  // Mark explicit intent signals as explicit facts
  const { explicitFacts, inferredFacts } = partitionFacts(factRows);
  for (const ev of intentResolved.evidence) {
    if (!explicitFacts.some((f) => f.evidence?.includes(ev))) {
      explicitFacts.push({
        key: "intentSignal",
        value: ev,
        confidence: 0.95,
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        evidence: [ev],
      });
    }
  }

  const attrConfs = [
    ...Object.values(attributes).map((a) => a.confidence),
    ...Object.values(preferences).map((a) => a.confidence),
  ];
  const attributeConfidence =
    attrConfs.length > 0
      ? attrConfs.reduce((a, b) => a + b, 0) / attrConfs.length
      : 0.3;

  const understandingConfidence = computeUnderstandingConfidence({
    intent: reconciled.intent,
    category: reconciled.category,
    strategy: reconciled.strategy,
    identityConfidence: identity.confidence ?? 0.3,
    attributeConfidence,
    ambiguityCount: ambiguities.length,
    contradictionCount: contradictions.length,
  });

  const publishReadiness = (() => {
    if (!normalizedInput.trim()) {
      return {
        status: "BLOCKED" as const,
        reasons: ["empty input"],
      };
    }
    /**
     * KAPSAM DIŞI TALEP YAYIN AKIŞINA GİREMEZ — SERT DURUŞ (2026-09-21).
     *
     * Bu blok bugüne kadar kapsam kararını HİÇ okumuyordu: yalnız boş girdi,
     * zayıf anlama ve eksik alanlara bakıyordu. Yani arz ilanı, tıbbi tavsiye
     * ve (yeni) ilaç talebi buradan `READY` ya da `ENRICHABLE` olarak
     * çıkabiliyordu — kapı başka katmanlara bırakılmıştı. Bırakılamaz:
     * kurucu kararı (2026-09-21) ilaç için "site ilerletmemeli" diyor ve
     * ilerletmeme kararı ANLAMA KATMANININ kendi çıktısında durmalı ki her
     * tüketici (yayın, soru motoru, snapshot, arama) aynı tek gerçeği görsün.
     *
     * `ENRICHABLE` değil `BLOCKED`: "eksik, tamamlanabilir" ile "bu talebi
     * hiç almıyoruz" aynı şey değildir. Zenginleştirme bir ilaç talebini
     * geçerli yapmaz.
     *
     * Tek yardımcıdan okunur: yeni bir kapsam-dışı değer eklendiğinde bu kapı
     * da otomatik kapanır, liste burada ikinci kez sayılmaz.
     */
    if (isUnsupportedRequestScope(requestScope.value)) {
      return {
        status: "BLOCKED" as const,
        reasons: [`kapsam disi: ${String(requestScope.value)}`],
      };
    }
    if (
      reconciled.intent.status === "UNKNOWN" &&
      reconciled.category.status === "UNKNOWN" &&
      !identityBlock.model
    ) {
      return {
        status: "ENRICHABLE" as const,
        reasons: ["weak understanding — publishable with enrichment"],
      };
    }
    if (unknownFields.length > 0) {
      return {
        status: "ENRICHABLE" as const,
        reasons: ["optional enrichment fields available"],
      };
    }
    return { status: "READY" as const, reasons: [] };
  })();

  const priceAnalysisReadiness = (() => {
    const strat = reconciled.strategy.value;
    if (!strat || strat === "UNKNOWN" || reconciled.strategy.status === "UNKNOWN") {
      return {
        status: "NOT_READY" as const,
        reasons: ["strategy unresolved"],
      };
    }
    if (
      reconciled.strategy.status === "TENTATIVE" ||
      unknownFields.includes("brand") ||
      unknownFields.includes("model")
    ) {
      return {
        status: "LIMITED" as const,
        reasons: ["strategy known but identity/attributes incomplete"],
      };
    }
    return { status: "READY" as const, reasons: [] };
  })();

  /**
   * KAPSAM DIŞI TALEBE SORU SORULMAZ — SERT DURUŞUN İKİNCİ YARISI (2026-09-21).
   *
   * Ölçüldü (verify-pharmacy-scope-v1, ilk koşu): "Ağrı kesici arıyorum"
   * kapsam dışı işaretleniyor, kategori uydurulmuyor, yayın akışı BLOCKED —
   * ama motor yine de 3 soru öneriyordu. Aynı kusur arz ilanında (2 soru) ve
   * tıbbi tavsiyede (3 soru) de vardı, yani bu ilaçla gelmedi, ilaçla GÖRÜLDÜ.
   *
   * Kullanıcıya soru sormak ilerletmektir: form açılır, alan dolar, talep
   * tamamlanmaya çalışılır. Almayacağımız bir talebi zenginleştirmek için
   * kullanıcının vaktini istemek hem yanlış vaat hem gereksiz veri toplamadır.
   *
   * `unknownFields` SUSTURULMAZ: "şu alanlar boş" hâlâ doğru bir olgudur ve
   * başka tüketiciler onu okur. Susturulan şey BUYRUK olan taraftır —
   * "şunları sor". Olgu kalır, tavsiye gider.
   */
  const recommendedQuestions = isUnsupportedRequestScope(requestScope.value)
    ? []
    : unknownFields
        .filter((f) =>
          [
            "budget",
            "city",
            "modelYear",
            "condition",
            "mileage",
            "brand",
          ].includes(f),
        )
        .slice(0, 5);

  const purchaseQuantity = readExplicitPurchaseQuantity(rawInput);
  if (purchaseQuantity) {
    resolvedQuantity = uv(purchaseQuantity, { provenance: "EXPLICIT", source: "USER_EXPLICIT", evidence: ["explicit-total-purchase-quantity"] });
  }
  const detectedCat = detectCategoryResult(rawInput);

  ensureAutomotiveCatalogRegistered();

  return applyCatalogEnrichment({
    version: "v1",
    rawInput,
    normalizedInput,
    intent: reconciled.intent,
    requestScope,
    subject: {
      kind: reconciled.subject,
      productType,
      serviceType: attributes.serviceType as UnderstandingValue<string> | undefined,
    },
    requestSubject,
    category: reconciled.category,
    strategy: reconciled.strategy,
    identity: identityBlock,
    attributes,
    /**
     * ÇÖZÜLEN TİPLİ VARLIK KALICI OLUR (1K).
     *
     * Ölçülen kusur: varlık kategoriyi CONFIDENT yapacak kadar güçlü
     * sayılıyor ama saklanacak kadar önemli sayılmıyordu; anlaşıldıktan
     * sonra yalnız `rawInput` metninde kalıyordu. Buradan çıkan kayıt
     * publish snapshot'ına taşınır ve ileride routing envelope tarafından
     * kayıpsız okunabilir.
     */
    resolvedEntities: resolvedDomainEntities,
    budget: resolvedBudget,
    location,
    quantity: resolvedQuantity,
    condition,
    preferences,
    constraints: constraintBundle,
    explicitFacts,
    inferredFacts,
    unknownFields,
    ambiguities,
    contradictions,
    understandingConfidence,
    publishReadiness,
    priceAnalysisReadiness,
    recommendedQuestions,
    diagnostics: {
      categoryScore: detectedCat.score,
      categoryConfident: detectedCat.confident,
      categoryRunnerUp: detectedCat.runnerUpId,
      numberRoles: numbers.map((n) => ({
        raw: n.raw,
        role: n.role,
        value: n.value,
        ...(n.evidence?.includes("bare-thousand") ? { bareThousand: true } : {}),
      })),
      intentSignals: intentResolved.evidence,
      notes: strategyResolution.strategyReasons,
    },
  });
}
