import { locationDisplayFromUnderstanding } from "../request-understanding/activation-bridge";
import { statedQuantityText } from "./application-fields";
/**
 * Build CanonicalRequestState from understandRequest() + optional browse bag.
 * Does not re-parse intent/category — maps RU output into hybrid field semantics.
 */

import {
  seedFieldValuesFromUnderstanding,
  resolveSchemaCategory,
} from "@/lib/request-understanding/activation-bridge";
import { TECH_HARDWARE_SIGNAL, TECH_SOFTWARE_SIGNAL } from "@/lib/request-category-engine";
import type {
  RequestUnderstandingResult,
  UnderstandingSource,
} from "@/lib/request-understanding/types";
import { GENERIC_SUBJECT_PLACEHOLDER_RE } from "@/lib/request-understanding/types";
import { isVerifiedSource } from "@/lib/request-understanding/provenance";
import {
  findTaxonomyTypeUnderSubcategory,
  getTaxonomyNode,
} from "@/lib/taxonomy";
import { findProvinceAndDistrictInText } from "@/lib/geo/turkey-districts";

import {
  isHedgedExpression,
  isRefusedValueExpression,
  type ConstraintBundle,
} from "@/lib/request-understanding/constraint-semantics";

import {
  applyAnyBindingsToFields,
  extractFieldScopedAny,
} from "./any-language";
import {
  cleanBrandToken,
  cleanModelToken,
  extractProductTypeHint,
  extractResolution,
  extractScreenSize,
} from "./attribute-hints";
import { isKnownAutomotiveModelName } from "@/lib/ai/parser/brand-catalog";
// Kategori alanlarının kanonik değer kaydı — KB-15 seçenek bağlayıcısı bunu okur.
import { getCategoryById } from "@/lib/request-category-engine";
import { listProfilesForCategory, isRemoteEligibleService } from "./v2/question-profiles";
import { budgetDisplayFromUnderstanding } from "@/lib/request-understanding/activation-bridge";
import { readStatedDeadline } from "@/lib/request-understanding/stated-deadline";
// Bilgi şeması ENUM kayıtları (matbaa productType seçenekleri orada yaşar).
import { resolveRequestSchema } from "@/lib/knowledge/request-schema";
import { inferenceOnlyMarkerKey } from "@/lib/knowledge/inference-marker";
import { isProductTypePhrase } from "@/lib/product-identity/identity-candidates";
import { withoutRejectedTireMentions } from "@/lib/request-understanding/tire-request-context";
import { withoutRejectedRequestClauses } from "@/lib/ai/parser/negation";
import { maskBudgetPhrase } from "@/lib/ai/request-title-rules";
import {
  classifyRequestedTargetRole,
  isRequestedItemNotModel,
} from "@/lib/request-understanding/requested-item-role";
import {
  canonicalParentProductSpan,
  isConsumedAsParentProduct,
  isUnspecifiedSparePartTarget,
  readRequestedTarget,
  readUsageContextSplit,
  splitCompatibilityPhrase,
} from "@/lib/request-understanding/part-relation";
import { MISSING_PRODUCT_CONTEXT, readCompoundHead, readCompoundHeadElsewhere } from "@/lib/request-understanding/category-gate";
import { classifyNumbers } from "@/lib/request-understanding/number-role";
import {
  classifyAnswerAuthority,
  isDeliberateNonValueAnswer,
  isInferenceOnlyAnswer,
} from "./answer-authority";
import { isProductFamilyFieldKey, matchProductFamilyOption } from "./product-family-field";
import { stripIncompatibleDomainFields } from "./request-transition";
import { catalogKnowsModel, sanitizeFactRoles } from "./v2/entity-roles";
import type {
  CanonicalFieldState,
  CanonicalRequestState,
  FieldProvenance,
  LastUserAction,
} from "./types";
import { FIELD_SENTINEL, isAnySentinel, isNotApplicableSentinel } from "./types";

/**
 * Map Phase 2 constraint bundle onto hybrid fields.
 * Does not re-parse text — consumes Single Brain constraints only.
 */
export function applyConstraintBundleToFields(
  fields: Record<string, CanonicalFieldState>,
  bundle: ConstraintBundle | undefined | null,
): Record<string, CanonicalFieldState> {
  if (!bundle) return fields;
  const next = { ...fields };

  for (const c of Object.values(bundle.byField)) {
    const existing = next[c.fieldKey];
    // Never overwrite EXPLICIT_BROWSE with text constraints
    if (existing?.provenance === "EXPLICIT_BROWSE") {
      next[c.fieldKey] = {
        ...existing,
        excludedValues: uniqueStrings([
          ...(existing.excludedValues ?? []),
          ...(c.excludedValues ?? []),
        ]),
        preferredValues: existing.preferredValues ?? c.preferredValues,
        allowedValues: existing.allowedValues ?? c.allowedValues,
        strength: existing.strength ?? c.strength,
        range: existing.range ?? c.range,
      };
      continue;
    }

    if (c.any) {
      next[c.fieldKey] = {
        kind: "ANY",
        value: null,
        provenance: "EXPLICIT_TEXT",
        confidence: c.confidence,
        evidence: c.evidence,
        strength: c.strength,
        preferredValues: c.preferredValues,
        allowedValues: c.allowedValues,
        excludedValues: c.excludedValues,
        range: c.range,
      };
      continue;
    }

    if (c.preferredValues && c.preferredValues.length >= 2 && !c.value) {
      next[c.fieldKey] = {
        kind: "UNKNOWN",
        value: null,
        provenance: "EXPLICIT_TEXT",
        confidence: c.confidence,
        evidence: c.evidence,
        strength: c.strength ?? "PREFERRED",
        preferredValues: c.preferredValues,
        allowedValues: c.allowedValues,
        excludedValues: c.excludedValues,
        range: c.range,
      };
      continue;
    }

    if (c.value) {
      const label =
        c.fieldKey === "condition" && c.value === "NEW"
          ? "Sıfır"
          : c.fieldKey === "condition" && c.value === "USED"
            ? "İkinci el"
            : c.fieldKey === "partPosition" && c.value === "RIGHT"
              ? "Sağ"
              : c.value;
      next[c.fieldKey] = {
        kind: "VALUE",
        value: label,
        provenance: "EXPLICIT_TEXT",
        confidence: c.confidence,
        evidence: c.evidence,
        strength: c.strength,
        preferredValues: c.preferredValues,
        allowedValues: c.allowedValues,
        excludedValues: c.excludedValues,
        range: c.range,
      };
      continue;
    }

    // Exclusion-only / range-only / preferred-empty
    if (
      c.excludedValues?.length ||
      c.range ||
      c.preferredValues?.length ||
      c.allowedValues?.length
    ) {
    const excludedFold = (c.excludedValues ?? []).map((v) =>
      v.toLocaleLowerCase("tr-TR"),
    );
    const existingValue = existing?.kind === "VALUE" ? existing.value : null;
    const valueIsExcluded =
      Boolean(existingValue) &&
      excludedFold.some(
        (e) => e === String(existingValue).toLocaleLowerCase("tr-TR"),
      );
    next[c.fieldKey] = {
      kind: valueIsExcluded
        ? "UNKNOWN"
        : existing?.kind === "VALUE"
          ? existing.kind
          : "UNKNOWN",
      value: valueIsExcluded
        ? null
        : existing?.kind === "VALUE"
          ? existing.value
          : null,
        provenance: "EXPLICIT_TEXT",
        confidence: c.confidence,
        evidence: c.evidence,
        strength: c.strength ?? existing?.strength,
        preferredValues: c.preferredValues ?? existing?.preferredValues,
        allowedValues: c.allowedValues ?? existing?.allowedValues,
        excludedValues: uniqueStrings([
          ...(existing?.excludedValues ?? []),
          ...(c.excludedValues ?? []),
        ]),
        range: c.range ?? existing?.range,
      };
    }
  }

  return next;
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const key = v.toLocaleLowerCase("tr-TR");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/**
 * Anlama katmanının kanıt otoritesini bestecinin alan etiketine çevirir.
 *
 * Doğrulanmış kaynak listesi burada TEKRARLANMAZ (D3a): eskiden bu satırda
 * `FUTURE_KNOWLEDGE || PRODUCT_IDENTITY` çifti elle yazılıydı ve kanonik
 * listeden bağımsız yaşıyordu. Artık tek otorite okunur.
 */
function mapRuProvenance(
  provenance: "EXPLICIT" | "INFERRED" | undefined,
  source?: string,
): FieldProvenance {
  if (provenance === "EXPLICIT") return "EXPLICIT_TEXT";
  if (isVerifiedSource(source as UnderstandingSource | undefined)) {
    return "CATALOG_ENRICHED";
  }
  return "INFERRED";
}

function valueField(
  value: string,
  provenance: FieldProvenance,
  confidence?: number,
  evidence?: string[],
): CanonicalFieldState {
  return {
    kind: "VALUE",
    value,
    provenance,
    confidence,
    evidence,
  };
}

function unknownField(): CanonicalFieldState {
  return {
    kind: "UNKNOWN",
    value: null,
    provenance: "INFERRED",
    confidence: 0,
  };
}

function flattenUnknown(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "object") {
    const obj = value as { value?: unknown; unit?: string };
    if (obj.value != null && obj.unit) return `${obj.value} ${obj.unit}`;
    if (obj.value != null) return String(obj.value);
  }
  return String(value);
}

/**
 * Uyumluluk bağlacı — parça ADI bunları asla içeremez (kurucu, 2026-08-24).
 * Bunlar parçayı değil, parçanın hangi ürüne ait olduğunu anlatır.
 */
const PART_COMPATIBILITY_CONNECTIVES = [
  "için",
  "ait",
  "uyumlu",
  "markalı",
  "modeli",
  "ile",
];

/**
 * Adayın BAŞINDAKİ uyumluluk bağlacını kırpar (KB-11).
 * Bağlaç adayın BAŞINDAysa ardındaki ifade zaten istenen şeydir; aday
 * reddedilirse "nemlendirme" bilgisi boşuna kaybolur. Ortada bağlaç varsa
 * ("Bosch çamaşır makinesi için pompa") aday yine reddedilir — orada bağlacın
 * solunda uyumluluk hedefi durur, o bilgi parça adına ait değildir.
 */
function stripLeadingConnective(value: string): string {
  let out = value.trim();
  for (;;) {
    const first = out.split(/\s+/)[0] ?? "";
    if (!first) return out;
    const isConnective = PART_COMPATIBILITY_CONNECTIVES.some(
      (c) => foldPartToken(c) === foldPartToken(first),
    );
    if (!isConnective) return out;
    out = out.slice(first.length).trim();
  }
}

/**
 * `whole`, `part`in bütün sözcüklerini taşıyor mu? Türkçe ek toleranslı:
 * "kart" ⊂ "kartı", "pompa" ⊂ "pompası". Sıra aranmaz; eksik sözcük yeter.
 */
function coversAllTokens(whole: string, part: string): boolean {
  const haystack = foldPartToken(whole).split(/\s+/).filter(Boolean);
  const needles = foldPartToken(part).split(/\s+/).filter(Boolean);
  if (!needles.length || !haystack.length) return false;
  return needles.every((n) => haystack.some((h) => h.startsWith(n)));
}

/** Keep location and generic relationship words out of the part field. */
function cleanRequestedPartLabel(value: string, rawInput: string): string {
  let result = value.trim();
  const location = findProvinceAndDistrictInText(rawInput);
  if (location) {
    for (const place of [location.ilce, location.il]) {
      if (!place?.trim()) continue;
      const escaped = place.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      result = result
        .replace(
          new RegExp(
            `\\s+${escaped}(?:['’]?(?:da|de|dan|den|ta|te|tan|ten))?\\s*$`,
            "iu",
          ),
          "",
        )
        .trim();
    }
  }
  // "Ön far yedek parçası" describes the same requested part as "ön far".
  // Do not collapse a standalone generic "yedek parça" label to empty.
  if (
    result.length > "yedek parça".length + 1 &&
    /\s+yedek\s+parças[ıi]\s*$/iu.test(result)
  ) {
    result = result.replace(/\s+yedek\s+parças[ıi]\s*$/iu, "").trim();
  }
  return result;
}

/**
 * Kaçamak seçenekler kanıt sayılmaz: "Fark etmez" yazmak bir tercih beyanı
 * değildir, tercih YOKLUĞUDUR.
 */
/** Dilek/yardımcı sözcükler — tek başlarına hiçbir seçeneği kanıtlamaz. */
const AUX_DESIRE_TOKEN_RE =
  /^(?:olsun|olmasin|isterim|istiyorum|istiyoruz|gerek|gerekli|lazim|tercih|tercihen|mumkunse)$/;

const OPTION_ESCAPE_RE =
  /fark\s*etmez|karisik|bilmiyorum|diger|belirtmek\s*istemiyorum|onemli\s*degil/;

/** Kelime sınırıyla eşleşme (ASCII-fold sonrası). */
function foldedHasWord(foldedText: string, foldedNeedle: string): boolean {
  if (!foldedNeedle) return false;
  const esc = foldedNeedle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(foldedText);
}

/**
 * Kullanıcının KENDİ yazdığı biçimi geri verir (diyakritikleriyle).
 * Kanonik seçeneği değil kullanıcının ifadesini korumak içindir: "ahşap"
 * yazan kişiye "Masif ahşap" atfetmek uydurma olur.
 */
function originalSpelling(raw: string, foldedToken: string): string | null {
  for (const word of String(raw).split(/[^\p{L}\p{N}]+/u)) {
    if (word && foldPartToken(word) === foldedToken) return word;
  }
  return null;
}

/**
 * Değerin yakınında çekince var mı? Karar burada verilmez — çekince
 * kalıplarının tek yetkilisi `constraint-semantics` modülüdür.
 */
function qualifierNear(raw: string, writtenSpan: string): boolean {
  return isHedgedExpression(raw, writtenSpan);
}

/**
 * Kategorinin `select` alanlarında, kullanıcının metninde açıkça geçen
 * değerleri alana bağlar (KB-15). Dolu alanlara dokunmaz.
 */
/**
 * METİNDE PARA İŞARETİ VAR MI? (T9 koruması, ölçüldü 2026-08-29)
 *
 * Anlama katmanı "Oto koltuğu arıyorum 9-36 kg" girdisinde bütçeyi
 * 9–36 TRY / USER_EXPLICIT olarak işaretliyor. O değer kanonik kullanıcı
 * cevabına yükseltilirse yanlış bir bütçe yayın kapısını açar.
 *
 * Kanıt DİZESİNİ metinde aramak yanlış eksendi: kanıt her zaman normalize
 * edilmiş bir gösterim olarak üretiliyor ("15.000 TL"), kullanıcının
 * yazımı değil — ölçüldü, bu yüzden "15 bin TL" ve "15.000 lira" gibi
 * DESTEKLENEN biçimler de düşüyordu.
 *
 * Doğru eksen para işaretidir: kullanıcının metninde bir para birimi ya da
 * bütçe sözcüğü geçmelidir. Sözcük dağarcığı `lib/ai/parser/budget.ts`
 * içindeki para belirteçleriyle aynıdır; yeni bir bütçe grameri yazılmaz.
 * Anlama katmanındaki asıl kusur (kg aralığını para sanması) ayrı bir dilim
 * konusudur; burada yalnız yükseltme kapısı kapatılır.
 */
/**
 * PARA İŞARETİ GENİŞLETİLDİ (kurucu, 2026-09-12): "800 bine kadar" bir tavan
 * bütçedir ve `budget.ts` onu 88 puanla zaten çıkarıyordu; ama metinde ne
 * para birimi ne "bütçe" sözcüğü geçtiği için yükseltme kapısı kapalı
 * kalıyor ve kullanıcıya bütçe yeniden soruluyordu (ölçüldü, otomotiv
 * senaryo 2). Kapı artık `budget.ts` ile aynı sözcük dağarcığını okur:
 * bütçe/fiyat/bedel/ücret/tutar/maliyet/maks/en fazla anahtarları ve
 * "sayı + bin|milyon + kadar" tavan biçimi. Çıplak "5 bin adet" gibi
 * miktar ifadeleri işaret sayılmaz; kg aralığı vakası (9-36 kg) kapalı kalır.
 */
const MONEY_SIGNAL_RE =
  /(₺|\b(?:tl|try|lira)\b|bütçe|butce|fiyat|bedel|ücret|ucret|tutar|maliyet|maksimum|\bmaks\b|\bmax\b|en\s+(?:fazla|çok|cok)|\d[\d.,]*\s*(?:bin|milyon)(?:e|a|'e|'a|’e|’a)?\s*kadar\b)/i;
function budgetLooksLikeMoneyInText(raw: string): boolean {
  return MONEY_SIGNAL_RE.test(String(raw ?? ""));
}

/**
 * ANLAMA KATMANI PARA DEDİYSE PARA İŞARETİ ARANMAZ (2026-12-04). Yalın "N bin"
 * için karar anlama katmanında verilir ("telefon 20 bin" bütçedir, "5 bin
 * broşür" adettir; bkz. `understandRequest`). Kapı metinde para sözcüğü
 * aradığı için o kararı görmüyor, bütçe karta yazılmıyor ve yeniden
 * soruluyordu. Sayı rolü PRICE ise kapı açılır. "N milyon" adet olamaz
 * ("satılık daire 3 milyon"); ardından sayım sözü gelmiyorsa o da paradır
 * (sayım sözü gelen yazımı bütçe okuyucusu zaten bütçe saymaz). Okunan tutar
 * milyonu taşımıyorsa kapı açılmaz: "1 milyon 200 e kadar" yazımını okuyucu
 * 200 diye okuyor (bileşik sayıyı tanımıyor) ve o yanlış tutar karta
 * yazılmamalı; bütçe eskisi gibi sorulur.
 */
function understandingReadMoney(result: RequestUnderstandingResult, raw: string): boolean {
  if (result.diagnostics?.numberRoles?.some((n) => n.role === "PRICE")) return true;
  const amount = result.budget?.value?.max ?? result.budget?.value?.min ?? 0;
  return amount >= 1_000_000 && /\d\s*milyon(?![\p{L}])/iu.test(String(raw ?? ""));
}

function bindWrittenOptionValues(
  fields: Record<string, CanonicalFieldState>,
  categoryId: string,
  raw: string,
  manufacturingTarget?: string,
): void {
  raw = withoutRejectedRequestClauses(raw);
  const text = foldPartToken(String(raw ?? ""));
  const textWithoutBudget = foldPartToken(maskBudgetPhrase(String(raw ?? "")));
  if (!text.trim()) return;
  /** Ayraçları seçenek biçimleriyle aynı şekilde boşluğa indirger. */
  const textLoose = text.replace(/[^a-z0-9]+/g, " ");
  /**
   * Bitişik yazım ("nofrost") sözcük sınırıyla yakalanamaz. Metnin her
   * SÖZCÜĞÜ ayrı ayrı ayraçsızlaştırılır ve seçeneğin ayraçsız biçimiyle TAM
   * karşılaştırılır; alt dize araması yapılmaz, böylece rastgele eşleşme olmaz.
   */
  const tightWords = new Set(
    textLoose.split(" ").map((w) => w.trim()).filter(Boolean),
  );

  /**
   * KANONİK DEĞER KAYDI İKİ YERDE YAŞIYOR (KB-15).
   *
   * Kategori motoru `select` alanları, bilgi şeması ise `ENUM` alanları
   * taşır — matbaanın `productType` seçenekleri (Karton kutu / Etiket /
   * Broşür / Diğer) YALNIZ ikincisindedir. Yalnız birincisini okumak,
   * "karton kutu" yazan kullanıcının kayıtta tam karşılığı olmasına rağmen
   * bağlanmamasına yol açıyordu. İki kayıt da okunur; yeni bir liste
   * kurulmaz.
   */
  const optionDefs: Array<{
    key: string;
    options: Array<{ label?: string; value?: string }>;
    /** Yalnız seçeneğin TAMAMI yazılmışsa bağlanır (parça sözcük kabul edilmez). */
    wholeOnly?: boolean;
  }> = [];
  const category = getCategoryById(categoryId);
  const purchaseIntentQuestion = Boolean(
    category?.fields.some((def) => def.key === "needType" && def.options?.some((option) => option.value === "rental")),
  );
  for (const def of category?.fields ?? []) {
    /* "Ne istiyorsunuz" sorusunun cevabı sözcük eşleşmesiyle bağlanmaz: "klima
       12000 btu montaj dahil" bir satın almadır, montaj talebi değil; seçenek
       etiketindeki "montaj" sözcüğü onu "montaj" diye bağlıyordu (2026-12-02).
       Talep türünün tek karar sahibi `deriveExplicitNeedType`tır. */
    if (def.key === "needType" && purchaseIntentQuestion) continue;
    if (def.type === "select" && def.options?.length) {
      optionDefs.push({ key: def.key, options: def.options });
    }
  }
  try {
    for (const def of resolveRequestSchema({ categoryId }).fields) {
      if (def.type !== "ENUM" || !def.options?.length) continue;
      if (def.key === "needType" && purchaseIntentQuestion) continue;
      if (optionDefs.some((d) => d.key === def.key)) continue;
      optionDefs.push({ key: def.key, options: def.options });
    }
  } catch {
    // Bilgi şeması çözülemiyorsa kategori motoru kaydıyla devam edilir.
  }

  /**
   * ÜÇÜNCÜ KANONİK SEÇENEK KAYDI: SORU PROFİLLERİ (T8, 2026-08-29).
   *
   * `fridgeType` gibi ürün kapsamlı alanların seçenek evreni ne kategori
   * motorunda ne bilgi şemasında; SORU PROFİLİNDE (`quickChoices`) yaşıyor.
   * Ölçüldü: kullanıcı "no-frost buzdolabı" yazdığı hâlde hiçbir alana
   * bağlanmıyor ve "Buzdolabı tipi" yeniden soruluyordu. Burada YENİ bir
   * eşleme otoritesi kurulmaz — var olan profil kaydı üçüncü kaynak olarak
   * okunur. Ürün tipi süzgeci bilerek uygulanır: başka bir üründe geçen aynı
   * sözcük buzdolabı alanı üretemez.
   */
  const boundProductType =
    fields.productType?.kind === "VALUE"
      ? String(fields.productType.value ?? "")
      : fields.solutionType?.kind === "VALUE"
        ? String(fields.solutionType.value ?? "")
      : fields.applianceType?.kind === "VALUE"
        ? String(fields.applianceType.value ?? "")
        : fields.furnitureType?.kind === "VALUE"
          ? String(fields.furnitureType.value ?? "")
          : fields.babyProductType?.kind === "VALUE"
            ? String(fields.babyProductType.value ?? "")
          : fields.kitchenProductType?.kind === "VALUE"
            ? String(fields.kitchenProductType.value ?? "")
            : fields.tireItemType?.kind === "VALUE"
              ? String(fields.tireItemType.value ?? "")
            : null;
  const boundNeedType =
    fields.needType?.kind === "VALUE"
      ? String(fields.needType.value ?? "")
      : null;
  const boundProfiles = listProfilesForCategory({
    categoryId,
    productType: boundProductType,
    needType: boundNeedType,
  });
  const profileKeys = new Set(boundProfiles.map((profile) => profile.fieldKey));
  // Map existing typed facts onto the active product's existing questions.
  // A generic measurement does not answer another family's dimensions.
  const dimensionKeys = [...profileKeys].filter((key) => /Dimensions$/.test(key));
  if (dimensionKeys.length === 1 && fields.dimensions?.kind === "VALUE") {
    const key = dimensionKeys[0]!;
    if (!fields[key] || fields[key].kind === "UNKNOWN") fields[key] = { ...fields.dimensions };
  }
  if (profileKeys.has("homeCleaningFrequency") &&
      (!fields.homeCleaningFrequency || fields.homeCleaningFrequency.kind === "UNKNOWN")) {
    const cadence = [...raw.matchAll(/(?<![\p{L}\p{N}])(?:haftada|ayda)\s+(?:bir|1)(?![\p{L}\p{N}]|[.,]\d|\s*[-–/])/giu)];
    if (cadence.length === 1 && !/(?:veya|yahut|ya da|değil|degil|istemiyorum|olmasın|sonra)/iu.test(raw)) {
      const phrase = cadence[0]![0];
      fields.homeCleaningFrequency = valueField(/^haftada/iu.test(phrase) ? "Haftalık" : "Aylık", "EXPLICIT_TEXT", 0.95, [phrase]);
    }
  }
  if (profileKeys.has("publicationPageCount")) {
    const pages = [...raw.matchAll(/(?<!\d)(\d+)\s*sayfa(?![\p{L}])/giu)].at(-1);
    if (pages && !qualifierNear(raw, pages[0]) && (!fields.publicationPageCount || fields.publicationPageCount.kind === "UNKNOWN")) {
      fields.publicationPageCount = valueField(pages[1], "EXPLICIT_TEXT", 0.95, [pages[0]]);
    }
  }
  if (profileKeys.has("feedingBottleCapacity")) {
    const volume = [...raw.matchAll(/(?<!\d)(\d+)\s*ml\b/gi)].at(-1);
    if (volume && !qualifierNear(raw, volume[0]) && (!fields.feedingBottleCapacity || fields.feedingBottleCapacity.kind === "UNKNOWN")) {
      fields.feedingBottleCapacity = valueField(`${volume[1]} ml`, "EXPLICIT_TEXT", 0.95, [volume[0]]);
    }
  }
  if (profileKeys.has("partVehicleYear") && fields.modelYear?.kind === "VALUE" && fields.modelYear.provenance === "EXPLICIT_TEXT" && (!fields.partVehicleYear || fields.partVehicleYear.kind === "UNKNOWN")) {
    fields.partVehicleYear = { ...fields.modelYear };
  }
  if (boundProfiles.some((profile) => profile.fieldKey === "generatorPower")) {
    const powers = [...raw.matchAll(/\b(\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?)\s*kva\b/gi)]
      .filter((match) => !qualifierNear(raw, match[0]));
    const power = powers.at(-1);
    if (power) fields.generatorPower = valueField(`${power[1].replace(/\s+/g, "")} kVA`, "EXPLICIT_TEXT", 0.95, [power[0]]);
  }
  for (const def of boundProfiles) {
    if (!def.quickChoices?.length) continue;
    if (optionDefs.some((d) => d.key === def.fieldKey)) continue;
    /**
     * PROFİL SEÇENEĞİNDE PARÇA SÖZCÜK BAĞLANMAZ (ölçüldü 2026-08-29).
     *
     * Profil etiketleri kısa insan ifadeleridir ("Bebek arabası", "Koltuk
     * takımı"). Ayırt edici tek sözcük yolu bunlara uygulanınca "arabası",
     * "koltuk", "sayfa" gibi parçalar cevap sanılıyordu. Bu kaynakta yalnız
     * seçeneğin tamamı kabul edilir.
     */
    optionDefs.push({
      key: def.fieldKey,
      options: def.quickChoices,
      wholeOnly: true,
    });
  }

  /**
   * KAPI ALANLARI: başka alanların görünürlüğü/bağımlılığı bunlara bağlıdır
   * ve bu yüzden yalnız kanonik değer taşıyabilirler.
   */
  const gatingKeys = new Set<string>();
  for (const def of category?.fields ?? []) {
    if (def.when?.field) gatingKeys.add(def.when.field);
  }
  try {
    for (const def of resolveRequestSchema({ categoryId }).fields) {
      if (def.visibleWhen?.field) gatingKeys.add(def.visibleWhen.field);
      for (const dep of def.dependsOn ?? []) gatingKeys.add(dep);
    }
  } catch {
    // yoksayılır — kapı listesi eksik kalırsa yalnız daha muhafazakâr oluruz
  }

  for (const def of optionDefs) {
    const current = fields[def.key];
    if (current && current.kind !== "UNKNOWN") {
      // Katalog ipucunu yalnız aynı matbaa seçeneğinin kayıt değeriyle tamamla.
      // Elle seçilmiş alanlar ve daha ayrıntılı ürün adları korunur.
      if (categoryId === "printing" && def.key === "productType" &&
          current.kind === "VALUE" && current.provenance === "EXPLICIT_TEXT" &&
          current.evidence?.includes("product-hint") && !current.canonicalValue) {
        const name = String(current.value ?? "").toLocaleLowerCase("tr-TR");
        const option = def.options.find(o => o.label?.toLocaleLowerCase("tr-TR") === name);
        if (option?.label && option.value && !OPTION_ESCAPE_RE.test(foldPartToken(name)) &&
            foldedHasWord(textLoose, foldPartToken(name)) && !qualifierNear(raw, name)) {
          // Üretilecek nesne açıkça belirtilmişse formun etiketini kullan.
          // Katalog üzerinden gelen ürünün gösterim adını değiştirme.
          const explicit = manufacturingTarget?.toLocaleLowerCase("tr-TR") === name;
          fields[def.key] = {
            ...current,
            value: explicit ? option.label : current.value,
            canonicalValue: option.value,
          };
        }
      }
      continue;
    }

    let value: string | null = null;
    let canonicalSlug: string | null = null;
    let evidence: string | null = null;
    const fieldText = def.key === "propertyType"
      ? foldPartToken(readUsageContextSplit(raw)?.target ?? raw) : text;
    const fieldTextLoose = fieldText.replace(/[^a-z0-9]+/g, " ");

    // "Restoran olmaya uygun" kredi beyanı, "CNC marka" kontrol tipi değildir.
    if (def.key === "loanEligibility" && !foldedHasWord(fieldTextLoose, "krediye uygun")) continue;
    if (def.key === "machiningControl" && /\bcnc\s+marka\b/.test(fieldTextLoose)) continue;

    /* Ürün ailesi ya kayıttaki bir seçeneğe bağlanır ya da boş kalır; etiketin
       tek sözcüğü bağlanmaz (product-family-field.ts). Parça ve aksesuar
       talebinde aile, ana ürünün ailesi değildir; boş kalır. */
    if (isProductFamilyFieldKey(def.key)) {
      const needValue = fields.needType?.kind === "VALUE" ? String(fields.needType.value ?? "") : "";
      const partRequest = needValue === "part" || needValue === "accessory";
      const family = partRequest
        ? null
        : matchProductFamilyOption({
            options: def.options,
            foldedText: fieldTextLoose,
            productType: fields.productType?.kind === "VALUE" ? String(fields.productType.value ?? "") : null,
            fold: foldPartToken,
            hasWord: foldedHasWord,
            isEscape: (folded) => OPTION_ESCAPE_RE.test(folded),
          });
      if (family && !qualifierNear(raw, family.evidence)) {
        fields[def.key] = {
          ...valueField(family.label, "EXPLICIT_TEXT", 0.85, [family.evidence]),
          ...(family.value !== family.label ? { canonicalValue: family.value } : {}),
        };
      }
      continue;
    }

    /**
     * "Yalı" ile "Yalı Dairesi" gibi iç içe kanonik seçeneklerde kısa
     * etiket önce gelirse doğru ürün ailesi sessizce ezilir. Tam ifade
     * eşleşmeleri en uzun seçenekten başlatılır; eşitlikte kaynak sırası
     * korunur. Bu, tüm kategori sözleşmeleri için tek bağlama kuralıdır.
     */
    const optionsBySpecificity = [...def.options].sort((left, right) => {
      const lengthOf = (option: { label?: string; value?: string }) =>
        Math.max(
          foldPartToken(String(option.label ?? "")).replace(/[^a-z0-9]+/g, " ").trim().length,
          foldPartToken(String(option.value ?? "")).replace(/[^a-z0-9]+/g, " ").trim().length,
        );
      return lengthOf(right) - lengthOf(left);
    });

    for (const opt of optionsBySpecificity) {
      const canonicalValue = String(opt.value ?? opt.label ?? "").trim();
      const canonicalLabel = String(opt.label ?? opt.value ?? "").trim();
      if (!canonicalValue) continue;
      // Kayıt değeri bir slug ("karton-kutu"), kullanıcı ise etiketi yazar
      // ("karton kutu"). İkisi de aynı ayraç normalizasyonuyla aranır.
      const forms = [canonicalLabel, canonicalValue]
        .map((s) => foldPartToken(s).replace(/[^a-z0-9]+/g, " ").trim())
        .filter(Boolean);
      if (forms.some((f) => OPTION_ESCAPE_RE.test(f))) continue;

      // 1) Seçeneğin tamamı yazılmışsa kayıt eşleşmesi kurulur: kullanıcıya
      //    ETİKET gösterilir, koşullu alanlara KAYIT DEĞERİ verilir.
      /**
       * AYRAÇ TOLERANSI (T8). Kanonik etiket "No-Frost", kullanıcı ise
       * "no-frost", "no frost" ya da "nofrost" yazar. Metnin ayraçları da
       * seçenek biçimleriyle aynı normalizasyondan geçirilir; bitişik yazım
       * için ayraçsız biçim ayrıca denenir. Mevcut eşleşme yolu değişmez,
       * yalnız iki yedek eklenir.
       */
      /* Yalnız rakamdan oluşan seçenek (adet "500", "5.000+") bütçe tutarının içinde aranmaz. Ölçüldü
         (2026-12-05): "kartvizit 5000 tl" adedi "5.000+", "davetiye 12.500 tl" adedi "500" yapıyor,
         başlık "5.000+ adet Kartvizit" oluyordu. Bütçe cümlesi başlık kuralının maskesiyle örtülür. */
      const numericOption = forms.every((f) => /^[\d ]+$/.test(f));
      const optionText = numericOption ? textWithoutBudget : fieldText;
      const optionTextLoose = numericOption ? textWithoutBudget.replace(/[^a-z0-9]+/g, " ") : fieldTextLoose;
      const whole =
        forms.find((f) => (f.length >= 3 || /^[a-z]\d$/i.test(f)) && foldedHasWord(optionText, f)) ??
        forms.find((f) => (f.length >= 3 || /^[a-z]\d$/i.test(f)) && foldedHasWord(optionTextLoose, f)) ??
        forms.find(
          (f) =>
            f.replace(/ /g, "").length >= 6 &&
            tightWords.has(f.replace(/ /g, "")),
        );
      if (whole) {
        value = canonicalLabel || canonicalValue;
        canonicalSlug = canonicalValue;
        evidence = whole;
        break;
      }
      /**
       * 2) Yalnız ayırt edici bir sözcüğü yazılmışsa KULLANICININ sözcüğü
       *    bağlanır ("ahşap", "Masif ahşap" değil).
       *
       * KAPI ALANLARINDA BU YOL KAPALIDIR: başka alanların görünürlüğü bu
       * alanın değerine bağlıysa (`visibleWhen` / `dependsOn`) kayıt dışı bir
       * değer, bağlı soruları SESSİZCE gizler. Ölçülen vaka: matbaa
       * `productType` alanına "kutu" yazılınca `depth` ve `lamination`
       * koşulları (`in: ["karton-kutu"]`) hiç eşleşmiyordu.
       */
      if (gatingKeys.has(def.key) || def.wholeOnly) continue;
      for (const token of forms[0]!.split(" ")) {
        if (token.length < 4 || OPTION_ESCAPE_RE.test(token)) continue;
        /**
         * DİLEK/YARDIMCI SÖZCÜK AYIRT EDİCİ DEĞİLDİR (kurucu QA,
         * 2026-09-01). "Dahil olsun" seçeneğinin "olsun"u her istek
         * cümlesinde geçer ("no frost olsun") ve installation="olsun"
         * gibi anlamsız bir kayıt üretiyordu (ölçüldü). Bu sözcükler
         * seçeneğin KENDİNE ÖZGÜ kısmı olamaz; tam-ifade yolu (1) zaten
         * bunlardan etkilenmez.
         */
        if (AUX_DESIRE_TOKEN_RE.test(token)) continue;
        /* ÜRÜNÜN ADI HİZMET TÜRÜ DEĞİLDİR (canlıda görüldü, 2026-12-05). "araba için klima arıyorum"
           kartında "Hizmet türü: klima" satırı çıkıyordu: "Klima servisi" seçeneğinin ayırt edici sözcüğü
           ürünün kendi adıydı. Hizmet türü bu yoldan ancak ürün adının dışındaki bir sözcükle bağlanır;
           seçeneğin tamamı yazılmışsa ("klima servisi") 1. yol eskisi gibi bağlar. */
        if (def.key === "serviceType" && fields.productType?.kind === "VALUE" &&
          foldPartToken(String(fields.productType.value ?? "")).split(/[^a-z0-9]+/).includes(token)) continue;
        if (!foldedHasWord(fieldText, token)) continue;
        value = originalSpelling(raw, token) ?? token;
        evidence = token;
        break;
      }
      if (value) break;
    }

    if (!value || !evidence) continue;
    // Benzetme/olumsuzlama varsa değer kullanıcının beyanı sayılmaz: alan boş
    // kalır ve soru sorulmaya devam eder.
    if (qualifierNear(raw, value)) continue;
    fields[def.key] = {
      ...valueField(value, "EXPLICIT_TEXT", 0.85, [evidence]),
      ...(canonicalSlug && canonicalSlug !== value
        ? { canonicalValue: canonicalSlug }
        : {}),
    };
  }
}

function foldPartToken(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[çÇ]/g, "c")
    .replace(/[ğĞ]/g, "g")
    .replace(/[ıİ]/g, "i")
    .replace(/[öÖ]/g, "o")
    .replace(/[şŞ]/g, "s")
    .replace(/[üÜ]/g, "u");
}

function partTokens(value: string): string[] {
  return foldPartToken(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/**
 * Zenginleştirilmiş parça adı temiz mi? (kurucu kuralı, 2026-08-24 — KB-2c)
 *
 * Kural: aday, `parentEntity`'ye ait HİÇBİR kelimeyi (marka, model, ürün adı)
 * ve HİÇBİR uyumluluk bağlacını içeremez. İhlal varsa aday reddedilir ve ham
 * `basePart` kullanılır.
 *
 * Neden böyle, "için"de kesmek değil: geri yayılma kalıbı
 * (`[\p{L}\s]{0,40}?`) parça isminden geriye doğru yutuyor ve "Bosch çamaşır
 * makinesi için pompa" üretiyordu; compose-text sonra hedefi bir kez daha
 * önüne ekleyip "Bosch için bosch çamaşır makinesi için pompa arıyorum"
 * yazıyordu — kullanıcının yazdığı ona iki kez geri okunuyordu. Tek bir
 * bağlaçta kesmek dizgi yamasıdır, bir sonraki bağlaçta yine patlar; geri
 * yayılmayı tamamen kapatmak ise "tahliye pompası" gibi gerçek zenginleşmeyi
 * öldürür. Kural ikisini de çözer.
 *
 * Not: rakamlar bilerek kalıba EKLENMEDİ. Bugün "Alfa Romeo 156" ve "Golf 7"
 * gibi hedeflerin hatayı tetiklememesi, karakter sınıfının rakam içermemesi
 * sayesindedir — yani tesadüf. Koruma bu tesadüfe dayanamaz.
 */
function isCleanEnrichedPartLabel(
  candidate: string,
  requestSubject: RequestUnderstandingResult["requestSubject"],
): boolean {
  const tokens = partTokens(candidate);
  if (tokens.length === 0) return false;

  for (const connective of PART_COMPATIBILITY_CONNECTIVES) {
    if (tokens.includes(foldPartToken(connective))) return false;
  }

  const parent = requestSubject?.parentEntity as
    | Record<string, { value?: unknown } | undefined>
    | undefined;
  if (!parent) return true;

  const parentWords = new Set<string>();
  for (const key of ["brand", "model", "generation", "name", "productType"]) {
    const raw = parent[key]?.value;
    if (raw == null) continue;
    for (const token of partTokens(String(raw))) parentWords.add(token);
  }
  return !tokens.some((token) => parentWords.has(token));
}

/**
 * ÜRÜN İPUCU HANGİ METİNDEN OKUNUR? (1H)
 *
 * `extractProductTypeHint` ham cümlenin TAMAMINI tarar. "X için Y" yapısında
 * sağ taraf bütün bir ürün ya da hizmetse asıl talep konusu Y'dir; soldaki
 * kullanım bağlamı ürün ipucu üretmemelidir. Ölçülen hata: "Ofis için
 * muhasebe yazılımı arıyorum" → ipucu "Ofis" (emlak düğümü) → `productType`
 * alanı "Ofis", kategori real-estate; anlama katmanının doğru cevabı
 * (technology) sessizce eziliyordu.
 *
 * Karar burada verilmez, tek yetkili uyumluluk katmanından okunur. Sağ taraf
 * bir BİLEŞENSE (ya da rolü bilinmiyorsa) tarama ham cümlede kalır: orada
 * sol taraf gerçek üst üründür ve ipucu üretmesi DOĞRUdur.
 */
function resolveProductHint(
  result: RequestUnderstandingResult,
): ReturnType<typeof extractProductTypeHint> {
  const raw = withoutRejectedTireMentions(withoutRejectedRequestClauses(result.rawInput));
  // Parçanın katalog adı (fan motoru) uyumlu olduğu cihazı (klima) ezmesin.
  const kind = result.requestSubject?.kind;
  if (result.category.value === "appliances" && kind?.value === "PART" && kind.status === "CONFIDENT") {
    const parent = canonicalParentProductSpan(raw)?.node;
    if (parent?.categoryId === "appliances" && !isUnspecifiedSparePartTarget(
      String(result.requestSubject.name?.value ?? ""),
    )) {
      return { productType: parent.canonicalName, taxonomyNodeId: parent.id, categoryId: parent.categoryId };
    }
  }
  const usage = readUsageContextSplit(raw);
  if (!usage) return extractProductTypeHint(raw);
  const hint = extractProductTypeHint(usage.target);
  if (!hint) return null;
  /**
   * İpucu hedefin ROLÜYLE ÇELİŞEMEZ. Tarama n-gram tabanlıdır ve bir
   * niteleyiciyi tek başına çözebilir: "muhasebe yazılımı" bütün bir üründür
   * ama içindeki "muhasebe" kanonik ağaçta bir HİZMET düğümüdür ve talebi
   * hizmete çeviriyordu (ölçüldü). Türkçede baş sondadır; niteleyici parça
   * talebin türünü belirleyemez.
   */
  const hintRole = classifyRequestedTargetRole(hint.productType).role;
  if (hintRole !== "UNKNOWN" && hintRole !== usage.role) return null;
  return hint;
}

/**
 * Convert understanding + raw text hints into hybrid field map.
 */
export function mapUnderstandingToFields(
  result: RequestUnderstandingResult,
): Record<string, CanonicalFieldState> {
  const fields: Record<string, CanonicalFieldState> = {};
  const raw = withoutRejectedRequestClauses(result.rawInput ?? "");

  // In freight equipment, 40' means feet; it is not a screen diagonal.
  const screenSize = result.requestSubject.kind.evidence?.includes("cargo-container") ? null : extractScreenSize(raw);
  const resolution = extractResolution(raw);
  const productHint = requiresProductContext(result) ? null : resolveProductHint(result);

  let brandRaw = cleanBrandToken(
    result.identity.brand?.value
      ? String(result.identity.brand.value)
      : result.requestSubject.parentEntity?.brand?.value
        ? String(result.requestSubject.parentEntity.brand.value)
        : null,
  );
  const identityModelRaw = result.identity.model?.value
    ? String(result.identity.model.value)
    : result.requestSubject.parentEntity?.model?.value
      ? String(result.requestSubject.parentEntity.model.value)
      : null;
  /* Otomotiv kataloğunun bu markada tanıdığı sayı adlı model temizleyiciden
     geçmez: temizleyici 32 ile 120 arasını ekran boyutu, 19xx ve 20xx'i yıl
     sayıyor; "Peugeot 106" ve "Peugeot 2008" bu yüzden modelsiz kalıyordu
     (ölçüldü 2026-11-30). */
  const catalogNumericModel =
    identityModelRaw && /^\d{2,4}$/.test(identityModelRaw.trim()) && catalogKnowsModel(brandRaw, identityModelRaw, raw)
      ? identityModelRaw.trim()
      : null;
  let modelRaw = catalogNumericModel ?? cleanModelToken(
    identityModelRaw,
    {
      screenSize,
      productType: result.attributes?.productType?.value
        ? String(result.attributes.productType.value)
        : result.attributes?.applianceType?.value
          ? String(result.attributes.applianceType.value)
          : null,
    },
  );
  // Common city shorthand must remain location context, never product model.
  if (
    modelRaw?.toLocaleLowerCase("tr-TR") === "ist" &&
    /\bist(?:anbul)?(?:['’]?(?:da|de|dan|den))?\b/iu.test(raw)
  ) {
    modelRaw = null;
  }
  // A product-type phrase names WHAT the item is, never which model — this
  // guards every modelRaw source at once (identity AND subject parentEntity),
  // so "Model: hava temizleyicisi" cannot reach the board from any of them.
  /* Katalogun bu markada tanıdığı model ürün türü sayılmaz: "Fiat Sedici"
     içindeki "Sedici" ek benzerliği yüzünden ürün türü sanılıp siliniyordu
     (ölçüldü 2026-11-30). */
  if (
    modelRaw &&
    isProductTypePhrase(modelRaw) &&
    !catalogKnowsModel(brandRaw, modelRaw, raw)
  ) {
    modelRaw = null;
  }
  // Aynı gerekçeyle: uyumluluk bağlacının SAĞINDA duran jeton istenen şeydir,
  // üst ürünün modeli olamaz (KB-12). Kural understand-request.ts'te tek yerde
  // tanımlıdır; burada yalnız ikinci kaynağa (parentEntity.model) da uygulanır,
  // çünkü modelRaw identity VE parentEntity'den beslenir.
  if (modelRaw && isRequestedItemNotModel(raw, modelRaw)) {
    modelRaw = null;
  }
  // Üst ürün olarak tüketilen span ne marka ne model olabilir (1D). Kural
  // part-relation.ts'te tek yerde tanımlıdır; burada ikinci kaynağa
  // (parentEntity) de uygulanır.
  if (modelRaw && isConsumedAsParentProduct(raw, modelRaw)) {
    modelRaw = null;
  }
  if (brandRaw && isConsumedAsParentProduct(raw, brandRaw)) {
    brandRaw = null;
  }
  if (brandRaw && isKnownAutomotiveModelName(brandRaw)) {
    if (
      !modelRaw ||
      modelRaw.toLocaleLowerCase("tr-TR") ===
        brandRaw.toLocaleLowerCase("tr-TR")
    ) {
      modelRaw = brandRaw;
    }
    brandRaw = null;
  }

  if (brandRaw && result.identity.brand) {
    fields.brand = valueField(
      brandRaw,
      mapRuProvenance(
        result.identity.brand.provenance,
        result.identity.brand.source,
      ),
      result.identity.brand.confidence,
      result.identity.brand.evidence,
    );
  } else if (brandRaw) {
    fields.brand = valueField(brandRaw, "INFERRED", 0.6);
  } else {
    fields.brand = unknownField();
  }

  if (modelRaw && result.identity.model) {
    fields.model = valueField(
      modelRaw,
      mapRuProvenance(
        result.identity.model.provenance,
        result.identity.model.source,
      ),
      result.identity.model.confidence,
      result.identity.model.evidence,
    );
  } else if (modelRaw) {
    fields.model = valueField(modelRaw, "INFERRED", 0.5);
  } else {
    fields.model = unknownField();
  }

  if (result.condition?.value && result.condition.value !== "UNKNOWN") {
    const label =
      result.condition.value === "NEW"
        ? "Sıfır"
        : result.condition.value === "USED"
          ? "İkinci el"
          : result.condition.value === "REFURBISHED"
            ? "Yenilenmiş"
            : String(result.condition.value);
    fields.condition = valueField(
      label,
      mapRuProvenance(result.condition.provenance, result.condition.source),
      result.condition.confidence,
    );
  } else {
    fields.condition = unknownField();
  }

  const understoodProduct = String(result.subject.productType?.value ?? "");
  // "X için yedek parça" leaves the part family unspecified. Preserve X for
  // taxonomy/compatibility, but don't turn it into an answered product type.
  // Named parts keep the existing parent-product context used by their flow.
  const unspecifiedPart = isUnspecifiedSparePartTarget(
    String(result.requestSubject.name?.value ?? ""),
  );
  const requestedProductHint = unspecifiedPart ? null : productHint;
  const moreSpecificProduct = requestedProductHint && understoodProduct &&
    requestedProductHint.productType.length > understoodProduct.length &&
    foldPartToken(requestedProductHint.productType).includes(foldPartToken(understoodProduct));
  if (result.subject.productType?.value && !moreSpecificProduct) {
    fields.productType = valueField(
      String(result.subject.productType.value),
      mapRuProvenance(
        result.subject.productType.provenance,
        result.subject.productType.source,
      ),
    );
  } else if (requestedProductHint) {
    fields.productType = valueField(
      requestedProductHint.productType,
      "EXPLICIT_TEXT",
      0.9,
      ["product-hint"],
    );
  } else {
    fields.productType = unknownField();
  }

  // Kullanım amacı ürünün önüne geçtiğinde yalnız açık baskı hedefini koru.
  if (fields.productType.kind === "UNKNOWN" && result.category.value === "printing" &&
      result.requestSubject.kind.value === "PRODUCT") {
    const target = readUsageContextSplit(withoutRejectedRequestClauses(raw))?.target;
    const box = target?.match(/^özel\s+kesim\s+kutu(?=$|[\s,.])/iu)?.[0];
    if (box) fields.productType = valueField(box, "EXPLICIT_TEXT", 1, [box]);
  }

  // "Karton çanta baskı" can collapse to the textile alias "Çanta baskı".
  // Keep the explicit material for both composer and inventory projections.
  if (result.category.value === "printing" && fields.productType?.kind === "VALUE" &&
      /^(?:canta|canta baski|torba|poset|poset baski)$/.test(foldPartToken(String(fields.productType.value)))) {
    const bag = /(?:^|[^\p{L}])((?:karton|kraft|k[âa][ğg][ıi]t)\s+(?:[çc]anta|torba|po[şs]et))(?=$|[^\p{L}])/iu.exec(raw)?.[1];
    if (bag) fields.productType = valueField(bag, "EXPLICIT_TEXT", 1, ["packaging-material"]);
  }

  // Final entity-role gate: product span must not leak into brand/model
  {
    const productTypeValue =
      fields.productType?.kind === "VALUE"
        ? String(fields.productType.value ?? "")
        : productHint?.productType ?? null;
    const cleaned = sanitizeFactRoles({
      brand: fields.brand?.kind === "VALUE" ? String(fields.brand.value) : null,
      model: fields.model?.kind === "VALUE" ? String(fields.model.value) : null,
      productType: productTypeValue,
      rawInput: raw,
      categoryId: result.category.value,
    });
    if (!cleaned.brand) fields.brand = unknownField();
    else if (fields.brand.kind === "VALUE") {
      fields.brand = { ...fields.brand, value: cleaned.brand };
    }
    if (!cleaned.model) fields.model = unknownField();
    else if (fields.model.kind === "VALUE") {
      fields.model = { ...fields.model, value: cleaned.model };
    }
  }

  /**
   * Furniture product leaves → furnitureType (browse ↔ text)
   *
   * KB-15 KÖPRÜSÜ: düğüm kimliği belirsiz olduğunda ("Toplantı Masası"
   * taksonomide iki kez tanımlı) ön ek kontrolü boşa düşüyor ve bu alan
   * doldurulmuyordu. `furnitureType` yalnız bir UI alanı DEĞİLDİR — explore
   * filtresi (`category-filters.ts`) ve profesyonel metin bestecisi onu
   * okur; boş kalması Pro tarafında sessiz kayıptır. Alan kimliği
   * belirsizlikten etkilenmediği için köprü ona bağlanır. Bu ikinci bir
   * otorite değildir: değer aynı kanonik ipucundan TÜRETİLİR.
   */
  const hintIsFurniture =
    productHint?.taxonomyNodeId?.startsWith("tax:furniture:") ||
    (productHint?.categoryId === "furniture" && !productHint?.taxonomyNodeId);
  if (productHint && hintIsFurniture) {
    fields.furnitureType = valueField(
      productHint.productType,
      "EXPLICIT_TEXT",
      0.9,
      ["furniture-hint"],
    );
  } else {
    fields.furnitureType = unknownField();
  }

  // Appliances product leaves → applianceType (browse ↔ text)
  if (productHint?.taxonomyNodeId?.startsWith("tax:appliances:")) {
    fields.applianceType = valueField(
      productHint.productType,
      "EXPLICIT_TEXT",
      0.9,
      ["appliance-hint"],
    );
  } else if (
    productHint?.productType === "supurge" ||
    /süpürge|supurge/i.test(productHint?.productType ?? "")
  ) {
    fields.applianceType = valueField(
      "Elektrikli Süpürge",
      "EXPLICIT_TEXT",
      0.85,
      ["appliance-vacuum-hint"],
    );
  } else {
    fields.applianceType = unknownField();
  }

  if (screenSize) {
    fields.screenSize = valueField(screenSize, "EXPLICIT_TEXT", 0.95, [
      `${screenSize} ekran`,
    ]);
  } else {
    fields.screenSize = unknownField();
  }

  if (resolution) {
    fields.resolution = valueField(resolution, "EXPLICIT_TEXT", 0.9, [
      resolution,
    ]);
  } else {
    fields.resolution = unknownField();
  }

  // Seed remaining attributes from RU
  for (const [key, uv] of Object.entries(result.attributes)) {
    if (fields[key]?.kind === "VALUE" || fields[key]?.kind === "ANY") continue;
    const flat = flattenUnknown(uv.value);
    if (!flat.trim()) continue;
    fields[key] = valueField(
      flat,
      mapRuProvenance(uv.provenance, uv.source),
      uv.confidence,
      uv.evidence,
    );
  }

  /**
   * KANONİK SEÇENEK KAYDINDAN BAĞLAMA (KB-15).
   *
   * `REQUEST_CATEGORIES` her kategori için `select` alanların İZİN VERİLEN
   * değerlerini zaten taşıyor; bu, alanın kanonik değer kaydıdır. Kullanıcı o
   * kayıttaki bir değeri yazdıysa alan doldurulur. Kural kelimeye ya da tek
   * kategoriye özel DEĞİLDİR: aynı satır emlakta "Arsa", mobilyada "Ahşap",
   * bebekte "Mama sandalyesi", mutfakta "Çelik" vakalarını birlikte kapatır.
   * Yeni bir çıkarıcı kurulmaz — var olan kayıt okunur.
   */
  const optionCategoryId = result.category.value
    ? String(result.category.value)
    : null;
  if (optionCategoryId) {
    bindWrittenOptionValues(
      fields, optionCategoryId, raw,
      result.requestSubject.kind.value === "MANUFACTURED_ITEM"
        ? result.requestSubject.name?.value ?? undefined
        : undefined,
    );
  }

  // part / position only for spare-part subjects — never dump vehicle name into part
  const subjectKind = result.requestSubject.kind.value;
  const isPartSubject = subjectKind === "PART" || subjectKind === "ACCESSORY";

  /**
   * PARÇA TALEBİNDE YIL, PARÇANIN UYACAĞI ARACIN YILIDIR (kurucu, 2026-09-12).
   *
   * Ölçüldü: "Renault Clio 2015 arka tampon arıyorum" yazan kullanıcıya
   * "Parçanın uyacağı araç yılı nedir?" yeniden soruluyordu. Yıl metinden
   * `modelYear` olarak çıkıyor, yedek parça sözleşmesi ise `partVehicleYear`
   * soruyor; iki anahtar iki soru oluyordu. Köprü yalnız otomotiv parça
   * öznesinde ve yalnız alan boşken kurulur; kaynak ve kanıt aynen taşınır,
   * çıkarım kullanıcı beyanına yükseltilmez.
   */
  if (
    result.category.value === "automotive" &&
    isPartSubject &&
    fields.modelYear?.kind === "VALUE" &&
    !fields.partVehicleYear
  ) {
    fields.partVehicleYear = { ...fields.modelYear };
  }

  // Real-estate subject name → propertyType (concrete types only; not "gayrimenkul")
  if (
    subjectKind === "REAL_ESTATE" &&
    result.requestSubject.name?.value &&
    !fields.propertyType
  ) {
    const propName = String(result.requestSubject.name.value).trim();
    const generic = /^(gayrimenkul|emlak|konut|ev)$/i.test(propName);
    if (!generic) {
      fields.propertyType = valueField(
        propName,
        mapRuProvenance(
          result.requestSubject.name.provenance,
          result.requestSubject.name.source,
        ),
        result.requestSubject.name.confidence,
      );
    }
  }

  /**
   * ÜRÜN KONUSUNUN ADI → productType (KB-15).
   *
   * Yukarıdaki REAL_ESTATE kuralının aynısı, ürün tarafında. Konu otoritesi
   * "karton kutu ürettirmek" cümlesinde istenen şeyi zaten "kutu" olarak
   * çözüyordu; alan boş kaldığı için soru motoru `productType`ı eksik sayıp
   * kullanıcıya tekrar soruyordu.
   *
   * Jenerik yedek adlar bağlanmaz: konu otoritesi bir ad bulamadığında
   * "ürün" / "servis" / "cihaz" gibi yer tutucular üretir ve bunlar
   * kullanıcının yazdığı bir şey DEĞİLDİR. Yer tutucu bağlanırsa soru
   * yanlışlıkla bastırılır — bu, tekrar sormak kadar ciddi bir kusurdur.
   */
  const PRODUCT_SUBJECT_KINDS = new Set([
    "PRODUCT",
    "MANUFACTURED_ITEM",
    "INDUSTRIAL_EQUIPMENT",
    "MEDICAL_DEVICE",
  ]);
  if (
    PRODUCT_SUBJECT_KINDS.has(String(subjectKind)) &&
    result.requestSubject.name?.value &&
    fields.productType?.kind !== "VALUE"
  ) {
    const prodName = String(result.requestSubject.name.value).trim();
    const placeholder = GENERIC_SUBJECT_PLACEHOLDER_RE.test(
      prodName,
    );
    const writtenByUser = foldPartToken(String(result.rawInput ?? "")).includes(
      foldPartToken(prodName),
    );
    /*
      MARKA ÜRÜN DEĞİLDİR (kurucu, 2026-11-30, canlı site). Yalnız "Dyson"
      yazan kişinin konu adı "Dyson" çıkıyor ve buradan ürün türüne
      yazılıyordu; açıklama "Arçelik Arçelik arıyorum.", başlık "Kärcher
      karcher" oluyordu. Konu adı marka ve modelden başka sözcük
      taşımıyorsa ürün türü bilinmiyor demektir ve sorulur.
    */
    const identityFold = (value: string) =>
      foldPartToken(value.normalize("NFD").replace(/\p{M}/gu, ""));
    const brandValue =
      fields.brand?.kind === "VALUE" ? String(fields.brand.value ?? "") : "";
    const modelValue =
      fields.model?.kind === "VALUE" ? String(fields.model.value ?? "") : "";
    /* Model ancak katalog onu bu markanın modeli olarak tanıyorsa kimliktir;
       "Kärcher basınçlı yıkama" içindeki "basınçlı yıkama" üründür. */
    const identityTokens = new Set(
      [
        brandValue,
        catalogKnowsModel(brandValue, modelValue, String(result.rawInput ?? ""))
          ? modelValue
          : "",
      ]
        .flatMap((value) => identityFold(value).split(/\s+/))
        .filter(Boolean),
    );
    const onlyIdentity =
      identityTokens.size > 0 &&
      identityFold(prodName)
        .split(/\s+/)
        .filter(Boolean)
        .every((token) => identityTokens.has(token));
    /* Konu adı markayı da taşıyorsa ürün türüne markasız yazılır:
       "Kärcher basınçlı yıkama" → ürün "basınçlı yıkama". Yoksa metin
       "Kärcher Kärcher basınçlı yıkama arıyorum." oluyordu. */
    const productName = prodName
      .split(/\s+/)
      .filter((word) => !identityTokens.has(identityFold(word)))
      .join(" ")
      .trim();
    if (
      !placeholder &&
      productName.length >= 3 &&
      writtenByUser &&
      !onlyIdentity
    ) {
      fields.productType = valueField(
        productName,
        mapRuProvenance(
          result.requestSubject.name.provenance,
          result.requestSubject.name.source,
        ),
        result.requestSubject.name.confidence,
      );
      /* Ürünün kendisi model sayılmaz ("tefal tencere": model "tencere").
         Varlık rol kapısı bu kuralı uygular ama o noktada ürün türü henüz
         bilinmiyordu; katalogda olmayan aynı değerli model burada düşer. */
      if (
        modelValue &&
        identityFold(modelValue) === identityFold(productName) &&
        !catalogKnowsModel(brandValue, modelValue, String(result.rawInput ?? ""))
      ) {
        fields.model = unknownField();
      }
    }
  }

  if (isPartSubject) {
    const rawPhrase = String(result.rawInput ?? "");
    const basePart = String(
      result.requestSubject.displayPhrase?.value ??
        result.requestSubject.name?.value ??
        "",
    ).trim();
    let partLabel = basePart;

    /**
     * KULLANICININ YAZDIĞI HEDEF İFADE ÖNCELİKLİDİR (1C).
     *
     * Anlam katmanı parça adını lemma'ya indirger ve konum belirtecini ayrı
     * saklar; ikisi yeniden birleştirilince kullanıcının ARADAKİ sözcükleri
     * düşer. Ölçülen kayıplar: "dış ünite fan motoru" → "dış fan motoru",
     * "güç kartı" → "kart". Kısaltma bir normalizasyon değil KAYIPTIR.
     *
     * Aşağıdaki ham-metin taraması bu kaybı telafi edemiyordu, çünkü
     * indirgenmiş ifade metinde BİTİŞİK geçmiyor. Bunun yerine ilişkinin tek
     * yetkili çözümüne sorulur: bağlacın sağındaki hedef ifade. Hedef,
     * indirgenmiş adın bütün sözcüklerini kapsıyorsa kullanıcının yazdığı
     * hâli kazanır.
     */
    const compatSplit = splitCompatibilityPhrase(rawPhrase);
    const requestedTarget = compatSplit
      ? readRequestedTarget(compatSplit.requested).value
      : null;
    if (basePart && requestedTarget && coversAllTokens(requestedTarget, basePart)) {
      partLabel = requestedTarget;
    } else if (basePart && rawPhrase && !compatSplit) {
      // Bağlaç VARSA ham metin taraması yapılmaz: hedefin nerede başladığını
      // zaten bağlaç söyler. Tarama bağlaçlı metinde kelime ORTASINDAN
      // kesebiliyordu ("paslanmaz" → "anmaz", ölçüldü); güvenli olan,
      // indirgenmiş adı olduğu gibi bırakıp ham hedefi unresolved kaydına
      // düşürmektir.
      // Prefer fuller user wording: "nemlendirme pompası" over stem "pompa"
      const escaped = basePart.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      /* Bütçe sözü parçanın adı değildir: "5.000 TL akü" cümlesinde tarama "TL akü" buluyor, başlık
         "Tl akü" oluyordu (2026-12-05, ölçüldü). Tarama bütçesi örtülmüş metinde yapılır; maske
         uzunluğu korur, konumlar kaymaz. */
      const fuller = maskBudgetPhrase(rawPhrase).match(
        new RegExp(
          `([\\p{L}][\\p{L}\\s]{0,40}?${escaped}[\\p{L}]*)`,
          "iu",
        ),
      );
      // Baştaki bağlaç önce kırpılır, kural ONDAN SONRA uygulanır (KB-11).
      let candidate = stripLeadingConnective(fuller?.[1]?.trim() ?? "");
      /*
        ADET SİPARİŞE AİTTİR, ÜRÜNÜN ADINA DEĞİL (kurucu, 2026-12-01, canlı
        talep). Tarama harfle başlar; "5000 adet karton çanta" cümlesinde
        sayıyı atlayıp "adet karton çanta" buluyor, başlık "Adet karton çanta"
        oluyordu. Ölçüm: "3 tane deri çanta", "20 paket fren balatası", "100
        adet telefon kılıfı" aynı biçimde bozuluyordu. Aday bir adet öbeğinin
        içinden başlıyorsa öbek addan kırpılır.

        İlk düzeltme canlıda tutmadı (aynı gün ölçüldü): sayfa sayıyı binlik
        noktayla yazar ("5.000 adet karton çanta") ve kırpma noktayı cümle
        sonu sanıyordu. Sınama cümleleri noktasız yazılmıştı.
      */
      const candidateStart =
        candidate && fuller?.index != null ? rawPhrase.indexOf(candidate, fuller.index) : -1;
      const count =
        candidateStart >= 0
          ? classifyNumbers(rawPhrase).find(
              (n) =>
                n.role === "QUANTITY" &&
                n.index <= candidateStart &&
                candidateStart < n.index + n.raw.length,
            )
          : undefined;
      if (count) {
        /* Adet öbeği nerede bitiyorsa ad orada başlar; öbeği sayı okuyucu
           (`classifyNumbers`) çizer, binlik noktalı yazım dahil ("5.000 adet").
           "5 bin adet" yazımında öbekten sonra kalan birim sözcüğü de düşer. */
        const withoutCount = candidate
          .slice(count.index + count.raw.length - candidateStart)
          .replace(/^\s*(?:adet|tane)\s+/iu, "")
          .trim();
        if (withoutCount && coversAllTokens(withoutCount, basePart)) {
          candidate = withoutCount;
        }
      }
      if (
        candidate &&
        candidate.length > basePart.length &&
        isCleanEnrichedPartLabel(candidate, result.requestSubject)
      ) {
        partLabel = candidate;
      }
    }
    partLabel = cleanRequestedPartLabel(
      partLabel.replace(/^\s*için\s+/iu, "").trim(),
      rawPhrase,
    );
    if (partLabel) {
      fields.part = valueField(
        partLabel,
        mapRuProvenance(
          result.requestSubject.displayPhrase?.provenance ??
            result.requestSubject.name?.provenance,
          result.requestSubject.displayPhrase?.source ??
            result.requestSubject.name?.source,
        ),
      );
    }

    if (result.requestSubject.position?.value) {
      fields.partPosition = valueField(
        String(result.requestSubject.position.value),
        mapRuProvenance(
          result.requestSubject.position.provenance,
          result.requestSubject.position.source,
        ),
      );
    }
  }

  if (result.quantity?.value?.value != null) {
    const qtyText = statedQuantityText(result.rawInput, result.quantity.value);
    fields.quantity = valueField(
      qtyText,
      mapRuProvenance(result.quantity.provenance, result.quantity.source),
    );
    /**
     * ÇEKİNCELİ SAYI KESİN SAYI DEĞİLDİR (KB-15).
     *
     * "Yaklaşık 1000 adet" ile "1000 adet" aynı statüyü taşıyamaz: değer
     * korunur (kullanıcı bir büyüklük söyledi) ama kesin cevap sayılmaz.
     * Çekince kalıpları burada tanımlanmaz, tek yetkiliden sorulur.
     */
    if (isHedgedExpression(raw, qtyText)) {
      fields.quantity = { ...fields.quantity, strength: "PREFERRED" };
    }
  } else {
    fields.quantity = fields.quantity ?? unknownField();
  }

  if (result.attributes.color) {
    fields.color = valueField(
      flattenUnknown(result.attributes.color.value),
      mapRuProvenance(
        result.attributes.color.provenance,
        result.attributes.color.source,
      ),
    );
  } else {
    fields.color = fields.color ?? unknownField();
  }

  // Field-scoped ANY post-process
  const bindings = extractFieldScopedAny(raw);
  let withAny = applyAnyBindingsToFields(fields, bindings);

  // Phase 2 — apply Single Brain constraint bundle (additive)
  withAny = applyConstraintBundleToFields(withAny, result.constraints);
  if (result.quantity?.value && fields.quantity?.kind === "VALUE") {
    withAny.quantity = fields.quantity;
  }

  // If brand is ANY, drop conflicting concrete brand from weak identity
  if (withAny.brand?.kind === "ANY") {
    // keep ANY
  }

  /* Talep türü, cümlenin güvenli yeniden ifadesiyse kapatılır — karar tek
     yetkili deriveExplicitNeedType'tadır (D1 kanıt oraklı da AYNI fonksiyonu
     çağırır; ikinci bir karar kopyası yoktur). */
  {
    const cur = withAny.needType;
    const canSeed =
      !cur || cur.kind === "UNKNOWN" || cur.provenance === "INFERRED";
    const seed = canSeed ? deriveExplicitNeedType(result) : null;
    if (seed) {
      withAny.needType = valueField(seed.value, "EXPLICIT_TEXT", 0.85, seed.evidence);
    }
  }

  // Technology hardware demand → needType/solutionType for Step-2 filters
  const taxId = productHint?.taxonomyNodeId ?? "";
  const pt =
    withAny.productType?.kind === "VALUE"
      ? String(withAny.productType.value)
      : productHint?.productType ?? "";
  // Tek otorite: motorun donanım sinyali (drone/kamera/kulaklık… dahil).
  const isTechHardware =
    taxId.startsWith("tax:technology:donanim:") ||
    TECH_HARDWARE_SIGNAL.test(`${pt} ${raw}`);
  if (isTechHardware) {
    if (
      !withAny.needType ||
      withAny.needType.kind === "UNKNOWN" ||
      (withAny.needType.kind === "VALUE" &&
        withAny.needType.value === "software" &&
        withAny.needType.provenance === "INFERRED")
    ) {
      withAny.needType = valueField("hardware", "INFERRED", 0.9, [
        "tech-hardware-seed",
      ]);
    }
    if (
      (!withAny.solutionType || withAny.solutionType.kind === "UNKNOWN") &&
      pt
    ) {
      /**
       * ÇÖZÜM/ÜRÜN, ÜRÜN ALANININ AYNASIDIR (kurucu, 2026-09-01):
       * kullanıcı ürünü zaten yazdıysa ("televizyon") aynı bilgi ikinci
       * kez SORULMAZ. productType açık beyansa solutionType da aynı
       * sözcükle açık beyandır (kanıt: kullanıcının kendi sözcüğü metinde);
       * yalnız gerçekten çıkarımsa (ürün türü tahminse) öneri olarak kalır.
       */
      const ptProv = withAny.productType?.provenance;
      const ptExplicit =
        withAny.productType?.kind === "VALUE" &&
        (ptProv === "EXPLICIT_TEXT" || ptProv === "EXPLICIT_BROWSE");
      withAny.solutionType = valueField(
        pt,
        ptExplicit ? "EXPLICIT_TEXT" : "INFERRED",
        0.85,
        ptExplicit ? [pt] : ["tech-solution-seed"],
      );
    }
  }

  // Furniture home leaf → usageArea Ev (publish/filter comfort)
  /* Yalnız mobilya talebinde: "arabaya paspas" otomotivde kalırken kart "Kullanım alanı: Ev" diyordu
     (2026-12-05, ölçüldü); ürün ipucu adın mobilya yaprağını bulur, talebin kökünü değil. */
  const furnitureRequest = !result.category.value || result.category.value === "furniture";
  if (!furnitureRequest) {
    /* kullanım alanı çıkarımı yapılmaz */
  } else if (
    taxId.includes(":ev-mobilyasi:") ||
    (withAny.furnitureType?.kind === "VALUE" &&
      !/ofis|toplantı|makam|çalışma/i.test(
        String(withAny.furnitureType.value ?? ""),
      ))
  ) {
    if (!withAny.usageArea || withAny.usageArea.kind === "UNKNOWN") {
      withAny.usageArea = valueField("Ev", "INFERRED", 0.8, [
        "furniture-home-usage",
      ]);
    }
  } else if (
    taxId.includes(":ofis-mobilyalari:") &&
    (!withAny.usageArea || withAny.usageArea.kind === "UNKNOWN")
  ) {
    withAny.usageArea = valueField("Ofis", "INFERRED", 0.8, [
      "furniture-office-usage",
    ]);
  }

  // RE Residans spelling → Rezidans
  if (
    withAny.propertyType?.kind === "VALUE" &&
    /^residans$/i.test(String(withAny.propertyType.value ?? "").trim())
  ) {
    withAny.propertyType = {
      ...withAny.propertyType,
      value: "Rezidans",
    };
  }

  /**
   * AÇIK KULLANICI BEYANI KANONİK ALANA YAZILIR (T7/T9, 2026-08-29).
   *
   * Ölçüldü: kullanıcı "bütçem 25.000 TL" ya da "İstanbul Kadıköy'de"
   * yazdığında bu bilgi YALNIZ `understanding` içinde kalıyor, kanonik
   * `fields` içinde karşılığı olmuyordu. Sonuç iki ayrı otoriteydi: yayın
   * kapısı taslak dizesini, `isFieldSatisfied` ise kanonik alanı okuyordu.
   * Burada tek bir kural var — beyan AÇIKÇA kullanıcıya aitse (USER_EXPLICIT)
   * kanonik alan üretilir; ÇIKARIM asla üretmez (KB-17).
   */
  /**
   * AÇIK KULLANICI BÜTÇESİ KANONİK CEVAPTIR (T9, kurucu kararı 2026-08-29).
   *
   * "Bütçem 25.000 TL" yazan kişi bir sayı BEYAN etmiştir; bu bir öneri
   * değildir. Kanonik `fields.budget` üretilir ki yayın kapısı ile
   * `isFieldSatisfied` AYNI alanı okusun — iki ayrı otorite kalmasın.
   * Yalnız modelin TAHMİN ettiği bütçe bu yoldan geçemez: koşul kaynağın
   * açıkça kullanıcı olmasını (`USER_EXPLICIT` / `EXPLICIT`) şart koşar,
   * böylece çıkarım sızıntısı sıfır kalır (KB-17).
   */
  const locationDisplay = locationDisplayFromUnderstanding(result);
  if (locationDisplay && (!withAny.city || withAny.city.kind === "UNKNOWN" || (withAny.city.kind === "VALUE" && withAny.city.provenance === "EXPLICIT_TEXT"))) {
    const city = result.location?.city;
    const district = result.location?.district;
    const catalogCompletion = city?.source === "GEO_CATALOG";
    withAny.city = {
      ...valueField(locationDisplay, catalogCompletion ? "CATALOG_ENRICHED" : "EXPLICIT_TEXT", 0.95,
        [...(city?.evidence ?? []), ...(district?.evidence ?? [])]),
      components: {
        ...(city?.value ? { province: { value: city.value, source: city.source, evidence: city.evidence } } : {}),
        ...(district?.value ? { district: { value: district.value, source: district.source, evidence: district.evidence } } : {}),
      },
    };
  }
  /**
   * ÇEKİNCELİ RAKAM BEYAN DEĞİLDİR (2026-09-25, ölçümle eklendi).
   *
   * Bu kapı "açık beyan" ile "çıkarım"ı ayırıyordu ama ÜÇÜNCÜ hâli hiç
   * sormuyordu: kullanıcı rakamı yazıp onu REDDEDİYOR olabilir. Ölçüldü
   * (`verify-answer-authority-traps-v1`, e-butce-10): "Masa arıyorum, 5000
   * TL'ye kadar diyemem henüz" cümlesinde bütçe 5.000 TL / EXPLICIT_TEXT
   * yazılıyor ve bütçe sorusu KAPANIYORDU — oysa cümle tam tersini söylüyor.
   *
   * ÖLÇÜT DAR SEÇİLDİ VE BU SINIR ÖLÇÜMLE ÇİZİLDİ. İlk denemede geniş çekince
   * ölçütü (`isHedgedExpression`) bağlandı ve `verify-maira-answer-contract-v1`
   * KIRMIZI verdi: "Buzdolabı arıyorum, 15.000 lira civarı" kanonik alana
   * yazılmıyordu. YAKLAŞIKLIK BİR REDDETME DEĞİLDİR — bir bütçe doğası gereği
   * yaklaşıktır ve kurucunun T9 kararı "civarı"yı kanonik cevap sayar. Bu
   * yüzden aynı otoriteye DAR soru soruluyor (`isRefusedValueExpression`:
   * belirsizlik, yetersizlik eki, seçenekli soru, isteğe bağlılık). Span
   * olarak kullanıcının yazdığı rakam verilir, böylece cümlenin BAŞKA bir
   * yerindeki çekince bütçeyi zayıflatmaz.
   */
  const budgetSignal = result.budget;
  const budgetSpanInText = (() => {
    const max = budgetSignal?.value?.max ?? budgetSignal?.value?.min ?? null;
    if (max == null) return null;
    const plain = String(max);
    if (raw.includes(plain)) return plain;
    const grouped = plain.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return raw.includes(grouped) ? grouped : null;
  })();
  const budgetIsRefused = budgetSpanInText
    ? isRefusedValueExpression(raw, budgetSpanInText)
    : false;
  if (
    budgetSignal?.value &&
    (budgetSignal.source === "USER_EXPLICIT" ||
      budgetSignal.provenance === "EXPLICIT") &&
    (budgetSignal.value.max != null || budgetSignal.value.min != null) &&
    (!withAny.budget || withAny.budget.kind === "UNKNOWN") &&
    !budgetIsRefused &&
    (budgetLooksLikeMoneyInText(raw) || understandingReadMoney(result, raw))
  ) {
    const display = budgetDisplayFromUnderstanding(result);
    if (display) {
      withAny.budget = valueField(
        display,
        "EXPLICIT_TEXT",
        budgetSignal.confidence ?? 0.9,
        budgetSignal.evidence ?? ["budget"],
      );
    }
  }

  /**
   * METİNDE YAZILAN ZAMAN KANONİK CEVAPTIR (D-0030, 2026-09-23).
   *
   * Bütçeyle tam olarak aynı kural: kullanıcı "iki hafta içinde lazım"
   * yazdıysa zaman sorusunu CEVAPLAMIŞTIR. Ölçüldü (A-Z koşusu): 240 vakanın
   * 76'sında bu cevap görülmeyip soru yine soruluyordu.
   *
   * Değer `EXPLICIT_TEXT` kanıtıyla yazılır — çıkarım değil, kullanıcının
   * kendi cümlesidir; bu yüzden soruyu kapatmaya YETKİLİDİR (KB-17) ve özet
   * kartında düzenlenebilir olarak görünür. Zaten dolu bir alanın üstüne
   * YAZMAZ: kullanıcı ekranda bir cevap verdiyse o cevap metnin önündedir.
   */
  const statedDeadline = readStatedDeadline(raw);
  if (statedDeadline && (!withAny.delivery || withAny.delivery.kind === "UNKNOWN")) {
    withAny.delivery = valueField(
      statedDeadline.display,
      "EXPLICIT_TEXT",
      0.9,
      statedDeadline.evidence,
    );
  }

  /**
   * ESKİ NOT (kapandı 2026-08-29).
   *
   * Açıkça yazılan bütçeyi kanonik `fields.budget` olarak yazmak T9'ü yeşile
   * çeviriyor, ama ölçüldü ki mevcut ve YEŞİL olan bir kuralı bozuyor:
   * `verify-common-field-response-v1` "dokunulmamış ortak alan sunucuya
   * constraint/attribute olarak sızmamalı" diyor. Kanonik alan üretilince
   * bütçe, kullanıcı onaylamadan sunucu yüküne geçiyordu. Karar alınmadan
   * yazılmaz; seçenekler rapordadır.
   */
  /* "Peugeot 2008"deki 2008 modeldir, model yılı değildir. Model olarak
     okunan sayı yıl alanına da yazıldıysa: metinde başka bir yıl varsa
     ("Peugeot 2008 arıyorum 2020 model") yıl odur, yoksa yıl bilinmiyor. */
  if (
    withAny.model.kind === "VALUE" &&
    withAny.modelYear?.kind === "VALUE" &&
    /^(19|20)\d{2}$/.test(String(withAny.model.value)) &&
    String(withAny.modelYear.value) === String(withAny.model.value)
  ) {
    const years = (raw.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g) ?? []);
    const modelToken = String(withAny.model.value);
    const modelSeen = years.filter((year) => year === modelToken).length;
    const otherYear = years.find((year) => year !== modelToken);
    if (otherYear) withAny.modelYear = { ...withAny.modelYear, value: otherYear };
    else if (modelSeen === 1) withAny.modelYear = unknownField();
  }
  return withAny;
}

function requiresProductContext(result: RequestUnderstandingResult): boolean {
  return result.category.value == null && (result.category.evidence ?? []).includes(MISSING_PRODUCT_CONTEXT);
}

function taxonomyFromUnderstanding(
  result: RequestUnderstandingResult,
  fields: Record<string, CanonicalFieldState>,
): { categoryId: string | null; subcategorySlug: string | null; taxonomyNodeId: string | null } {
  // Örneğin "priz anahtar" için tek başına "anahtar" otomotiv kanıtı değildir.
  if (requiresProductContext(result)) {
    return { categoryId: null, subcategorySlug: null, taxonomyNodeId: null };
  }
  const schema = resolveSchemaCategory(result);
  let categoryId =
    result.category.status !== "UNKNOWN" && result.category.value
      ? result.category.value
      : schema.confident && schema.categoryId
        ? schema.categoryId
        : null;

  const productHint = resolveProductHint(result);
  let taxonomyNodeId = productHint?.taxonomyNodeId ?? null;
  let subcategorySlug: string | null = null;

  // Tavan/bagaj sistemleri is a curated automotive accessory leaf. The
  // phrase is also noisy in generic role vocabulary (and was previously
  // falling back to the broad PART -> Yedek Parça route), so pin the exact
  // taxonomy leaf before the generic automotive subject fallback below.
  if (
    categoryId === "automotive" &&
    /tavan\s+bagaj|bagaj\s+sistemi/iu.test(result.rawInput ?? "")
  ) {
    taxonomyNodeId =
      "tax:automotive:diger:diger-otomotiv:aksesuar:tavan-bagaj-sistemleri";
    subcategorySlug = "diger";
  }

  if (taxonomyNodeId) {
    const node = getTaxonomyNode(taxonomyNodeId);
    if (node) {
      // Kurucu (2026-08-23): servis niyeti Hizmetler'e yönlendiyse ürün
      // düğümü (kombi → beyaz eşya) kategoriyi geri EZEMEZ.
      const serviceRouted =
        result.category.value === "services" &&
        (result.category.evidence ?? []).includes(
          "service-intent-routes-to-services",
        );
      /**
       * TEK BEYİN KATEGORİ OTORİTESİDİR (98+ Faz I, 2026-09-01). Ham
       * metinden ikinci kez çözülen ürün ipucu, beynin karara bağladığı
       * kategoriden FARKLI bir kategoriye işaret ediyorsa state'i o yöne
       * çeviremez — aksi RC ayrışması üretir. Ölçüldü: "Muhasebe yazılımı
       * lisansı arıyorum" beyinde technology iken ipucu services/danışmanlık
       * düğümüyle state'i services'e çekiyor, kullanıcıya hizmet soruları
       * geliyordu. İpucu yalnız AYNI kategori içinde düğüm/alt-kategori
       * inceltir; kategori bilinmiyorsa (UNKNOWN) boşluğu doldurabilir.
       */
      const brainCategory =
        result.category.status !== "UNKNOWN" ? result.category.value : null;
      const crossCategoryHint =
        Boolean(brainCategory) && node.categoryId !== brainCategory;
      if (serviceRouted || crossCategoryHint) {
        taxonomyNodeId = null;
      } else {
        categoryId = node.categoryId;
        subcategorySlug = node.subcategoryId ?? null;
        if (
          node.categoryId === "real-estate" &&
          node.nodeType === "PRODUCT_TYPE" &&
          (!fields.propertyType || fields.propertyType.kind === "UNKNOWN")
        ) {
          fields.propertyType = valueField(
            node.canonicalName,
            "EXPLICIT_TEXT",
            0.85,
            ["taxonomy-property-type"],
          );
        }
      }
    }
  } else if (fields.productType?.kind === "VALUE" && fields.productType.value) {
    // leave as-is
  }

  // Automotive subcategory from needType / subject (not always yedek-parça)
  if (categoryId === "automotive" && !subcategorySlug) {
    const need =
      fields.needType?.kind === "VALUE" && fields.needType.value
        ? fields.needType.value
        : null;
    const subject = result.requestSubject.kind.value;
    if (need === "part" || subject === "PART" || subject === "ACCESSORY") {
      subcategorySlug = "yedek-parca";
    } else if (need === "service" || subject === "SERVICE") {
      subcategorySlug = "arac-bakim";
    } else if (need === "tire") {
      subcategorySlug = "lastik-ve-jant";
    } else if (
      need === "vehicle" ||
      subject === "VEHICLE"
    ) {
      // Araç kiralayanı satın alma dalına ve onun seçeneklerine yönlendirme.
      if (result.intent.value !== "RENT") subcategorySlug = "arac-satin-alma";
    }
  }

  // Real-estate: listingType + property hint → subcategory / taxonomy leaf
  if (categoryId === "real-estate") {
    const listing = (
      fields.listingType?.kind === "VALUE" && fields.listingType.value
        ? fields.listingType.value
        : ""
    ).toLocaleLowerCase("tr-TR");
    const raw = (result.rawInput ?? "").toLocaleLowerCase("tr-TR");
    const propHint = (
      fields.propertyType?.kind === "VALUE" && fields.propertyType.value
        ? fields.propertyType.value
        : result.requestSubject.name?.value
          ? String(result.requestSubject.name.value)
          : ""
    ).toLocaleLowerCase("tr-TR");

    if (!subcategorySlug) {
      if (/\b(arsa|tarla)\b/.test(raw) || propHint.includes("arsa") || propHint.includes("tarla")) {
        subcategorySlug = "arsa";
      } else if (
        /\b(devre\s+mülk|devre\s+mulk|devren\s+işyeri|devren\s+isyeri|müştemilat|mustemilat|kooperatif\s+hissesi|turistik\s+tesis)\b/.test(raw) ||
        /\b(devre\s+mülk|devre\s+mulk|devren\s+işyeri|devren\s+isyeri|müştemilat|mustemilat|kooperatif\s+hissesi|turistik\s+tesis)\b/.test(propHint)
      ) {
        subcategorySlug = "diger";
      } else if (
        /\b(dükkan|dukkan|mağaza|magaza|ofis|plaza|işyeri|isyeri|depo|antrepo|fabrika|imalathane|otel|apart|avm)\b/.test(raw) ||
        /\b(dükkan|dukkan|mağaza|magaza|ofis|plaza|işyeri|isyeri|depo|antrepo|fabrika|imalathane|otel|apart|avm)\b/.test(propHint)
      ) {
        subcategorySlug = "ticari-gayrimenkul";
      } else if (listing.includes("kiralık") || /\bkiralık\b/.test(raw)) {
        subcategorySlug = "kiralik-konut";
      } else if (listing.includes("satılık") || /\bsatılık\b/.test(raw)) {
        subcategorySlug = "satilik-konut";
      } else if (
        /\b(daire|villa|rezidans|konut|ev|stüdyo|studyo|dubleks)\b/.test(raw) ||
        /\b(daire|villa|ev)\b/.test(propHint)
      ) {
        subcategorySlug =
          result.intent.value === "RENT" ? "kiralik-konut" : "satilik-konut";
      }
    }

    if (!taxonomyNodeId && subcategorySlug) {
      const foldedPropertyHint = foldPartToken(propHint);
      const foldedRaw = foldPartToken(raw);
      const hasPropertyPhrase = (...phrases: string[]) =>
        phrases.some((phrase) => {
          const foldedPhrase = foldPartToken(phrase);
          return (
            foldedHasWord(foldedPropertyHint, foldedPhrase) ||
            foldedHasWord(foldedRaw, foldedPhrase)
          );
        });
      const typeToken =
        hasPropertyPhrase("devre mülk", "devre mulk")
          ? "devre mülk"
          : hasPropertyPhrase("devren işyeri", "devren isyeri")
          ? "devren işyeri"
          : hasPropertyPhrase("müştemilat", "mustemilat")
            ? "müştemilat"
            : hasPropertyPhrase("kooperatif hissesi")
              ? "kooperatif hissesi"
              : hasPropertyPhrase("turistik tesis")
                ? "turistik tesis"
                : hasPropertyPhrase("plaza ofisi")
                  ? "plaza ofisi"
                  : hasPropertyPhrase("dükkan", "dukkan", "mağaza", "magaza")
            ? "dükkan / mağaza"
            : hasPropertyPhrase("depo", "antrepo")
              ? "depo / antrepo"
              : hasPropertyPhrase("fabrika", "imalathane")
                ? "fabrika / imalathane"
                : hasPropertyPhrase("avm ünitesi", "avm unitesi")
                  ? "avm ünitesi"
                  : hasPropertyPhrase("otel", "apart")
                    ? "otel / apart"
                    : hasPropertyPhrase("ofis")
                      ? "ofis"
                      : hasPropertyPhrase("yalı dairesi", "yali dairesi")
                        ? "yalı dairesi"
                        : hasPropertyPhrase("çiftlik evi", "ciftlik evi")
                          ? "çiftlik evi"
                          : hasPropertyPhrase("müstakil", "mustakil")
                            ? "müstakil ev"
                            : hasPropertyPhrase("köşk", "kosk")
                              ? "köşk & konak"
                              : hasPropertyPhrase("daire")
                                ? "daire"
                                : hasPropertyPhrase("rezidans", "residans")
                                  ? "rezidans"
                                  : hasPropertyPhrase("villa")
                                    ? "villa"
                                    : hasPropertyPhrase("yalı", "yali")
                                      ? "yalı"
                                      : propHint.trim() &&
                                      !/^(gayrimenkul|emlak|konut|ev)$/i.test(propHint.trim())
                                        ? propHint.trim()
                                        : null;
      if (typeToken) {
        const hit = findTaxonomyTypeUnderSubcategory(
          "real-estate",
          subcategorySlug,
          typeToken,
        );
        if (hit) {
          taxonomyNodeId = hit.id;
          if (!fields.propertyType || fields.propertyType.kind === "UNKNOWN") {
            fields.propertyType = valueField(
              hit.canonicalName,
              "EXPLICIT_TEXT",
              0.85,
              ["taxonomy-property-type"],
            );
          }
        }
      }
    }
  }

  // Appliances vacuum / appliance leaves → stay on appliances
  // (servis niyeti Hizmetler'e yönlendiyse bu sabitleme de devre dışıdır)
  const serviceRoutedToServices =
    result.category.value === "services" &&
    (result.category.evidence ?? []).includes(
      "service-intent-routes-to-services",
    );
  if (
    !serviceRoutedToServices &&
    (!result.category.value ||
      result.category.value === "appliances" ||
      productHint?.taxonomyNodeId?.startsWith(`tax:${result.category.value}:`)) &&
    (productHint?.taxonomyNodeId?.startsWith("tax:appliances:") ||
      productHint?.productType === "supurge")
  ) {
    categoryId = "appliances";
    if (!taxonomyNodeId && productHint.taxonomyNodeId) {
      taxonomyNodeId = productHint.taxonomyNodeId;
    }
    if (!subcategorySlug && productHint.taxonomyNodeId) {
      if (productHint.taxonomyNodeId.includes(":kucuk-ev-aletleri:")) {
        subcategorySlug = "kucuk-ev-aletleri";
      } else if (
        productHint.taxonomyNodeId.includes(":isitma-sogutma-ve-havalandirma:")
      ) {
        subcategorySlug = "isitma-sogutma-ve-havalandirma";
      } else if (productHint.taxonomyNodeId.includes(":beyaz-esya:")) {
        subcategorySlug = "beyaz-esya";
      }
    }
    if (!subcategorySlug && productHint.productType === "supurge") {
      subcategorySlug = "kucuk-ev-aletleri";
    }
  }

  return {
    categoryId: categoryId ?? null,
    subcategorySlug,
    taxonomyNodeId,
  };
}

/**
 * Merge optional browse field bag (__explicit__* markers) into hybrid fields.
 */
export function mergeBrowseFieldBag(
  fields: Record<string, CanonicalFieldState>,
  browseFields: Record<string, string> | undefined,
  lastUserAction: LastUserAction | undefined,
): Record<string, CanonicalFieldState> {
  if (!browseFields) return fields;
  const next = { ...fields };

  for (const [key, raw] of Object.entries(browseFields)) {
    if (key.startsWith("__explicit__")) continue;
    if (key.endsWith("Id")) continue;
    const explicit = (browseFields[`__explicit__${key}`] ?? "").trim();
    if (!raw?.trim() && !explicit) continue;

    if (isAnySentinel(raw) || raw === FIELD_SENTINEL.ANY) {
      next[key] = {
        kind: "ANY",
        value: null,
        provenance: "EXPLICIT_BROWSE",
        confidence: 1,
        evidence: ["browse:ANY"],
      };
      continue;
    }
    if (isNotApplicableSentinel(raw)) {
      next[key] = {
        kind: "NOT_APPLICABLE",
        value: null,
        provenance: "EXPLICIT_BROWSE",
        confidence: 1,
      };
      continue;
    }

    const incoming: CanonicalFieldState = {
      kind: "VALUE",
      value: raw.trim(),
      provenance: explicit ? "EXPLICIT_BROWSE" : "INFERRED",
      confidence: explicit ? 1 : 0.6,
      evidence: explicit ? ["browse"] : undefined,
    };

    const existing = next[key];
    if (!canApplyField(existing, incoming, lastUserAction ?? "browse")) {
      continue;
    }
    next[key] = incoming;
  }

  return next;
}

/**
 * Last explicit user action wins between EXPLICIT_TEXT and EXPLICIT_BROWSE.
 * Catalog/inferred never overwrite conflicting EXPLICIT.
 */
export function canApplyField(
  existing: CanonicalFieldState | undefined,
  incoming: CanonicalFieldState,
  lastUserAction: LastUserAction,
): boolean {
  if (!existing) return true;
  /**
   * BOŞ UNKNOWN İLE BİLİNÇLİ "BİLMİYORUM" AYNI ŞEY DEĞİLDİR (D3f Dilim 1).
   *
   * Cevaplanmamış alanların varsayılan durumu da `UNKNOWN`tur ve serbestçe
   * doldurulabilir. Ama kullanıcı o soruyu açıkça "Bilmiyorum" diye
   * kapattıysa, Talepo'nun kendi tahmini o cevabın üstüne yazamaz — yazarsa
   * kullanıcı reddettiği tahmini geri almış olur.
   */
  if (existing.kind === "UNKNOWN" && !isDeliberateNonValueAnswer(existing)) {
    return true;
  }

  if (
    incoming.provenance === "INFERRED" ||
    incoming.provenance === "CATALOG_ENRICHED"
  ) {
    if (
      existing.provenance === "EXPLICIT_TEXT" ||
      existing.provenance === "EXPLICIT_BROWSE"
    ) {
      return false;
    }
    if (existing.kind === "ANY" || existing.kind === "NOT_APPLICABLE") {
      return false;
    }
    return true;
  }

  // Incoming is EXPLICIT_*
  if (isDeliberateNonValueAnswer(existing)) {
    /**
     * Bilinçli bir "değer taşımayan" cevabın üstüne YALNIZ yeni bir bilinçli
     * kullanıcı cevabı yazabilir: somut bir değer ya da başka bir değer
     * taşımayan mod. Çıkarım bu kapıya zaten giremez (yukarıda elenir).
     */
    return (
      incoming.kind === "VALUE" ||
      incoming.kind === "ANY" ||
      incoming.kind === "UNKNOWN" ||
      incoming.kind === "NOT_APPLICABLE"
    );
  }

  if (
    existing.provenance === "INFERRED" ||
    existing.provenance === "CATALOG_ENRICHED"
  ) {
    return true;
  }

  // Both explicit — last action wins
  if (
    existing.provenance === "EXPLICIT_TEXT" &&
    incoming.provenance === "EXPLICIT_BROWSE"
  ) {
    return lastUserAction === "browse";
  }
  if (
    existing.provenance === "EXPLICIT_BROWSE" &&
    incoming.provenance === "EXPLICIT_TEXT"
  ) {
    return lastUserAction === "text";
  }

  return true;
}

/**
 * Progressive text rebuild: keep EXPLICIT_BROWSE only.
 * Previous EXPLICIT_TEXT / INFERRED / CATALOG come from the new understanding
 * (stale text-inferred values must not survive when the user deletes them).
 */
const STALE_FOLD: Record<string, string> = {
  ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u",
};
/**
 * YENİ CÜMLE ESKİ TALEBİ SÜRDÜRÜYOR MU? (ölçüldü 2026-12-13)
 *
 * Yeni metinden kategori çıkmadığında önceki talebin kategori düğümü
 * devralınıyordu. Kural tarayarak seçilmiş düğümü korumak için yazılmıştı ama
 * yazıyla gelen düğüme de uygulanıyordu: "mobil uygulama yaptırmak
 * istiyorum" yazılıp sonra kutuya "avukat arıyorum" yazılınca talep
 * Teknoloji'de kalıyordu (canlıda görüldü), "buzdolabı arıyorum" sonrası
 * Beyaz Eşya'da.
 *
 * Düğüm iki durumda devralınır: önceki talepte tarayarak verilmiş bir cevap
 * varsa (kişi kategoriyi kendisi seçti) ya da yeni metin önceki metinle en az
 * bir içerik sözcüğünü paylaşıyorsa (aynı talebin düzeltmesi). İkisi de
 * yoksa bu yeni bir taleptir; kategori boş kalır ve karar anlama katmanına
 * ya da asistana kalır.
 */
const CONTINUITY_STOP_WORDS = new Set([
  "ariyorum", "ariyoruz", "istiyorum", "istiyoruz", "lazim", "gerek",
  "gerekiyor", "ihtiyacim", "ihtiyacimiz", "yaptirmak", "yaptirmak",
  "almak", "satin", "icin", "olsun", "olmasin", "bir", "var", "yok",
  "hizmet", "hizmeti", "firma", "firmasi", "usta", "ustasi", "acil",
  "uygun", "fiyat", "fiyatli", "ucuz", "kaliteli", "tane", "adet",
]);

function continuityTokens(value: string | undefined | null): string[] {
  if (!value) return [];
  return foldForStaleCheck(value)
    .split(/[^a-z0-9]+/u)
    .filter((t) => t.length >= 3 && !CONTINUITY_STOP_WORDS.has(t))
    .map((t) => t.slice(0, 5));
}

function textContinuesPreviousRequest(
  previous: CanonicalRequestState,
  currentRaw: string | undefined | null,
): boolean {
  if (
    Object.values(previous.fields).some(
      (field) => field?.provenance === "EXPLICIT_BROWSE",
    )
  ) {
    return true;
  }
  const current = new Set(continuityTokens(currentRaw));
  if (current.size === 0) return true;
  const before = [
    ...continuityTokens(String(previous.understanding?.rawInput ?? "")),
    ...continuityTokens(previous.lastComposedText),
  ];
  return before.some((t) => current.has(t));
}

function foldForStaleCheck(value: string): string {
  let out = "";
  for (const ch of value.toLocaleLowerCase("tr-TR")) out += STALE_FOLD[ch] ?? ch;
  return out;
}

/**
 * A text-extracted value is a NEW statement only if the user's edit introduced
 * it. If the same wording was already present in the previous raw input, the
 * user edited something else — re-parsing that untouched phrase must not
 * overwrite an explicit answer they gave in the question flow.
 *
 * Bug this kills: user wrote "…ankara civarı", later picked a different city
 * in the question flow, then touched the text once more — the stale "ankara"
 * re-parsed as EXPLICIT_TEXT and clobbered the chosen city.
 */
function isStaleTextRestatement(
  incoming: CanonicalFieldState,
  previousRawInput: string | undefined,
  currentRawInput: string | undefined,
): boolean {
  if (!previousRawInput || !currentRawInput) return false;
  const value =
    incoming.kind === "VALUE" && incoming.value != null
      ? String(incoming.value).trim()
      : "";
  if (!value) return false;
  const needle = foldForStaleCheck(value);
  if (!needle) return false;
  return (
    foldForStaleCheck(previousRawInput).includes(needle) &&
    foldForStaleCheck(currentRawInput).includes(needle)
  );
}

export function mergePreservedBrowseFields(
  fromUnderstanding: Record<string, CanonicalFieldState>,
  previous: Record<string, CanonicalFieldState> | undefined,
  lastUserAction: LastUserAction,
  rawInputs?: { previous?: string; previousComposed?: string; current?: string },
): Record<string, CanonicalFieldState> {
  if (!previous) return fromUnderstanding;

  const next = { ...fromUnderstanding };
  for (const [key, prevField] of Object.entries(previous)) {
    if (prevField.provenance !== "EXPLICIT_BROWSE") continue;
    if (prevField.kind === "UNKNOWN" && !isDeliberateNonValueAnswer(prevField)) continue;

    const incoming = next[key];
    if (!incoming || incoming.kind === "UNKNOWN") {
      next[key] = prevField;
      continue;
    }

    // An unchanged phrase from the old text is not a fresh user statement —
    // the explicit answer (browse/question flow) stays authoritative.
    // Tire-family selections rewrite the displayed subject. Compare against
    // that text so returning to the original "Lastik" after choosing "Jant"
    // is treated as a new family choice, not a replay of the bootstrap text.
    const previousText =
      (key === "productType" || key === "tireItemType") &&
      previous.needType?.value === "tire"
        ? rawInputs?.previousComposed ?? rawInputs?.previous
        : rawInputs?.previous;
    if (
      incoming.provenance === "EXPLICIT_TEXT" &&
      isStaleTextRestatement(incoming, previousText, rawInputs?.current)
    ) {
      next[key] = prevField;
      continue;
    }

    // Incoming may not overwrite browse explicit (e.g. weak inference)
    if (!canApplyField(prevField, incoming, lastUserAction)) {
      next[key] = prevField;
    }
  }
  return next;
}

/**
 * HÂLÂ GEÇERLİ ORTAK CEVAPLARI KORUR (T7, 2026-08-29).
 *
 * Talep metni yeni bir ürüne dönerse tarama sabiti eskir ve bugün TÜM önceki
 * alanlar düşüyor — kullanıcının tıklayarak verdiği konum ve bütçe dâhil.
 * Ölçüldü: `authority = STALE_BROWSE_CLEARED` olduğunda `previous` hiç
 * okunmuyordu.
 *
 * ORTAKLIK KANITI: SORU PROFİLİ DEĞİL, ORTAK ALAN KAYDI (kurucu, 2026-08-29).
 *
 * "Alan yeni kategorinin soru profilinde de var" ortaklık kanıtı DEĞİLDİR:
 * `brand` hem beyaz eşya hem teknoloji profilinde bulunur, ama buzdolabının
 * markası televizyon talebine taşınamaz. Ölçüldü (2026-08-29): profil
 * kesişimi kuralı "Bosch" cevabını televizyona taşıyordu.
 *
 * Ortaklık, ürünün kendi ORTAK ALAN kaydından okunur:
 * `REQUEST_CATEGORIES[].commonFields` — bugün bilgi motoru, öneri motoru,
 * metin bestecisi ve `/talep` ekranı da aynı kaydı okuyor. Burada ikinci bir
 * ortak alan listesi tutulmaz. Bir cevap ancak HEM eski HEM yeni kategoride
 * ortak alansa taşınır; kategoriye özel olanlar (`fridgeType`, `brand`,
 * `model`) kendiliğinden düşer. En son AÇIK beyan kazanır: yeni metin aynı
 * alan için açık bir değer taşıyorsa önceki cevap geri getirilmez.
 */
export function preserveValidCommonBrowseAnswers(
  previousFields: Record<string, CanonicalFieldState> | undefined,
  nextFields: Record<string, CanonicalFieldState>,
  nextCategoryId: string | null,
  nextUnderstanding?: RequestUnderstandingResult | null,
  previousCategoryId?: string | null,
): Record<string, CanonicalFieldState> {
  if (!previousFields || !nextCategoryId) return nextFields;
  /**
   * Kanonik ortak alan anahtarları `CommonFieldKey` birliğidir; burada ise
   * `Object.entries` üzerinden gelen düz `string` anahtarlarla karşılaştırılır.
   * Küme `string` olarak yazılır — karşılaştırma davranışı değişmez, yalnız
   * tür güvenliği sağlanır.
   */
  const commonKeys = (id: string | null | undefined) =>
    new Set<string>(
      (getCategoryById(id ?? "")?.commonFields ?? []).map(
        (f) => f.key,
      ),
    );
  const nextCommon = commonKeys(nextCategoryId);
  const prevCommon = previousCategoryId ? commonKeys(previousCategoryId) : null;
  const stillValid = new Set(
    [...nextCommon].filter((k) => !prevCommon || prevCommon.has(k)),
  );
  const next = { ...nextFields };
  for (const [key, prev] of Object.entries(previousFields)) {
    if (prev.provenance !== "EXPLICIT_BROWSE") continue;
    if (prev.kind === "UNKNOWN" && !isDeliberateNonValueAnswer(prev)) continue;
    if (!stillValid.has(key)) continue;
    /**
     * EN SON AÇIK BEYAN KAZANIR — KANONİK ALAN ÜRETMEDEN.
     *
     * Konum gibi ortak alanların açık beyanı bugün kanonik alan olarak
     * yazılmaz (dokunulmamış ortak alan sunucuya sızmamalı kuralı, ölçüldü
     * 2026-08-29). Bu yüzden "yeni metin bu alanı açıkça değiştiriyor mu"
     * sorusu ANLAMA katmanından okunur; ikinci bir kural kurulmaz.
     */
    if (key === "city") {
      const c = nextUnderstanding?.location?.city;
      if (c?.value && (c.source === "USER_EXPLICIT" || c.provenance === "EXPLICIT")) {
        continue;
      }
    }
    const incoming = next[key];
    const incomingIsExplicit =
      incoming &&
      incoming.kind !== "UNKNOWN" &&
      (incoming.provenance === "EXPLICIT_TEXT" ||
        incoming.provenance === "EXPLICIT_BROWSE");
    if (incomingIsExplicit) continue;
    next[key] = prev;
  }
  return next;
}

/** Only common answers cross a change of product question family. The
 * family and its keys come from the same profiles used by the form. */
function previousFieldsForProduct(
  previous: CanonicalRequestState,
  fresh: Record<string, CanonicalFieldState>,
  understanding: RequestUnderstandingResult,
) {
  if (previous.categoryId === "automotive") return previous.fields;
  const categoryId = taxonomyFromUnderstanding(understanding, fresh).categoryId;
  if (!categoryId || categoryId !== previous.categoryId) return previous.fields;
  const profiles = (fields: Record<string, CanonicalFieldState>, result: RequestUnderstandingResult) => {
    const seeded = seedFieldValuesFromUnderstanding(result);
    const value = (key: string) => fields[key]?.kind === "VALUE" ? fields[key].value : isDeliberateNonValueAnswer(fields[key]) ? null : seeded[key] ?? null;
    const productType = (categoryId === "services" ? value("serviceType") : null) ||
      value("productType") || value("propertyType") || value("applianceType") ||
      value("furnitureType") || value("machineType") || value("babyProductType") || value("kitchenProductType");
    return productType ? listProfilesForCategory({ categoryId, productType, needType: value("needType") }) : null;
  };
  const serviceContext = `${fresh.serviceType?.value ?? ""} ${fresh.productType?.value ?? ""} ${understanding.requestSubject.name?.value ?? ""} ${withoutRejectedRequestClauses(understanding.rawInput)}`;
  const physicalService = categoryId === "services" && !isRemoteEligibleService(serviceContext);
  const explicitOnsite = /\byerinde\b/i.test(withoutRejectedRequestClauses(understanding.rawInput));
  const previousRemote = previous.fields.city?.value === "Uzaktan" || previous.fields.locationMode?.value === "remote";
  const previousFields = previousRemote && (physicalService || explicitOnsite)
    ? Object.fromEntries(Object.entries(previous.fields).filter(([key]) => key !== "city" && key !== "locationMode"))
    : previous.fields;
  const before = profiles(previousFields, previous.understanding);
  const after = profiles(fresh, understanding);
  if (!before || !after) return previousFields;
  const signature = (items: typeof before) => items.map((item) => item.fieldKey).sort().join("|");
  if (signature(before) === signature(after)) return previousFields;
  const common = new Set<string>((getCategoryById(categoryId)?.commonFields ?? []).map((field) => field.key));
  const scoped = new Set(before.map((profile) => profile.fieldKey).filter((key) => !common.has(key)));
  return Object.fromEntries(Object.entries(previousFields).filter(([key]) => !scoped.has(key) || (key === "locationMode" && previousRemote && !physicalService && !explicitOnsite)));
}

export function buildCanonicalRequestState(input: {
  understanding: RequestUnderstandingResult;
  browseFields?: Record<string, string>;
  lastUserAction?: LastUserAction;
  previous?: CanonicalRequestState | null;
  /**
   * When rebuilding from new text: drop stale inferred/EXPLICIT_TEXT from previous,
   * but preserve EXPLICIT_BROWSE unless the new text explicitly conflicts.
   */
  progressiveReset?: boolean;
}): CanonicalRequestState {
  const lastAction =
    input.lastUserAction ?? input.previous?.lastUserAction ?? "text";
  const mapped = mapUnderstandingToFields(input.understanding);
  // A precise taxonomy hint can establish the category after the initial
  // understanding pass (e.g. a generator preceded by its kVA rating). Apply
  // the same need-type authority against that resolved category before merge.
  const mappedCategory = taxonomyFromUnderstanding(input.understanding, mapped).categoryId;
  const currentRaw = withoutRejectedRequestClauses(input.understanding.rawInput);
  const serviceRequest = mappedCategory === "services" || input.understanding.requestSubject.kind.value === "SERVICE" || (mappedCategory === "technology" && TECH_SOFTWARE_SIGNAL.test(currentRaw) && !TECH_HARDWARE_SIGNAL.test(currentRaw));
  if (serviceRequest && isRemoteEligibleService(currentRaw) && /\b(?:uzaktan|online)\b/i.test(currentRaw) && !/\byerinde\b/i.test(currentRaw)) {
    mapped.city = valueField("Uzaktan", "EXPLICIT_TEXT", 0.95, ["uzaktan hizmet"]);
    mapped.locationMode = valueField("remote", "EXPLICIT_TEXT", 0.95, ["uzaktan hizmet"]);
  } else if (serviceRequest && input.previous?.fields.city?.value === "Uzaktan") {
    const city = input.understanding.location?.city;
    if (city?.value && (city.provenance === "EXPLICIT" || city.source === "USER_EXPLICIT")) {
      mapped.city = valueField(String(city.value), "EXPLICIT_TEXT", city.confidence, city.evidence);
    }
  }
  if (serviceRequest && /\byerinde\b/i.test(currentRaw)) {
    mapped.locationMode = valueField("onsite", "EXPLICIT_TEXT", 0.95, ["yerinde hizmet"]);
  }
  if (mappedCategory && (!mapped.needType || mapped.needType.kind === "UNKNOWN")) {
    const seed = deriveExplicitNeedType(input.understanding, mappedCategory);
    if (seed) mapped.needType = valueField(seed.value, "EXPLICIT_TEXT", 0.85, seed.evidence);
  }
  let fields = mergeBrowseFieldBag(mapped, input.browseFields, lastAction);

  // Progressive text path: preserve browse pins; never keep stale text inference
  if (input.progressiveReset && input.previous?.fields) {
    fields = mergePreservedBrowseFields(
      fields,
      previousFieldsForProduct(input.previous, fields, input.understanding),
      lastAction,
      {
        previous: input.previous.understanding?.rawInput,
        previousComposed: input.previous.lastComposedText,
        current: input.understanding.rawInput,
      },
    );
  }

  const tax = taxonomyFromUnderstanding(input.understanding, fields);

  // Browse-selected taxonomy leaf survives progressive text if still same category
  let taxonomyNodeId = tax.taxonomyNodeId;
  let subcategorySlug = tax.subcategorySlug;
  let categoryId = tax.categoryId;
  if (
    input.progressiveReset &&
    input.previous?.taxonomyNodeId &&
    !taxonomyNodeId &&
    (tax.categoryId
      ? !input.previous.categoryId || tax.categoryId === input.previous.categoryId
      : textContinuesPreviousRequest(input.previous, input.understanding.rawInput))
  ) {
    taxonomyNodeId = input.previous.taxonomyNodeId;
    subcategorySlug = subcategorySlug ?? input.previous.subcategorySlug;
    categoryId = categoryId ?? input.previous.categoryId;
  }

  /**
   * SEÇENEK BAĞLAMASI ÇÖZÜLMÜŞ KATEGORİYLE TEKRARLANIR (KB-15).
   *
   * `mapUnderstandingToFields` bağlamayı anlama katmanının kendi kategori
   * kararıyla yapar; o karar `UNKNOWN` olabilir ("Klinik için steril eldiven
   * arıyorum" ölçüldü: `understanding.category = null`, besteci `health`).
   * O durumda kanonik seçenek kaydı hiç okunmuyor ve kullanıcının yazdığı
   * değer alana bağlanmıyordu. Bağlayıcı yalnız BOŞ alanları doldurduğu için
   * ikinci çağrı güvenlidir; dolu ya da tarayarak seçilmiş alanlara dokunmaz.
   */
  if (categoryId) {
    bindWrittenOptionValues(
      fields,
      categoryId,
      String(input.understanding.rawInput ?? ""),
    );
  }

  // "Ev/konut" identifies housing, not an apartment subtype. A taxonomy
  // alias must not make this narrower than the user's actual subject.
  // YAZDIĞINI SORMA (kurucu, 2026-09-12; 2026-11-30 ölçüldü): "Satılık
  // müstakil ev arıyorum" yazana tür yine soruluyordu, çünkü bu sıfırlama
  // kişinin kendi yazdığı "müstakil"i de siliyordu. Tür, metinde yazılı
  // sözcüklerden geliyorsa kalır; yalnız takma addan gelen daraltma
  // ("2+1 ev" → Daire) sıfırlanır.
  const propertyTypeWritten = (() => {
    const pt = fields.propertyType?.kind === "VALUE" ? String(fields.propertyType.value ?? "") : "";
    const fold = (v: string) => v.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
    const words = fold(pt).split(/[^\p{L}\p{N}]+/u).filter((w) => w && w !== "ev" && w !== "konut");
    const raw = fold(currentRaw);
    return words.length > 0 && words.every((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w}`, "u").test(raw));
  })();
  if (categoryId === "real-estate" && /^(ev|konut)$/iu.test(String(input.understanding.requestSubject.name?.value ?? "")) && fields.propertyType?.provenance !== "EXPLICIT_BROWSE" && !propertyTypeWritten) {
    fields.propertyType = unknownField();
    taxonomyNodeId = null;
  }

  // “Sıfır bina” emlakta ürün kondisyonu değildir. Seçenek bağlayıcısı
  // etiketteki kısa “sıfır” sözcüğünü tek başına yakalasa bile, burada onu
  // yeni bina tercihinin kanonik değerine çeviririz.
  if (
    categoryId === "real-estate" &&
    fields.newBuildPreference?.kind === "VALUE" &&
    /^(sıfır|sifir|yeni)$/i.test(
      String(fields.newBuildPreference.value ?? "").trim(),
    )
  ) {
    fields.newBuildPreference = {
      ...fields.newBuildPreference,
      value: "Yeni bina şart",
      canonicalValue: "Yeni bina şart",
    };
  }

  /* Metinden AZ ÖNCE çözülen açık beyan bayat sayılmaz — bkz.
     stripIncompatibleDomainFields (98+ Faz I). */
  fields = stripIncompatibleDomainFields(fields, categoryId, {
    preserveExplicitText: true,
    previousFields: input.progressiveReset ? input.previous?.fields : undefined,
  });
  fields = dropOrphanPart(
    fields,
    categoryId,
    input.understanding.requestSubject?.kind?.status === "CONFIDENT",
    (input.understanding.requestSubject?.kind?.evidence ?? []).includes("open-world-part"),
    String(input.understanding.rawInput ?? ""),
  );
  fields = dropUnhostedHomePart(
    fields,
    categoryId,
    input.understanding.category?.status === "CONFIDENT",
    String(input.understanding.rawInput ?? ""),
  );
  fields = dropModifierProduct(fields, String(input.understanding.rawInput ?? ""));

  return {
    version: "hybrid-v1",
    understanding: input.understanding,
    fields,
    categoryId,
    subcategorySlug,
    taxonomyNodeId,
    lastUserAction: input.lastUserAction ?? input.previous?.lastUserAction,
    naturalTextDirty: true,
    lastComposedText: input.previous?.lastComposedText,
    syncGeneration: (input.previous?.syncGeneration ?? 0) + 1,
  };
}

/**
 * NEYİN PARÇASI OLDUĞU BİLİNMEYEN ŞEY "YEDEK PARÇA" DEĞİLDİR (kurucu,
 * 2026-12-01, canlı kart). "karton çanta" yazınca kartta "Talep türü: Yedek
 * parça" ve "Parça: karton çanta" çıkıyordu: "çanta", "kapak", "disk" parça
 * sözlüğündedir ve tek başlarına parça okunur. Ölçüm, 473 taze cümle:
 * kategorisi olmayan 10 talep "yedek parça" etiketi taşıyordu ("okul
 * çantası", "sırt çantası", "harici disk 2 tb", "rulman", "1000 parça
 * puzzle"; "halı ... salon için gri" cümlesinde parça "gri" idi).
 *
 * Parça bir şeyin parçasıdır. Etiket üç durumda kalır: talep otomotivdedir
 * (akü, balata, rulman orada kendi başına parçadır), ait olduğu şey
 * adlandırılmıştır (ürün, marka, model) ya da kişi ona kendisi parça demiştir
 * ("torna tezgahı için yedek parça", Yedek parça seçeneği). Öbür durumda o
 * şey bir üründür: adı ürün alanına geçer, parça ve talep türü alanları düşer.
 * Ad güvenilir değilse ("parça", ya da "için" kalıbından tahmin edilmiş bir
 * sözcük) ürün alanı yazılmaz: kök de bilinmiyorsa etiket düşer ve adı
 * kişinin kendi cümlesi taşır; kök biliniyorsa hiçbir şey değişmez. Kişi
 * sonradan Otomotiv'i seçerse durum yeniden kurulur ve etiket geri gelir.
 *
 * İlk yazımda kural daha genişti ve 734 cümlelik karşılaştırmada üç "X için
 * yedek parça" cümlesinin etiketini, bir yazılım modülünün adını siliyordu;
 * daraltma o ölçümden gelir (2026-12-01).
 *
 * Otomotiv istisnası bugün ölçülebilir bir fark yaratmıyor: istisna
 * kaldırıldığında 748 cümlede ve 16 yalın parça adında hiçbir alan değişmedi
 * (otomotivde ürün alanı katalogdan dolar ya da ad güvenilir sayılmaz). Satır
 * bir niyet beyanı olarak duruyor; mutasyonla kanıtlı değildir.
 */
function dropOrphanPart(
  fields: CanonicalRequestState["fields"],
  categoryId: string | null | undefined,
  partIsCertain: boolean,
  partIsGuessed: boolean,
  rawInput: string,
): CanonicalRequestState["fields"] {
  const text = (key: string) => {
    const field = (fields as Record<string, { kind?: string; value?: unknown } | undefined>)[key];
    return field?.kind === "VALUE" ? String(field.value ?? "").trim() : "";
  };
  if (text("needType") !== "part" || categoryId === "automotive") return fields;
  const part = text("part").toLocaleLowerCase("tr-TR");
  const parent = ["productType", "brand", "model", "machineModel", "machineType"]
    .map((key) => text(key).toLocaleLowerCase("tr-TR"))
    .some((value) => value && value !== part);
  if (parent) return fields;
  /* Kişi ona kendisi parça dediyse ("torna tezgahı için yedek parça", ya da
     Yedek parça seçeneğine basmışsa) etiket onundur; dokunulmaz. */
  if (/yedek\s+par[çc]a|par[çc]a(?:s[ıi]|lar[ıi])/iu.test(rawInput)) return fields;
  if (classifyAnswerAuthority((fields as Record<string, unknown>).needType as never) === "USER_EXPLICIT") return fields;
  const product = text("productType").toLocaleLowerCase("tr-TR");
  /* Ad güvenilirdir: parça sözlüğünden gelmiştir ("çanta", "disk"; "için"
     kalıbından tahmin edilmemiştir), "parça" sözcüğünün kendisi değildir ve
     ya okuma emindir ya da kök bilinmiyordur ("sırt çantası 30 litre"). */
  const named =
    !partIsGuessed && (partIsCertain || !categoryId) && part !== "" && !/(?<![\p{L}\p{N}])par[çc]a/iu.test(part);
  /* Kök biliniyor ve ad güvenilir değilse dokunulmaz: ad yalnız bu alanda
     duruyor olabilir ("Logo yazılımı için e-fatura modülü") ve başlık parça
     ilişkisini bu alandan kurar ("rulman 6205": alan düşünce başlık "Rulman
     için yedek parça" oluyordu, tarama R1'de görüldü). */
  if (categoryId && !named) return fields;
  /* Ad ürün alanında zaten duruyorsa da dokunulmaz: başlık parça ilişkisini
     parça alanından okur; alan düşünce "100 adet rulman arıyorum" başlığı
     "100 adet Rulman için yedek parça" oluyordu (yayındaki kodla yan yana
     karşılaştırmada görüldü, 2026-12-02). */
  if (product !== "" && product === part) return fields;
  const next = { ...fields } as Record<string, unknown>;
  if (named && product === "") next.productType = (fields as Record<string, unknown>).part;
  for (const key of ["needType", "part", "partSystem", "partPosition", "partPreference"]) delete next[key];
  return next as CanonicalRequestState["fields"];
}

/**
 * EV KÖKLERİNDE PARÇA, NEYİN PARÇASI OLDUĞU YAZILDIYSA PARÇADIR (2026-12-02).
 *
 * Mobilya, bebek ve "ev ve mutfak"ta "Ne istiyorsunuz?" sorusu açılınca
 * "Yedek parça / aksesuar" o sorunun bir cevabı oldu ve parça sözlüğünün bu
 * köklerdeki okuması görünür hâle geldi. Ölçüm (784 cümlelik kart tabanı ve
 * 438 taze cümle, yayındaki kodla yan yana): "göğüs pompası elektrikli" ve
 * "mutfak bataryası spiralli" EMİN parça diye kapanıyordu (sözlük "pompa" ve
 * "batarya"yı parça okur; ürün alanı ile parça alanı aynı adı taşıyordu),
 * "tencere kapağı" başlığı "Kapak"a düşüyordu, kökü belirsiz "baza başlık
 * yatak seti" parça etiketi alıyordu.
 *
 * Bu üç kökte metinden gelen parça etiketi yalnız şu durumda kalır: kök emin,
 * ait olduğu ürün adlandırılmış ve parçanın adı üründen farklı ("bebek
 * arabası için tekerlek", "düdüklü tencere contası"), ya da kişi ona kendisi
 * parça ya da aksesuar demiş. Öbür durumda yalnız talep türü düşer; parça
 * alanı ve başlık yayındaki koddaki gibi kalır, soru sorulur. Kişinin kendi
 * seçtiği cevaba dokunulmaz.
 *
 * "Ürün adlandırılmış" koşulunun boş ürün yarısı mutasyonla kanıtlı değildir:
 * 15 denemede kökü emin, ürünü boş ve parçası dolu bir cümle bulunamadı
 * ("tencere kapağı", "mobilya kulpu" köke emin düşmüyor). Satır kuralın
 * kendisini söylediği için duruyor.
 */
const HOME_PART_ROOTS: ReadonlySet<string> = new Set(["baby", "furniture", "home-kitchen"]);

function dropUnhostedHomePart(
  fields: CanonicalRequestState["fields"],
  categoryId: string | null | undefined,
  categoryIsSure: boolean,
  rawInput: string,
): CanonicalRequestState["fields"] {
  if (!categoryId || !HOME_PART_ROOTS.has(categoryId)) return fields;
  const bag = fields as Record<string, { kind?: string; value?: unknown } | undefined>;
  const text = (key: string) =>
    bag[key]?.kind === "VALUE" ? String(bag[key]?.value ?? "").trim().toLocaleLowerCase("tr-TR") : "";
  if (text("needType") !== "part") return fields;
  /* Soru kartından verilen cevap "structured:" kanıtıyla gelir; dokunulmaz.
     Göz atarak verilen cevap buraya hiç bu hâliyle ulaşmıyor: koruyan satır
     kaldırıldığında da cevap duruyordu (mutasyonla denendi, P7f), o yüzden
     ayrı bir satırı yok. */
  const answer = bag.needType as { evidence?: string[] } | undefined;
  if ((answer?.evidence ?? []).some((item) => String(item).startsWith("structured:"))) return fields;
  if (/yedek\s+par[çc]a|par[çc]a(?:s[ıi]|lar[ıi])|aksesuar/iu.test(rawInput)) return fields;
  const product = text("productType");
  const part = text("part");
  if (categoryIsSure && product !== "" && part !== "" && product !== part) return fields;
  const next = { ...fields } as Record<string, unknown>;
  delete next.needType;
  return next as CanonicalRequestState["fields"];
}

/**
 * NİTELEYEN SÖZCÜK ÜRÜN DEĞİLDİR (kurucu, 2026-12-01, canlı kart). "tv
 * sehpası" kartında "Ürün: Televizyon" yazıyordu: ürün sözlüğü "tv"yi tanıyor
 * ve tamlamanın baş ismine ("sehpa") bakmıyordu. Kişi Mobilya'yı seçse de
 * satır değişmiyordu.
 *
 * Türkçe tamlamada baş isim sondadır. İki ya da üç sözcüklük yalın tamlamada
 * hiçbir alan baş ismi taşımıyorsa ürün alanı niteleyenden gelmiştir ve
 * düşer; onunla birlikte ondan türeyen çözüm türü ve talep türü de. Baş ismi
 * taşıyan bir alan varsa ("telefon kılıfı" parçadır, "bulaşık makinesi
 * tamiri" hizmettir, "bebek arabası" ürünün kendisidir) hiçbir şey değişmez.
 * Ürünün adını kişinin kendi cümlesi taşır.
 */
function dropModifierProduct(
  fields: CanonicalRequestState["fields"],
  rawInput: string,
): CanonicalRequestState["fields"] {
  const compound = readCompoundHead(rawInput);
  if (!compound) return fields;
  /* Yalnız kategori kararının da şüphe ettiği durumda: sözlüğün bulduğu kök
     niteleyenden geliyor ve baş isim başka kökü gösteriyor. Öbür durumda
     niteleyen ürünün kendisidir ("lazer kesim makinesi", "biberon seti"). */
  if (!readCompoundHeadElsewhere(rawInput)) return fields;
  const bag = fields as Record<string, { kind?: string; value?: unknown } | undefined>;
  if (bag.productType?.kind !== "VALUE") return fields;
  const stem = compound.lemma.slice(0, 4);
  const carried = Object.values(bag).some(
    (field) => field?.kind === "VALUE" && String(field.value ?? "").toLocaleLowerCase("tr-TR").includes(stem),
  );
  if (carried) return fields;
  const next = { ...fields } as Record<string, unknown>;
  for (const key of ["productType", "solutionType", "needType"]) delete next[key];
  return next as CanonicalRequestState["fields"];
}

/** Field bag for question resolver / schema (sentinels for ANY/NA). */
export function toResolverFieldBag(
  state: CanonicalRequestState,
): Record<string, string> {
  const seeded = seedFieldValuesFromUnderstanding(state.understanding);
  const out: Record<string, string> = { ...seeded };

  for (const [key, field] of Object.entries(state.fields)) {
    if (isDeliberateNonValueAnswer(field)) {
      /**
       * DEĞER TAŞIMAYAN BİLİNÇLİ CEVAP — TEK KAPI, TEK ÖLÇÜT (B1, 2026-08-27).
       *
       * Burada eskiden `kind === "ANY" || kind === "NOT_APPLICABLE"` diye
       * ELLE yazılmış bir dal vardı ve açık-cevap işaretini PROVENANCE'A
       * BAKMADAN yazıyordu. Soru çözücüsü kapanışı o işaretten okuduğu için
       * `kind` tek başına yetki üretiyordu: kanonik yardımcı "bu bilinçli bir
       * cevap değil" derken soru yine de kapanıyordu. Ölçüldü — çıkarımdan
       * gelen bir `ANY` kaydı soruyu kapatabiliyordu.
       *
       * Kapanış yetkisi artık YALNIZ kanonik yardımcıdan doğar. `ANY` ve
       * `NOT_APPLICABLE` kendi sentinel'lerini korur (koşullu görünürlük ve
       * filtre sözleşmesi onları okur); `UNKNOWN` için YENİ BİR SENTINEL
       * DİZESİ UYDURULMAZ — `__UNKNOWN__` diye bir kayıt, kaçındığımız
       * etiket/dize kanalını bir kez daha kurmak olurdu ve `visibleWhen` onu
       * bir değer sanabilirdi. Üçünde de yazılan tek ortak şey, zaten var
       * olan açık-cevap işaretidir.
       */
      if (field.kind === "ANY") out[key] = FIELD_SENTINEL.ANY;
      else if (field.kind === "NOT_APPLICABLE") {
        out[key] = FIELD_SENTINEL.NOT_APPLICABLE;
      }
      out[`__explicit__${key}`] =
        field.provenance === "EXPLICIT_BROWSE" ? "browse" : "text";
    } else if (field.kind === "VALUE" && field.value) {
      /**
       * KAPI DEĞERİ KAYIT DEĞERİDİR, ETİKET DEĞİL (KB-15).
       *
       * Soru çözücüsü `visibleWhen` / `dependsOn` koşullarını bu torbadan
       * okur ve koşullar kayıt değerine ("karton-kutu") bakar. Kullanıcının
       * gördüğü etiket ("Karton kutu") `state.fields` içinde kalır; burada
       * kayıt değeri varsa o geçirilir.
       */
      out[key] = field.canonicalValue ?? field.value;
      if (
        field.provenance === "EXPLICIT_TEXT" ||
        field.provenance === "EXPLICIT_BROWSE"
      ) {
        out[`__explicit__${key}`] =
          field.provenance === "EXPLICIT_BROWSE" ? "browse" : "text";
      }
      /**
       * ÇIKARIM CEVAP DEĞİLDİR (KB-17). Değer torbada kalır — koşullu
       * görünürlük onu okur — ama alan cevaplanmış sayılmasın diye ayrıca
       * işaretlenir. Karar burada verilmez: tek otorite `classifyAnswerAuthority`.
       */
      if (isInferenceOnlyAnswer(field)) {
        out[inferenceOnlyMarkerKey(key)] = "1";
      }
    }
  }

  if (state.categoryId === "automotive" && !out.needType) {
    if (state.understanding.requestSubject.kind.value === "PART") {
      out.needType = "part";
    }
  }

  return out;
}

export function getFieldKind(
  state: CanonicalRequestState,
  key: string,
): CanonicalFieldState["kind"] {
  return state.fields[key]?.kind ?? "UNKNOWN";
}

/**
 * TALEP TÜRÜ KULLANICININ CÜMLESİNİN KENDİSİDİR (kurucu, 2026-09-01).
 *
 * "Televizyon arıyorum" yazan kullanıcıya "Ne arıyorsunuz?" sorulmaz:
 * kanonik beyin niyeti (BUY/RENT/SERVICE/PART) ve özneyi GÜVENLE çözdüyse
 * talep türü bir tahmin değil, cümlenin yeniden ifadesidir. Değer yalnız
 * kategorinin KENDİ şema seçeneklerinden döner; eşleşme yoksa null döner ve
 * soru sorulmaya devam eder. BU FONKSİYON TEK KARAR SAHİBİDİR: hem alan
 * tohumlaması hem D1 bastırma-kanıt oraklı buradan okur.
 */
export function deriveExplicitNeedType(
  result: RequestUnderstandingResult,
  categoryId = result.category.value,
): { value: string; evidence: string[] } | null {
  const intentObj = result.intent;
  const kindRec = result.requestSubject?.kind;
  const kindVal = String(kindRec?.value ?? "");
  const kindConf = Number(kindRec?.confidence ?? 0);
  const intentConfident =
    intentObj?.status === "CONFIDENT" && Number(intentObj.confidence) >= 0.6;
  /* Eşik 0.7: kanonik bütün-ürün kararı (taksonomi yolu) 0.75 güvenle gelir —
     0.8 eşiği "televizyon arıyorum"u bile kapatmıyordu (ölçüldü, kurucu QA).
     Belirsiz dallar 0.4-0.6 bandındadır; niyet kapısı (CONFIDENT) ayrıca durur. */
  if (!intentConfident || kindConf < 0.7) return null;
  const schemaVals = new Set(
    (getCategoryById(categoryId ?? "")?.fields ?? [])
      .filter((f) => f.key === "needType")
      .flatMap((f) => f.options ?? [])
      .map((o) => String(o.value ?? "")),
  );
  const WHOLE_KINDS = new Set([
    "PRODUCT",
    "MANUFACTURED_ITEM",
    "INDUSTRIAL_EQUIPMENT",
    "MEDICAL_DEVICE",
  ]);
  const iv = String(intentObj.value);
  let candidates: string[] = [];
  /**
   * TEKNOLOJİDE YAZILIM PROJESİ "service" DEĞİL "software"DIR (kurucu,
   * 2026-09-12). Ölçüldü: "Kurumsal web sitesi yaptırmak istiyorum" SERVICE
   * özneyle "service" (Bakım / destek) alt türüne kapanıyor, donanım ve bakım
   * soruları geliyordu. Kanonik yazılım sinyali varsa ve donanım sinyali
   * yoksa talep bir yazılım projesidir; "service" yalnız yazılım sinyali
   * taşımayan teknik destek talebine (sunucu bakımı gibi) kalır.
   */
  const isSoftwareProject =
    categoryId === "technology" &&
    (iv === "SERVICE" || iv === "MANUFACTURE" || kindVal === "SERVICE" || kindVal === "SOFTWARE") &&
    TECH_SOFTWARE_SIGNAL.test(String(result.rawInput ?? "")) &&
    !TECH_HARDWARE_SIGNAL.test(String(result.rawInput ?? ""));
  if (isSoftwareProject) candidates = ["software"];
  else if (iv === "SERVICE" || kindVal === "SERVICE")
    /* "Klima montajı" bakım değil kurulumdur: şemada kurulum seçeneği varsa
       (2026-12-02'de dört ev kategorisine eklendi) cümle oraya kapanır;
       yoksa eskisi gibi "service". Ölçüm: montaj cümlesi "Bakım / servis"
       diye kapanıyordu. */
    candidates = /(?<![\p{L}\p{N}])(?:montaj|kurulum)/iu.test(String(result.rawInput ?? ""))
      ? ["installation", "service"]
      : ["service"];
  else if (iv === "PART" || kindVal === "PART" || kindVal === "ACCESSORY")
    candidates = ["part"];
  else if (kindVal === "VEHICLE" && (iv === "BUY" || iv === "RENT"))
    candidates = ["vehicle"];
  else if (WHOLE_KINDS.has(kindVal) && (iv === "BUY" || iv === "RENT")) {
    /* "vehicle" BURADA ADAY DEĞİLDİR: otomotivde araç-olmayan bütün ürün
       (lastik, akü vs.) araca çözülüyordu (ölçüldü: "Araba lastiği
       arıyorum" → vehicle). Araç yalnız kindVal===VEHICLE dalından gelir.
       TEKNOLOJİDE donanım/yazılım ekseni kanonik sinyalle ayrılır:
       "muhasebe yazılımı arıyorum" hardware'e KAPANAMAZ (ölçüldü —
       yanlış değerle kapatmak sormaktan beterdir); eksen belirsizse null
       döner ve soru şema seçenekleriyle sorulur. */
    if (categoryId === "technology") {
      const raw = String(result.rawInput ?? "");
      const hw = TECH_HARDWARE_SIGNAL.test(raw);
      const sw = TECH_SOFTWARE_SIGNAL.test(raw);
      candidates = hw && !sw ? ["hardware"] : sw && !hw ? ["software"] : [];
    } else {
      /* Kiralama, şemada karşılığı varsa kiralamadır ("kiralık klima"); yoksa eskisi gibi ürün. */
      candidates = iv === "RENT" ? ["rental", "machine", "product"] : ["machine", "product"];
    }
  }
  const resolved = candidates.find((c) => schemaVals.has(c));
  if (!resolved) return null;
  return {
    value: resolved,
    evidence: [...(intentObj.evidence ?? []).slice(0, 2), `kind=${kindVal}`],
  };
}
