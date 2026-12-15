/**
 * B3.7 — Semantic subject & relationship layer.
 * Deterministic: what the user is actually seeking + how other entities relate.
 * No brand/model-specific production branches.
 */
import { isExactCatalogBrandName, isKnownAutomotiveModelName } from "@/lib/ai/parser/brand-catalog";
import { isKnownPartNoun, stripTrailingPartNouns } from "@/lib/ai/parser/part-nouns";
import { hasFurnitureObjectNoun } from "@/lib/ai/parser/category";
import { maskBudgetPhrase } from "@/lib/ai/request-title-rules";
import {
  ACCESSORY_LEMMAS,
  classifyRequestedTargetRole,
  requestedTargetBlocksVehicle,
  foldRoleToken,
  isRequestedItemNotModel,
  PART_LEMMAS,
  SERVICE_LEMMAS,
  serviceLemmaIsPhraseHead,
  serviceNounIsPostVerbAuxiliary,
} from "./requested-item-role";
import {
  containsPhraseToken,
  classifyRequestedRelationTarget,
  coversRequestedTokens,
  maskLeadingVehicleDative,
  readRequestedTarget,
  readUsageContextSplit,
  resolveCompatibilityAuthority,
  resolvePartBearingParent,
  splitCompatibilityPhrase,
} from "./part-relation";
import { mergePositionIntoPartName } from "@/lib/catalog/part-display";
import { classifyTaxonomyPhrase, maskPlaceWords } from "@/lib/taxonomy/phrase-classification";
import { classifyNumbers } from "./number-role";
import { clamp01, uv } from "./provenance";
import { readNamedTradeProduct } from "./named-trade-product";
import { readTireRequestContext } from "./tire-request-context";
import type {
  ParentEntityKind,
  RequestIntent,
  RequestRelationship,
  RequestSubjectKind,
  SemanticRequestSubject,
  SubjectRelation,
  UnderstandingDecision,
} from "./types";

/** Categories that must never collapse to VEHICLE via numeric false positives */
const NON_VEHICLE_CATEGORIES = new Set([
  "technology",
  "appliances",
  "home-kitchen",
  "furniture",
  "health",
  "baby",
  "printing",
  "real-estate",
  "services",
  "machinery",
]);

const MOTOR_PART_CONTEXT_RE =
  /(?:çıkma|cikma|yedek|muadil|uyumlu|kapa|pompa|yağ|yag|\biçin\b|\bicin\b|2\.?\s*el|ikinci\s*el)/i;

const POSITION_TOKENS = [
  "ön",
  "on",
  "arka",
  "sağ",
  "sag",
  "sol",
  "üst",
  "ust",
  "alt",
  "iç",
  "ic",
  "dış",
  "dis",
] as const;

const POSITION_CANON: Record<string, string> = {
  on: "ön",
  ön: "ön",
  arka: "arka",
  sag: "sağ",
  sağ: "sağ",
  sol: "sol",
  ust: "üst",
  üst: "üst",
  alt: "alt",
  ic: "iç",
  iç: "iç",
  dis: "dış",
  dış: "dış",
};

const PART_NEGATION =
  /(?:parça|parca|tampon|far|ayna|filtre|balata|yedek)\s*(?:istemiyorum|istemiyoz|değil|degil)|(?:araç|arac|kendisini|komple\s+(?:cihaz|makine|araç|arac))\s*(?:arıyorum|ariyorum|lazım|lazim)/i;

/**
 * BÜTÜN NESNEYİ EDİNME NİYETİ (KB-16).
 *
 * Satın almak ve kiralamak farklı İŞLEMLERDİR ama ikisi de BÜTÜN nesnenin
 * edinilmesidir: "Forklift kiralamak istiyorum" da "Forklift arıyorum" da
 * forkliftin kendisini ister, parçasını değil. Aşağıdaki bütün-nesne dalları
 * eskiden yalnız `BUY` kapısından geçiyordu; çünkü RENT bu kod tabanında
 * emlak anlamına geliyordu (bkz. kaldırılan emlak tetikleyicisi). O bağ
 * koptuğu için kiralama da bu kapıdan geçmelidir — aksi hâlde talep konusuz
 * kalır. Elden çıkarma (SELL) bilerek dışarıdadır: arz yönü ayrı bir karardır.
 */
function acquiresWholeObject(intent: SemanticSubjectInput["intent"]): boolean {
  return intent === "BUY" || intent === "RENT";
}

/**
 * EKSEN AYRIMI (98+ Part IV, 2026-09-01): "almak istiyorum / satın almak"
 * SATIN ALMA niyeti kanıtıdır, ARAÇ kanıtı değil. Çıplak satın-alma fiili
 * araç dalını tek başına tetiklerse kategorisiz her alışveriş cümlesi
 * ("catering fiyatı almak istiyorum") VEHICLE'a çöküyordu (ölçüldü).
 * Araç-çapalı ifadeler (araç arıyorum/lazım, komple/kendisini arıyorum)
 * ayrı desende kalır; jenerik satın-alma fiili yalnız araç bağlamıyla
 * (kategori automotive ya da araç kimliği) birlikte araç kanıtı sayılır.
 */
const WHOLE_VEHICLE_SEEK =
  /\b(?:araç|arac|otomobil|araba)\s*(?:(?:arıyorum|ariyorum|lazım|lazim)|(?:satın\s*(?:almak|alıyorum)|satin\s*(?:almak|aliyorum)|almak\s+istiyorum))|(?:komple|kendisini)\s*(?:arıyorum|ariyorum)/i;
const GENERIC_PURCHASE_VERB =
  /(?:satın\s*almak|satin\s*almak|satın\s*alıyorum|satin\s*aliyorum|almak\s*istiyorum)/i;
const AUTOMOTIVE_BODY_SEEK =
  /\b(?:suv|sedan|hatchback|station\s+wagon|pickup|kamyonet|kamyon)\b.*\b(?:arıyorum|ariyorum|lazım|lazim|istiyorum)\b/i;

type IdentityLite = {
  brand?: string | null;
  model?: string | null;
  series?: string | null;
  variant?: string | null;
};

export type SemanticSubjectInput = {
  normalizedInput: string;
  identity: IdentityLite;
  intent: RequestIntent;
  categoryId?: string | null;
  quantity?: number | null;
  area?: number | null;
  roomCount?: string | null;
  listingType?: string | null;
  /** Automotive model token from catalog when present */
  automotiveModel?: string | null;
  /**
   * Structured / browse-pinned commercial need (EXPLICIT).
   * When set, overrides ambiguous brand+model → vehicle collapse.
   */
  forcedNeedType?: string | null;
};

function decision<T>(
  value: T | null,
  confidence: number,
  evidence: string[],
): UnderstandingDecision<T> {
  const status =
    value == null || confidence < 0.35
      ? ("UNKNOWN" as const)
      : confidence < 0.65
        ? ("TENTATIVE" as const)
        : ("CONFIDENT" as const);
  return {
    value: status === "UNKNOWN" ? null : value,
    confidence: clamp01(confidence),
    status,
    evidence,
  };
}

/** Strip common Turkish possessive / compound suffixes from a lemma match. */
export function normalizeSubjectLemma(raw: string): string {
  const t = raw.trim().toLocaleLowerCase("tr-TR");
  const strip = (base: string, suffixes: string[]) => {
    for (const s of suffixes) {
      if (t === base + s || t.startsWith(base) && t.length <= base.length + 3) {
        if (t.startsWith(base)) return base;
      }
    }
    return null;
  };
  for (const lemma of [...PART_LEMMAS, ...ACCESSORY_LEMMAS, ...SERVICE_LEMMAS]) {
    if (lemma.includes(" ")) continue;
    const hit = strip(lemma, [
      "sı",
      "si",
      "su",
      "sü",
      "ı",
      "i",
      "u",
      "ü",
      "yı",
      "yi",
      "yu",
      "yü",
      "nın",
      "nin",
      "nun",
      "nün",
    ]);
    if (hit) return hit;
    if (t === lemma || t.startsWith(lemma)) return lemma;
  }
  return t;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * JS \\b is ASCII-only — breaks on Turkish letters (ç, ğ, ı, ş, ü, ö).
 * Use letter/number class boundaries instead.
 */
function lemmaPattern(lemma: string): RegExp {
  if (lemma.includes(" ")) {
    return new RegExp(`(?:^|[^\\p{L}\\p{N}])(${escapeRe(lemma)})(?=[^\\p{L}\\p{N}]|$)`, "iu");
  }
  // Include common Turkish possessive + consonant mutation (kapak→kapağı)
  const suffixes =
    "(?:sı|si|su|sü|ı|i|u|ü|yı|yi|yu|yü|ğı|gi|ğu|gü|ği|nın|nin|nun|nün)?";
  let body = `${escapeRe(lemma)}${suffixes}`;
  /**
   * ÜNSÜZ YUMUŞAMASI — k → ğ (1G). Türkçede sonu k ile biten bir ad iyelik
   * eki alınca yumuşar: kapak → kapağı, destek → desteği. Kural daha önce
   * yalnız "kapak" için elle yazılmıştı; artık sonu k ile biten HER lemma
   * için geçerli, çünkü bu bir dil kuralıdır, kelimeye özel bir istisna değil.
   */
  if (!lemma.includes(" ") && lemma.endsWith("k")) {
    const soft = `${escapeRe(lemma.slice(0, -1))}ğ[ıiuü]`;
    body = `(?:${escapeRe(lemma)}${suffixes}|${soft})`;
  }
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(${body})(?=[^\\p{L}\\p{N}]|$)`, "iu");
}

function findLemmaHit(
  text: string,
  lemmas: readonly string[],
): { raw: string; lemma: string; index: number } | null {
  let best: { raw: string; lemma: string; index: number } | null = null;
  for (const lemma of lemmas) {
    const pattern = lemmaPattern(lemma);
    const m = text.match(pattern);
    if (!m || m.index == null || !m[1]) continue;
    const raw = m[1];
    const index = m.index + (m[0].length - raw.length);
    // Yumuşamış biçim lemma'ya geri çevrilir: desteği → destek, kapağı → kapak.
    const unsoftened = raw.replace(/ğ([ıiuü])$/u, "k");
    const normalized = normalizeSubjectLemma(unsoftened);
    // Prefer earlier hits; when tied/overlapping, prefer longer/more specific lemma
    const score = normalized.length;
    if (
      !best ||
      index < best.index ||
      (index === best.index && score > best.lemma.length)
    ) {
      best = { raw, lemma: normalized, index };
    }
  }
  // Prefer kapak over motor when both present
  if (best?.lemma === "motor") {
    const kapak = findLemmaHit(text, ["kapak"]);
    if (kapak) return kapak;
  }
  return best;
}

function extractPositions(text: string, beforeIndex: number): string | null {
  const window = text.slice(Math.max(0, beforeIndex - 24), beforeIndex);
  const found: string[] = [];
  const lower = window.toLocaleLowerCase("tr-TR");
  for (const tok of POSITION_TOKENS) {
    const re = new RegExp(`(?:^|\\s)${escapeRe(tok)}(?:\\s|$)`, "i");
    if (re.test(lower)) {
      const canon = POSITION_CANON[tok] ?? tok;
      if (!found.includes(canon)) found.push(canon);
    }
  }
  // Prefer spatial order: sol/sağ then ön/arka
  const order = ["sol", "sağ", "ön", "arka", "üst", "alt", "iç", "dış"];
  found.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return found.length ? found.join(" ") : null;
}

/**
 * Generic parent identity reconciliation — never invent brands.
 * Fixes cases where brand string already embeds the model token.
 */
export function reconcileParentIdentityTokens(
  identity: IdentityLite,
  opts?: {
    automotiveModel?: string | null;
    /** Marka adı bütün olarak doğrulandı (ürün rehberi markası); katalog adı gibi bölünmez. */
    wholeBrand?: boolean;
  },
): { brand: string | null; model: string | null; series: string | null } {
  let brand = identity.brand?.trim() || null;
  let model = identity.model?.trim() || null;
  const series = identity.series?.trim() || null;

  if (opts?.automotiveModel) {
    const am = opts.automotiveModel.trim();
    if (!model || model.toLocaleLowerCase("tr-TR") !== am.toLocaleLowerCase("tr-TR")) {
      model = am;
    }
  }

  if (model) {
    const cleaned = stripTrailingPartNouns(model);
    model = cleaned || null;
  }
  if (model && isKnownPartNoun(model)) {
    model = null;
  }

  // Known vehicle model occupying brand: demote so catalog can fill parent brand
  if (brand && isKnownAutomotiveModelName(brand)) {
    if (
      !model ||
      model.toLocaleLowerCase("tr-TR") === brand.toLocaleLowerCase("tr-TR")
    ) {
      model = brand;
    }
    brand = null;
  }

  if (brand && model) {
    const brandLower = brand.toLocaleLowerCase("tr-TR");
    const modelLower = model.toLocaleLowerCase("tr-TR");
    if (brandLower === modelLower) {
      // Brand collapsed into model — keep model only
      brand = null;
    } else if (
      /*
        ÇOK SÖZCÜKLÜ KATALOG MARKASI BÖLÜNMEZ (ölçüldü 2026-11-30). Markadan
        sonraki sözcüğü model sayan ayrıştırıcı "New Holland"ın "Holland"ını
        model yapıyor, aşağıdaki tekilleştirme de markayı "New"e kesiyordu
        (Massey Ferguson → Massey, Tepe Home → Tepe, Baby Jogger → Baby).
        Markanın tamamı katalog adıysa ve "model" onun bir sözcüğüyse yanlış
        olan modeldir; marka kalır, model düşer.
      */
      (isExactCatalogBrandName(brand) || opts?.wholeBrand === true) &&
      brandLower.split(/\s+/).includes(modelLower)
    ) {
      model = null;
    } else if (brandLower.endsWith(modelLower)) {
      const stripped = brand.slice(0, brand.length - model.length).trim();
      if (stripped) brand = stripped;
    } else {
      const tokens = brand.split(/\s+/);
      const last = tokens[tokens.length - 1]?.toLocaleLowerCase("tr-TR");
      if (tokens.length > 1 && last === modelLower) {
        brand = tokens.slice(0, -1).join(" ");
      }
    }
  }

  // Multi-token brand with no model: split first token as brand, rest as model
  // only when remainder looks like a model-ish token (letter+digit or known short name)
  /* Tamamı katalog markası olan ad bölünmez ("New Holland", "Tepe Home"). */
  if (brand && !model && !isExactCatalogBrandName(brand) && opts?.wholeBrand !== true) {
    const tokens = brand.split(/\s+/);
    if (tokens.length >= 2) {
      const rest = tokens.slice(1).join(" ");
      if (
        /^[A-Za-zÇĞİÖŞÜçğıöşü]{1,3}\d/i.test(rest) ||
        /^[A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü0-9.\-]{1,20}$/i.test(rest)
      ) {
        brand = tokens[0];
        model = rest;
      }
    }
  }

  return { brand, model, series };
}

function parentKindFromContext(
  categoryId: string | null | undefined,
  subjectKind: RequestSubjectKind,
): ParentEntityKind {
  if (categoryId === "automotive" || subjectKind === "PART") {
    // refined below
  }
  if (categoryId === "automotive") return "VEHICLE";
  if (categoryId === "machinery") return "MACHINE";
  if (categoryId === "real-estate") return "PROPERTY";
  if (categoryId === "technology" || categoryId === "appliances" || categoryId === "home-kitchen") {
    return "PRODUCT";
  }
  return "OTHER";
}

function buildParentEntity(
  identity: IdentityLite,
  kind: ParentEntityKind,
  automotiveModel?: string | null,
): SemanticRequestSubject["parentEntity"] | undefined {
  const reconciled = reconcileParentIdentityTokens(identity, { automotiveModel });
  if (!reconciled.brand && !reconciled.model && !reconciled.series) return undefined;

  const parent: NonNullable<SemanticRequestSubject["parentEntity"]> = { kind };
  if (reconciled.brand) {
    parent.brand = uv(reconciled.brand, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: 0.9,
      evidence: [reconciled.brand],
    });
  }
  if (reconciled.model) {
    parent.model = uv(reconciled.model, {
      provenance: "EXPLICIT",
      source: "USER_EXPLICIT",
      confidence: 0.9,
      evidence: [reconciled.model],
    });
  }
  if (reconciled.series) {
    parent.series = uv(reconciled.series, {
      provenance: "EXPLICIT",
      source: "PRODUCT_IDENTITY",
      confidence: 0.75,
      evidence: [reconciled.series],
    });
  }
  return parent;
}

function parentDisplay(parent?: SemanticRequestSubject["parentEntity"]): string {
  if (!parent) return "";
  const parts = [
    parent.brand?.value,
    parent.model?.value,
    parent.series?.value,
  ].filter(Boolean) as string[];
  return dedupeAdjacentTokens(parts.join(" "));
}

/** Generic adjacent token dedupe for headlines */
export function dedupeAdjacentTokens(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const t of tokens) {
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.toLocaleLowerCase("tr-TR") === t.toLocaleLowerCase("tr-TR")
    ) {
      continue;
    }
    out.push(t);
  }
  return out.join(" ");
}

function detectServiceTarget(text: string): string | null {
  if (/(?:^|[^\p{L}\p{N}])ofis(?=[^\p{L}\p{N}]|$)/iu.test(text)) return "ofis";
  if (/(?:^|[^\p{L}\p{N}])ev(?=[^\p{L}\p{N}]|$)/iu.test(text)) return "ev";
  if (/(?:^|[^\p{L}\p{N}])daire(?=[^\p{L}\p{N}]|$)/iu.test(text)) return "daire";
  if (/(?:^|[^\p{L}\p{N}])klima(?=[^\p{L}\p{N}]|$)/iu.test(text)) return "klima";
  return null;
}

function detectManufactureProduct(text: string): {
  product: string;
  modifier?: string;
} | null {
  if (/(?:özel|ozel)\s+(?:ölçü|olcu)\s+dolap\s+(?:yaptır|yaptir)/iu.test(text)) {
    return { product: "dolap", modifier: "özel ölçü" };
  }
  const logo = /(?:^|[^\p{L}\p{N}])logolu(?=[^\p{L}\p{N}]|$)/iu.test(text)
    ? "logolu"
    : undefined;
  if (/(?:^|[^\p{L}\p{N}])kutu(?=[^\p{L}\p{N}]|$)/iu.test(text)) {
    return { product: "kutu", modifier: logo };
  }
  if (/(?:^|[^\p{L}\p{N}])(?:çanta|canta)(?=[^\p{L}\p{N}]|$)/iu.test(text)) {
    return { product: "çanta", modifier: logo };
  }
  if (/(?:^|[^\p{L}\p{N}])kartvizit(?=[^\p{L}\p{N}]|$)/iu.test(text)) {
    return { product: "kartvizit", modifier: logo };
  }
  return null;
}

/**
 * Resolve semantic request subject from evidence.
 */
/**
 * UYUMLULUK NİTELİĞİ TAŞIYAN TALEP KONULARI (1E).
 *
 * Sistemde bugün ikisi var. `RequestSubjectKind` genişlerse (COMPONENT,
 * SPARE_PART …) yeni tür buraya eklenir ve aynı kapıdan geçer — dal başına
 * ayrı bir kapı AÇILMAZ, ilk sorunun kaynağı buydu.
 */
const COMPATIBILITY_KINDS: ReadonlySet<RequestSubjectKind> = new Set([
  "PART",
  "ACCESSORY",
]);

/** TENTATIVE eşiği `decision()` ile aynı: 0.35 ≤ c < 0.65. */
const UNPROVEN_COMPATIBILITY_CONFIDENCE = 0.5;

/**
 * TEK KAPI — hangi daldan gelirse gelsin, uyumluluk kararı buradan geçer.
 *
 * Eski sözlükler (PART_LEMMAS, ACCESSORY_LEMMAS) "sağdaki ifade parça/aksesuar
 * olabilir mi?" sorusunu yanıtlamaya devam eder; ama "bu parent gerçekten bu
 * parçayı taşır ve sonuç CONFIDENT'tır" kararını veremezler. Kanıt yoksa
 * KONU TÜRÜ KORUNUR (eski sözleşmeler bozulmaz) ama güven TENTATIVE'e düşer
 * ve gerekçe karar günlüğüne yazılır.
 */
function applyCompatibilityAuthority(
  subject: SemanticRequestSubject,
  input: SemanticSubjectInput,
): SemanticRequestSubject {
  const kindValue = subject.kind.value;
  if (!kindValue || !COMPATIBILITY_KINDS.has(kindValue)) return subject;

  const parent = subject.parentEntity;
  const hasIdentityParent = Boolean(
    parent?.brand?.value ||
      parent?.model?.value ||
      input.identity.brand ||
      input.identity.model ||
      input.automotiveModel,
  );
  /**
   * KULLANICININ DOĞRULADIĞI ROL (1F) — çıkarım değil, beyandır.
   * Browse/structured akışta "Yedek parça"yı kullanıcı seçtiyse rol bir daha
   * sorulmaz; ama bu seçim üst ürünü KANITLAMAZ.
   */
  const roleConfirmedByUser = Boolean(input.forcedNeedType?.trim());
  const authority = resolveCompatibilityAuthority(
    input.normalizedInput,
    {
      brand: input.identity.brand,
      model: input.identity.model,
      catalogModel: input.automotiveModel,
    },
    hasIdentityParent,
    roleConfirmedByUser,
  );
  const roleEvidence = roleConfirmedByUser ? ["user-confirmed-role"] : [];
  if (authority.verdict === "NO_PARENT_CLAIM") {
    return roleEvidence.length
      ? withKindEvidence(subject, roleEvidence)
      : subject;
  }

  if (authority.verdict === "VERIFIED") {
    /**
     * ZENGİNLEŞTİRİLMİŞ GÖRÜNEN AD DOĞRULANMIŞ DALDA DA KORUNUR
     * (I22 / KB-11, 2026-08-31).
     *
     * Kanıtsız dal kullanıcının hedef ifadesini zaten koruyordu; doğrulanmış
     * dal ise lemma'ya indirgenen görünen adı olduğu gibi geçiriyordu ve
     * başlık "nemlendirme pompası"nı "pompa"ya düşürüyordu (ölçüldü).
     * Kanıt sıralaması iki dalda AYNIDIR: kullanıcı ifadesi, indirgenmiş
     * adın bütün sözcüklerini kapsıyorsa görünen ad kullanıcının hâlidir.
     * Kapsama kararı tek yetkiliden (`coversRequestedTokens`) okunur;
     * kanonik `name` (lemma) değişmez — yalnız görünen ad zenginleşir.
     */
    const verifiedSplit = splitCompatibilityPhrase(input.normalizedInput);
    const verifiedRequested = verifiedSplit
      ? readRequestedTarget(verifiedSplit.requested).value
      : null;
    const currentDisplay = String(subject.displayPhrase?.value ?? "");
    const enrichedSubject =
      verifiedRequested &&
      currentDisplay &&
      verifiedRequested.length > currentDisplay.length &&
      coversRequestedTokens(verifiedRequested, currentDisplay)
        ? {
            ...subject,
            displayPhrase: uv(verifiedRequested.toLocaleLowerCase("tr-TR"), {
              provenance: "EXPLICIT" as const,
              source: "NORMALIZED_EXPLICIT" as const,
              confidence: 0.85,
              evidence: [verifiedRequested],
            }),
          }
        : subject;
    return withKindEvidence(enrichedSubject, [
      ...roleEvidence,
      authority.evidence!.code,
    ]);
  }

  /**
   * KANITSIZ İLİŞKİ — kategori şeması ne olursa olsun istenen şey KAYBOLMAZ.
   *
   * Doğrulanmış ilişkide kanonik parça adını alan katmanı taşır
   * (`fields.part`). Kanıt yokken o katman yok: baby/mobilya şemasında
   * `part` alanı bulunmadığı için ifade domain geçişinde siliniyor ve
   * kullanıcının istediği şey yalnız audit kaydında kalıyordu (ölçüldü).
   * Bu yüzden kanıtsız durumda BİRİNCİL yüzey konunun kendisidir: adı,
   * kullanıcının bağlacın sağına yazdığı ifade olur.
   */
  const requested = splitCompatibilityPhrase(input.normalizedInput);
  const requestedItem = requested
    ? readRequestedTarget(requested.requested).value
    : null;
  const keepsUserWording =
    requestedItem &&
    subject.name?.value &&
    coversRequestedTokens(requestedItem, String(subject.name.value));
  const named =
    requestedItem && keepsUserWording
      ? {
          ...subject,
          name: uv(requestedItem, {
            provenance: "EXPLICIT",
            source: "USER_EXPLICIT",
            confidence: 0.6,
            evidence: [requestedItem],
          }),
          displayPhrase: uv(requestedItem, {
            provenance: "EXPLICIT",
            source: "NORMALIZED_EXPLICIT",
            confidence: 0.6,
            evidence: [requestedItem],
          }),
        }
      : subject;

  /**
   * KESİNLİK SEVİYELERİ BİRBİRİYLE TUTARLI OLMALI (1G).
   *
   * Authority yalnız `kind`'ı düşürüyordu; `relation` ve `relationship`
   * CONFIDENT kalıyordu. Sonuç: konu "belki parça" derken ilişki "kesinlikle
   * PART_OF" diyordu. İlişkinin güveni konunun güvenini aşamaz.
   */
  const capped = <T,>(
    d: UnderstandingDecision<T> | undefined,
  ): UnderstandingDecision<T> | undefined =>
    d && d.confidence > UNPROVEN_COMPATIBILITY_CONFIDENCE
      ? {
          ...d,
          confidence: UNPROVEN_COMPATIBILITY_CONFIDENCE,
          status: "TENTATIVE",
        }
      : d;

  return {
    ...named,
    kind: {
      ...named.kind,
      confidence: Math.min(
        named.kind.confidence,
        UNPROVEN_COMPATIBILITY_CONFIDENCE,
      ),
      status: "TENTATIVE",
      evidence: [
        ...(named.kind.evidence ?? []),
        ...roleEvidence,
        `compat-authority:${authority.reason}`,
      ],
    },
    relation: capped(named.relation),
    relationship: capped(named.relationship),
  };
}

/** Kanıt kodunu yinelemeden ekler. */
function withKindEvidence(
  subject: SemanticRequestSubject,
  codes: string[],
): SemanticRequestSubject {
  const evidence = subject.kind.evidence ?? [];
  const missing = codes.filter((c) => !evidence.includes(c));
  return missing.length
    ? { ...subject, kind: { ...subject.kind, evidence: [...evidence, ...missing] } }
    : subject;
}

export function resolveSemanticSubject(
  input: SemanticSubjectInput,
): SemanticRequestSubject {
  return applyCompatibilityAuthority(resolveSemanticSubjectCore(input), input);
}

function resolveSemanticSubjectCore(
  rawInputArg: SemanticSubjectInput,
): SemanticRequestSubject {
  /**
   * İSTENEN ŞEY ÜST ÜRÜNÜN MODELİ OLAMAZ — TÜM parentEntity üretimi için (1B).
   *
   * Kural `requested-item-role.ts` içinde TEK yerde tanımlıdır; burada
   * `buildParentEntity`nin 11 çağrı yerinin hepsini birden kapsayacak biçimde
   * girdi kimliğine bir kez uygulanır.
   *
   * Ölçülen uydurmalar bu güvence olmadan şunlardı:
   *   "Bosch için rezistans arıyorum"        → parentEntity.model = "rezistans"
   *   "Bosch kampanya için destek arıyorum"  → parentEntity.model = "kampanya destek"
   *   "Bosch acil için servis arıyorum"      → parentEntity.model = "acil servis"
   * Üçünde de kullanıcı hiçbir model yazmamıştı. Üst ürün belirtilmemişse
   * sistem yüksek güvenli bir model uydurmaz; alan boş kalır.
   *
   * Bağlacın SOLUNDA da geçen jetonlar korunur ("Heidelberg SM 74 için …",
   * "Alfa Romeo 156 için yedek parça") — kural konumsaldır, kelimeye özel değil.
   */
  const input: SemanticSubjectInput = {
    ...rawInputArg,
    identity: {
      ...rawInputArg.identity,
      model:
        rawInputArg.identity.model &&
        isRequestedItemNotModel(
          rawInputArg.normalizedInput,
          rawInputArg.identity.model,
        )
          ? null
          : rawInputArg.identity.model,
    },
  };
  // tr-TR lowercase up front: the regex `i` flag does NOT fold Turkish İ/I
  // (/yaptır/iu never matches "YAPTIRMAK"), so all-caps input used to blind
  // every Turkish pattern in this resolver.
  const rawText = input.normalizedInput.toLocaleLowerCase("tr-TR");
  // "24 parça yemek takımı" counts set contents. Its unit must not enter
  // the spare-part lexicon; numeric authority remains on the original text.
  const contentCounts = classifyNumbers(rawText).filter((n) => n.role === "PIECE_COUNT");
  /**
   * BÜTÇE CÜMLESİ ÜRÜNÜN ADI DEĞİLDİR (2026-12-04, kurucu sordu: "oyun
   * bilgisayarı bütçem 50000" yazınca ürün neden "oyun bilgisayarı bütçem"?).
   * Ürün öbeği kurulurken yalnız rakamlar ve rakamı izleyen kısa jeton
   * atılıyordu; rakamın ÖNÜNDEKİ bütçe sözü öbekte kalıyordu ("laptop bütçem
   * 50000" için "laptop bütçem", "öğrenci için laptop 25 bin" için "laptop 25
   * bin"). Bütçe cümlesi başlıktaki kuralın aynısıyla (`maskBudgetPhrase`)
   * boşlukla örtülür; uzunluk korunur, konumlar kaymaz.
   */
  const withoutCounts = [...contentCounts].sort((a, b) => b.index - a.index).reduce(
    (current, n) => current.slice(0, n.index) + " ".repeat(n.raw.length) + current.slice(n.index + n.raw.length),
    rawText,
  );
  /* "Ev temizliği için bütçem 4000 TL": buradaki "için" bütçeye bağlıdır ("X için
     bütçem"). Bütçe örtülünce sonda yalnız kalan "için" de örtülür; yoksa cümle
     "X için <boş>" diye okunur ve istenen şey kaybolur (düzenleme senaryosunda
     ölçüldü: özet "bütçem 4000 TL arıyorum" oldu, hizmet alanları silindi).
     Yalnız ardından bütçe sözü gelen "için" örtülür: "öğrenci için 25 bin altı"
     cümlesindeki "için" kullanım yerini söyler ve yerinde kalır. */
  const withoutBudget = maskBudgetPhrase(withoutCounts);
  const withoutDangling = withoutBudget.replace(/(?<![\p{L}])(?:için|icin)\s*$/u, (dangling, at: number) =>
    /^(?:için|icin)\s+(?:bütçe|butce)/u.test(withoutCounts.slice(at)) ? " ".repeat(dangling.length) : dangling,
  );
  /* Yer de ürünün adı değildir: "ütü istanbul" için ürün "ütü istanbul" çıkıyordu (bkz. maskPlaceWords). */
  /* Araç da ürünün adı değildir: "arabama teyp lazım" için ürün "arabama teyp" çıkıyordu (bkz. splitCompatibilityPhrase). */
  const text = maskPlaceWords(maskLeadingVehicleDative(withoutDangling));
  const evidence: string[] = [];
  const alternatives: SemanticRequestSubject["alternatives"] = [];

  const forcedNeed = input.forcedNeedType?.trim().toLowerCase() ?? null;

  // Browse / structured EXPLICIT needType beats ambiguous brand+model collapse.
  if (forcedNeed === "part" || forcedNeed === "tire") {
    const parentKind: ParentEntityKind =
      input.categoryId === "machinery" || input.categoryId === "industrial"
        ? "MACHINE"
        : input.categoryId === "automotive" || input.automotiveModel
          ? "VEHICLE"
          : "PRODUCT";
    const parent = buildParentEntity(
      input.identity,
      parentKind,
      input.automotiveModel,
    );
    const partHit = findLemmaHit(text, PART_LEMMAS);
    const name =
      forcedNeed === "tire"
        ? "lastik"
        : partHit &&
            partHit.lemma !== "parça" &&
            partHit.lemma !== "parca" &&
            partHit.lemma !== "motor" &&
            partHit.lemma !== "fren"
          ? partHit.lemma
          : "yedek parça";
    return {
      kind: decision("PART", 0.95, [
        "forcedNeedType=part",
        ...(partHit ? [partHit.raw] : []),
      ]),
      name: uv(name, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.95,
        evidence: ["forcedNeedType"],
      }),
      displayPhrase: uv(name, {
        provenance: "EXPLICIT",
        source: "NORMALIZED_EXPLICIT",
        confidence: 0.95,
        evidence: ["forcedNeedType"],
      }),
      parentEntity: parent,
      relation: decision("PART_OF", 0.9, ["forced-part"]),
      relationship: decision("PART_FOR_PRODUCT", 0.9, ["forced-part"]),
    };
  }

  if (forcedNeed === "service") {
    const parent = buildParentEntity(
      input.identity,
      input.categoryId === "automotive" ? "VEHICLE" : "PRODUCT",
      input.automotiveModel,
    );
    return {
      kind: decision("SERVICE", 0.95, ["forcedNeedType=service"]),
      name: uv("bakım", {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.9,
        evidence: ["forcedNeedType"],
      }),
      displayPhrase: uv("bakım", {
        provenance: "EXPLICIT",
        source: "NORMALIZED_EXPLICIT",
        confidence: 0.9,
        evidence: ["forcedNeedType"],
      }),
      parentEntity: parent,
      relationship: decision("SERVICE_FOR_OBJECT", 0.9, ["forced-service"]),
      relation: decision("UNKNOWN", 0.5, []),
    };
  }

  if (forcedNeed === "vehicle") {
    const parent = buildParentEntity(
      input.identity,
      "VEHICLE",
      input.automotiveModel,
    );
    const label = parentDisplay(parent) || "araç";
    return {
      kind: decision("VEHICLE", 0.95, ["forcedNeedType=vehicle"]),
      name: uv(label, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.9,
        evidence: ["forcedNeedType"],
      }),
      displayPhrase: uv(label, {
        provenance: "EXPLICIT",
        source: "NORMALIZED_EXPLICIT",
        confidence: 0.9,
        evidence: ["forcedNeedType"],
      }),
      parentEntity: parent,
      relationship: decision("VEHICLE_REQUEST", 0.9, ["forced-vehicle"]),
      relation: decision("UNKNOWN", 0.4, []),
    };
  }

  const trade = readNamedTradeProduct(rawText);
  if (trade) {
    const printed = trade.categoryId === "printing";
    const name = uv(trade.label, {
      provenance: trade.inferred ? "INFERRED" : "EXPLICIT",
      source: trade.inferred ? "DETERMINISTIC_INFERENCE" : "NORMALIZED_EXPLICIT",
      confidence: trade.inferred ? 0.8 : 0.95,
      evidence: [trade.family],
    });
    return {
      kind: decision(printed ? "MANUFACTURED_ITEM" : trade.categoryId === "machinery" ? "INDUSTRIAL_EQUIPMENT" : "PRODUCT", name.confidence, [trade.family]),
      name,
      displayPhrase: name,
      relationship: decision(printed ? "MANUFACTURE_REQUEST" : "PRODUCT_REQUEST", name.confidence, [trade.family]),
      relation: decision(printed ? "MANUFACTURED_AS" : "UNKNOWN", printed ? 0.9 : 0.4, []),
    };
  }

  const partNegated = PART_NEGATION.test(text);
  const explicitVehiclePurchase =
    WHOLE_VEHICLE_SEEK.test(text) ||
    (input.intent === "RENT" && input.categoryId === "automotive" &&
      /(?<![\p{L}\p{N}])(?:araç|arac|otomobil|araba|filo)\s+kirala(?:ma|mak)(?![\p{L}\p{N}])/iu.test(text)) ||
    (GENERIC_PURCHASE_VERB.test(text) &&
      identitySuggestsVehicle(input.identity)) ||
    (input.categoryId === "automotive" && AUTOMOTIVE_BODY_SEEK.test(text)) ||
    /**
     * Fiilsiz varyantlarda da açık araç adı konu kanıtıdır: "İkinci el araba".
     * Parça tamlamaları aşağıdaki canonicalHeadBlocksVehicle kapısından
     * geçtiği için "araba lastiği" gibi istekler bütün araca dönüşmez.
     */
    (input.categoryId === "automotive" &&
      /\b(?:araba|otomobil|suv|sedan|hatchback|station\s+wagon|pickup|kamyonet|kamyon)\b/i.test(
        text,
      ));

  /**
   * KANONİK BAŞ İSİM, ARAÇ ÇÖKÜŞÜNÜ ENGELLER (2026-08-30).
   *
   * Türkçe ad tamlamasında baş SONDADIR: "araba lastiği" bir lastiktir,
   * "araba" yalnız bağlamdır. Ölçülen hata: otomotiv kategorisinde BUY
   * niyeti gören her cümle ("araba lastiği arıyorum", "360 kamera almak
   * istiyorum") kapalı PART_LEMMAS sözlüğünde karşılığı yoksa bütün-araç
   * dalına düşüyor ve talep türü "vehicle" oluyordu — 411 kanonik parça
   * yaprağı araç satın almaya zorlanıyordu.
   *
   * Kural kelimeye özel DEĞİLDİR: baş isim tek yetkili rol
   * sınıflandırıcısından (`classifyRequestedTargetRole`) okunur ve kanonik
   * taksonomiye sorulur. Baş isim araç-satın-alma alt ağacının DIŞINDA bir
   * kanonik düğüme (parça, aksesuar, bambaşka bir ürün) çözülüyorsa istenen
   * şey ODUR; cümledeki satın-alma fiili ya da araç sözcüğü onu bütün araca
   * çeviremez. Kullanıcının kendi seçtiği rol (`forcedNeedType`) bu kuralın
   * ÜSTÜNDEDİR ve bu noktaya gelmeden çözülmüştür.
   */
  const targetSplit = splitCompatibilityPhrase(text);
  const requestedCore = readRequestedTarget(targetSplit?.requested ?? text).value;
  const requestedPhrase = targetSplit && requestedCore
    ? `${targetSplit.parent} için ${requestedCore}` : requestedCore;
  const fullHeadVerdict = classifyRequestedTargetRole(text);
  const canonicalHeadVerdict = fullHeadVerdict.role === "UNKNOWN" && requestedPhrase
    ? classifyRequestedTargetRole(requestedPhrase) : fullHeadVerdict;
  const canonicalHeadBlocksVehicle = requestedTargetBlocksVehicle(text) ||
    Boolean(requestedCore && requestedTargetBlocksVehicle(requestedCore)) ||
    Boolean(readTireRequestContext(text)?.isTireRequest);

  const wholeVehicle =
    (explicitVehiclePurchase && !canonicalHeadBlocksVehicle) || partNegated;

  /**
   * NİYET ÖNCELİĞİ — AÇIK ÜRETİM, PARÇA SÖZLÜĞÜNÜ YENER (1F).
   *
   * "Fason üretim için plastik parça ürettirmek istiyorum" bir parça TEDARİK
   * talebi değil, ÜRETTİRME talebidir; ama "parça" sözlükte olduğu için parça
   * dalı cümleyi kapıyor ve niyeti PART'a çeviriyordu (ölçüldü).
   *
   * Kural ada özel değildir: niyet katmanı AÇIK üretim kanıtı gördüyse (zayıf
   * alan adları artık niyet seçtiremiyor, bkz. intent-signals) parça ve
   * aksesuar sözlükleri o cümleyi sahiplenemez. Kullanıcının KENDİ seçtiği rol
   * (`forcedNeedType`) bunun üstündedir — o bir çıkarım değil, beyandır.
   */
  const explicitManufactureIntent =
    input.intent === "MANUFACTURE" && !forcedNeed;
  const canonicalWholeProduct = canonicalHeadVerdict.role === "WHOLE_PRODUCT" &&
    canonicalHeadVerdict.provenance === "TAXONOMY_PHRASE";
  const partHit = explicitManufactureIntent || canonicalWholeProduct
    ? null
    : findLemmaHit(text, PART_LEMMAS);
  const accessoryHit = explicitManufactureIntent || canonicalWholeProduct
    ? null
    : findLemmaHit(text, ACCESSORY_LEMMAS);
  /**
   * HİZMET LEMMASI BAŞ KONUMDA OLMALI (1G).
   *
   * Türkçe ad tamlamasında baş sondadır: "destek ayağı" bir ayaktır,
   * "koltuk destek mekanizması" bir mekanizmadır. Yalnız lemma eşleşmesiyle
   * bütün talebi hizmete çevirmek ölçülen bir hataydı; karar tek yetkili rol
   * modülünden okunur.
   */
  /**
   * BAĞLACIN SAĞINDA ADLANDIRILAN BÜTÜN ÜRÜN (1G).
   *
   * "Ofis için muhasebe yazılımı arıyorum" cümlesinde istenen şey bir yazılım
   * ÜRÜNÜdür; "Ofis" yalnız kullanım yeridir. Uyumluluk dalları rol yüzünden
   * kapandıktan sonra talep genel ürün dalına düşüyor ve adı "ürün" oluyordu —
   * kullanıcının yazdığı ifade başlıktan siliniyordu. İfade burada tek yerde
   * yakalanır ve ürün dalında ad olarak kullanılır; kural kategoriye,
   * markaya ya da kelimeye özel DEĞİLDİR.
   */
  const wholeProductTarget = (() => {
    const split = splitCompatibilityPhrase(text);
    if (!split) return null;
    const target = readRequestedTarget(split.requested).value;
    if (!target) return null;
    return classifyRequestedRelationTarget(split.parent, target).role === "WHOLE_PRODUCT"
      ? target
      : null;
  })();
  const serviceLemmaHit = findLemmaHit(text, SERVICE_LEMMAS);
  const serviceHit =
    !canonicalWholeProduct &&
    serviceLemmaHit &&
    serviceLemmaIsPhraseHead(text, serviceLemmaHit.index, serviceLemmaHit.raw)
      ? serviceLemmaHit
      : null;

  const hasCompatibilityTarget =
    Boolean(input.automotiveModel) ||
    identitySuggestsVehicle(input.identity) ||
    isKnownAutomotiveModelName(input.identity.model) ||
    isKnownAutomotiveModelName(input.identity.brand) ||
    Boolean(input.identity.brand && input.identity.model);

  // --- PART ---
  if (partHit && !wholeVehicle) {
    // Bare "motor" without a compatibility target often means powertrain
    // preference on a vehicle purchase. Model/entity + part noun → PART.
    const motorBareWithoutTarget =
      partHit.lemma === "motor" &&
      !MOTOR_PART_CONTEXT_RE.test(text) &&
      !hasCompatibilityTarget;
    const effectiveLemma =
      motorBareWithoutTarget
        ? null
        : partHit.lemma === "fren" && /balata/i.test(text)
          ? "balata"
          : partHit.lemma === "fren"
            ? null
            : partHit.lemma === "şarj" || partHit.lemma === "sarj"
              ? "şarj adaptörü"
              : partHit.lemma;

    if (effectiveLemma) {
      const pos = extractPositions(text, partHit.index);
      const baseName =
        effectiveLemma === "parça" || effectiveLemma === "parca"
          ? "parça"
          : effectiveLemma === "şarj adaptörü" ||
              effectiveLemma === "sarj adaptoru" ||
              effectiveLemma === "şarj adaptoru" ||
              effectiveLemma === "sarj adaptörü"
            ? "şarj adaptörü"
            : effectiveLemma;
      // When two component heads form one noun phrase ("kapak kulpu"), keep
      // the complete user target. The first lemma alone would collapse the
      // request to the parent part and lose the commercially relevant head.
      const laterPart = findLemmaHit(
        text.slice(partHit.index + partHit.raw.length),
        PART_LEMMAS,
      );
      const compoundCandidate = text
        .slice(partHit.index)
        .replace(/\s+(?:arıyorum|ariyorum|lazım|lazim|istiyorum|istiyom)\b[\s\S]*$/iu, "")
        .trim();
      const name =
        laterPart && compoundCandidate.length > baseName.length
          ? compoundCandidate
          : baseName;
      // Position tokens already in the noun must not be re-prefixed
      const nameLower = name.toLocaleLowerCase("tr-TR");
      const posSafe =
        pos &&
        !pos
          .split(/\s+/)
          .every((tok) => nameLower.includes(tok.toLocaleLowerCase("tr-TR")))
          ? pos
          : pos && !nameLower.includes(pos.toLocaleLowerCase("tr-TR"))
            ? pos
              .split(/\s+/)
              .filter((tok) => !nameLower.includes(tok.toLocaleLowerCase("tr-TR")))
              .join(" ") || null
            : null;
      const display = [posSafe, name].filter(Boolean).join(" ");

      evidence.push(partHit.raw);
      if (posSafe) evidence.push(posSafe);

      const safeParentKind: ParentEntityKind =
        input.categoryId === "machinery"
          ? "MACHINE"
          : input.categoryId === "automotive" ||
              (Boolean(input.automotiveModel) &&
                !NON_VEHICLE_CATEGORIES.has(input.categoryId ?? ""))
            ? "VEHICLE"
            : input.categoryId === "technology" ||
                input.categoryId === "appliances" ||
                input.categoryId === "home-kitchen" ||
                input.categoryId === "health" ||
                input.categoryId === "baby"
              ? "PRODUCT"
              : identitySuggestsVehicle(input.identity) &&
                  !NON_VEHICLE_CATEGORIES.has(input.categoryId ?? "")
                ? "VEHICLE"
                : "PRODUCT";

      if (accessoryHit) {
        alternatives.push({
          kind: "ACCESSORY",
          confidence: 0.55,
          evidence: [accessoryHit.raw],
        });
      }

      return {
        kind: decision("PART", 0.88, evidence),
        name: uv(name, {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          confidence: 0.9,
          evidence: [partHit.raw],
        }),
        displayPhrase: uv(display, {
          provenance: "EXPLICIT",
          source: "NORMALIZED_EXPLICIT",
          confidence: 0.9,
          evidence,
        }),
        position: posSafe
          ? uv(posSafe, {
              provenance: "EXPLICIT",
              source: "USER_EXPLICIT",
              confidence: 0.9,
              evidence: [posSafe],
            })
          : undefined,
        parentEntity: buildParentEntity(
          input.identity,
          safeParentKind,
          NON_VEHICLE_CATEGORIES.has(input.categoryId ?? "")
            ? null
            : input.automotiveModel,
        ),
        relation: decision("PART_OF", 0.85, ["part-of-parent"]),
        relationship: decision("PART_FOR_PRODUCT", 0.85, ["part-for-product"]),
        alternatives,
      };
    }
  }

  // Structural "X için Y" when Y looks like a spare and lemma path did not resolve
  /**
   * 98+ Faz I (2026-09-01): bağlaç diyakritiksiz de yazılır ("icin") ve
   * fiil her zaman yoktur. Ölçüldü: "bebek arabasi icin tekerlek ariyorum"
   * ve fiilsiz "Bebek arabası için tekerlek" bu bloğa hiç giremeyip bütün
   * ürün sanılıyordu. Bağlaç artık iki yazımıyla eşleşir; fiil koşulu,
   * cümlenin TAMAMI "X için Y" yapısındaysa aranmaz (fiilsiz talep de
   * talebin kendisidir), aksi hâlde eski gürültü koruması sürer.
   */
  const forPart = text.match(
    /(.+?)\s+(?:için|icin)\s+(.+?)(?:\s+(?:arıyorum|ariyorum|arıyom|ariyom|lazım|lazim|istiyorum|istiyom)|$)/iu,
  );
  if (
    !wholeVehicle &&
    // Açık üretim niyeti ilişki yapısını da yener (1F): "Fason üretim için
    // plastik parça ürettirmek" bir tedarik değil, ürettirme talebidir.
    !explicitManufactureIntent &&
    forPart?.[2] &&
    (/(?:arıyorum|ariyorum|arıyom|ariyom|lazım|lazim|olmasın|istiyorum|istiyom)/i.test(
      text,
    ) ||
      (forPart[0] ?? "").trim().length === text.trim().length)
  ) {
    const requested = forPart[2].trim();
    const requestedLower = requested.toLocaleLowerCase("tr-TR");
    /**
     * ÜST ÜRÜN KANITI HER İKİ DALIN DA ÖN KOŞULUDUR (1C).
     *
     * "X için Y" yapısı tek başına parça ilişkisi kurmaz: X kullanım YERİ,
     * kişi ya da amaç olabilir. Sözlük tuttuğunda bile ("rezistans",
     * "kapı kolu", "masa ayağı" PART_LEMMAS içindedir) ölçülen sonuç
     * bölünmüş bir zihindi — "Ev için rezistans" → kind=PART, part=null,
     * üst ürün=null, cümle "konut arıyorum.". Sözlük hedefin NE olduğunu
     * bilir, KİMİN İÇİN olduğunu bilmez; onu kanonik yetkinlik bilir.
     */
    const parentEvidence = resolvePartBearingParent(forPart[1] ?? "", {
      brand: input.identity.brand,
      model: input.identity.model,
      catalogModel: input.automotiveModel,
    });
    const looksLikePart =
      findLemmaHit(requested, PART_LEMMAS) ||
      /(?:parça|parca|yedek|motor|pompa|rulman|tampon|far|adaptör|adaptor)/i.test(
        requestedLower,
      );
    /**
     * İSTENEN ŞEYİN SEMANTİK ROLÜ — tek kanonik sınıflandırıcı (1G).
     *
     * Aynı soru daha önce iki farklı yerde soruluyordu: hizmet tarafı
     * `SERVICE_LEMMAS` taramasıyla, bütün ürün tarafı
     * `isCanonicalWholeProductPhrase` ile. İkisi de artık `requested-item-role`
     * içindeki TEK sınıflandırıcının içindedir; buradaki iki dal da onu
     * okur. `UNKNOWN` bir RET DEĞİLDİR — talep düşmez, yalnız kesinlik
     * iddia edilmez.
     */
    const requestedRole = classifyRequestedRelationTarget(forPart[1] ?? "",
      readRequestedTarget(requested).value ?? requested,
    ).role;
    const requestedIsCompatible =
      requestedRole !== "SERVICE" && requestedRole !== "WHOLE_PRODUCT" &&
      // Named accessories have their own role below; the generic structural
      // part fallback must not consume them merely because they follow "için".
      (!findLemmaHit(requested, ACCESSORY_LEMMAS) ||
        /(?:^|\s)ba[ğg]lant[ıi]\s+aparat[ıi](?![\p{L}\p{N}])/iu.test(requestedLower));
    if (parentEvidence && looksLikePart && requestedIsCompatible) {
      const lemmaHit = findLemmaHit(requested, PART_LEMMAS);
      const name = lemmaHit?.lemma === "parça" || lemmaHit?.lemma === "parca"
        ? "parça"
        : lemmaHit?.lemma ?? requested.split(/\s+/).slice(-2).join(" ");
      const pos = lemmaHit
        ? extractPositions(requested, lemmaHit.index)
        : extractPositions(requested, requested.length);
      /**
       * I22/I23 (2026-08-31): görünen ad iki eksen kuralıyla kurulur.
       * - Zenginleştirme: kullanıcının hedef ifadesi ("nemlendirme
       *   pompası") lemma'nın ("pompa") bütün sözcüklerini kapsıyorsa
       *   görünen ad kullanıcının hâlidir — başlık KB-11 bunu kaybediyordu.
       * - Konum: naif [pos, name] join'i belirteci çoğaltabiliyordu;
       *   birleşim tek yetkiliden yapılır.
       */
      const requestedTargetValue = readRequestedTarget(requested).value;
      const displayBase =
        name !== "parça" &&
        requestedTargetValue &&
        requestedTargetValue.length > name.length &&
        coversRequestedTokens(requestedTargetValue, name)
          ? requestedTargetValue.toLocaleLowerCase("tr-TR")
          : name;
      const display = mergePositionIntoPartName(pos, displayBase);
      const parentKind: ParentEntityKind =
        input.categoryId === "machinery"
          ? "MACHINE"
          : input.categoryId === "automotive" || input.automotiveModel
            ? "VEHICLE"
            : NON_VEHICLE_CATEGORIES.has(input.categoryId ?? "")
              ? "PRODUCT"
              : "VEHICLE";
      return {
        kind: decision("PART", 0.84, ["icin-structure", name, parentEvidence.code]),
        name: uv(name, {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          confidence: 0.85,
          evidence: [requested],
        }),
        displayPhrase: uv(display || name, {
          provenance: "EXPLICIT",
          source: "NORMALIZED_EXPLICIT",
          confidence: 0.85,
          evidence: [requested],
        }),
        position: pos
          ? uv(pos, {
              provenance: "EXPLICIT",
              source: "USER_EXPLICIT",
              confidence: 0.85,
              evidence: [pos],
            })
          : undefined,
        parentEntity: buildParentEntity(
          input.identity,
          parentKind,
          input.automotiveModel,
        ),
        relation: decision("PART_OF", 0.82, ["icin-part-of"]),
        relationship: decision("PART_FOR_PRODUCT", 0.82, ["icin-part-for"]),
      };
    }

    /**
     * --- AÇIK DÜNYA PARÇA ---
     *
     * Yukarıdaki dal KAPALI DÜNYADIR: hedefi `PART_LEMMAS` sözlüğünde arar.
     * Sözlük tutmayınca kullanıcının yazdığı parça adı üst ürünün MODELİ
     * olarak saklanıyordu ("… için rezistans" → `parentEntity.model =
     * "rezistans"`, `part = null`). Katalog bir allowlist DEĞİLDİR:
     * tanımadığı ad talebi geçersiz kılmaz.
     *
     * ÜST ÜRÜN KANITI ARTIK BU DALIN ÖN KOŞULU DEĞİLDİR (1F). Kanıt kapısı
     * tek yerde, `applyCompatibilityAuthority` içindedir: bu dal ADAYI üretir,
     * authority onu VERIFIED ise CONFIDENT, değilse TENTATIVE olarak
     * derecelendirir. İki yerde kapı tutmak, kanıtsız parent'ta talebi
     * tamamen düşürüyordu — "Matbaa makinesi için kontrol paneli arıyorum"
     * INDUSTRIAL_EQUIPMENT'a düşüp cümle "arıyorum."e iniyordu (ölçüldü).
     *
     * Geriye iki yapısal koşul kalır: sağda somut bir hedef ifade bulunması ve
     * o hedefin bütün bir ürünü adlandırmaması.
     *
     * Kanıt ve güven KASITLI olarak katalog parçasından ayrıdır: sözcükler
     * kullanıcının kendi sözcükleridir (`provenance: EXPLICIT`) ama PARÇA
     * OLMA bilgisi sözdiziminden türetilmiştir, katalogla doğrulanmamıştır.
     */
    /**
     * KULLANIM BAĞLAMI PARÇA İLİŞKİSİ KURAMAZ (S2A).
     *
     * Açık dünya dalı, sağdaki ifadenin rolü bilinmediğinde ilişkiyi PARÇA
     * adayı sayar. Sol taraf hiçbir ürün kanıtı taşımıyorsa ("Ambalaj için
     * özel kesim kutu", "E-ticaret için karton kutu") ortada bir üst ürün
     * yoktur; kullanıcının istediği şey SAĞDAKİ nesnedir. Karar burada
     * verilmez, ilişkinin tek yetkilisi olan `readUsageContextSplit`ten
     * okunur — bileşen rolündeki hedefler (ön far, SEO eklentisi) o kuraldan
     * hiç geçmediği için parça ilişkileri korunur.
     */
    const usageContextOnly = readUsageContextSplit(text) != null;
    const openTarget = readRequestedTarget(requested).value;
    if (
      openTarget &&
      !usageContextOnly &&
      // Sağdaki ifadenin rolü tek kanonik sınıflandırıcıdan okunur: hizmet
      // ("teknik destek") ve bütün ürün ("televizyon", "muhasebe yazılımı")
      // bileşen olamaz; modül/eklenti olabilir; bilinmeyen rol reddedilmez.
      requestedIsCompatible &&
      // Hedef, solun kendisi olamaz.
      !containsPhraseToken(forPart[1] ?? "", openTarget)
    ) {
      const evidenceOpen = [
        "open-world-part",
        "icin-structure",
        ...(parentEvidence ? [parentEvidence.code] : []),
      ];
      // Sol taraf pozitif olarak ürün/makine diye tanındığı için burada
      // VEHICLE tahmini yapılmaz — yalnız ölçülebilen tür kullanılır.
      const openParentKind: ParentEntityKind =
        input.categoryId === "machinery"
          ? "MACHINE"
          : input.categoryId === "automotive" || input.automotiveModel
            ? "VEHICLE"
            : "PRODUCT";
      return {
        kind: decision("PART", 0.7, evidenceOpen),
        name: uv(openTarget, {
          provenance: "EXPLICIT",
          source: "DETERMINISTIC_INFERENCE",
          confidence: 0.6,
          evidence: evidenceOpen,
        }),
        displayPhrase: uv(openTarget, {
          provenance: "EXPLICIT",
          source: "DETERMINISTIC_INFERENCE",
          confidence: 0.6,
          evidence: evidenceOpen,
        }),
        parentEntity: buildParentEntity(
          input.identity,
          openParentKind,
          input.automotiveModel,
        ),
        relation: decision("PART_OF", 0.65, ["icin-part-of", "open-world-part"]),
        relationship: decision("PART_FOR_PRODUCT", 0.65, [
          "icin-part-for",
          "open-world-part",
        ]),
      };
    }
  }

  // --- ACCESSORY ---
  // Manufacturing verbs (bastır…) win over accessory lexicon (e.g. çanta)
  const manufactureVerbEarly =
    /(?:^|[^\p{L}\p{N}])(?:bastır\w*|bastir\w*|baskı|baski|imalat|ürettir\w*|urettir\w*)(?=[^\p{L}\p{N}]|$)/iu.test(
      text,
    );
  if (
    accessoryHit &&
    !wholeVehicle &&
    !manufactureVerbEarly &&
    input.intent !== "MANUFACTURE"
  ) {
    evidence.push(accessoryHit.raw);
    if (partHit) {
      alternatives.push({
        kind: "PART",
        confidence: 0.5,
        evidence: [partHit.raw],
      });
    }
    const parentKind = parentKindFromContext(input.categoryId, "ACCESSORY");
    return {
      kind: decision("ACCESSORY", 0.82, evidence),
      name: uv(accessoryHit.lemma, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.88,
        evidence: [accessoryHit.raw],
      }),
      displayPhrase: uv(accessoryHit.lemma, {
        provenance: "EXPLICIT",
        source: "NORMALIZED_EXPLICIT",
        confidence: 0.88,
        evidence,
      }),
      parentEntity: buildParentEntity(
        input.identity,
        parentKind === "OTHER" ? "PRODUCT" : parentKind,
        input.automotiveModel,
      ),
      relation: decision("ACCESSORY_FOR", 0.8, ["accessory-for"]),
      relationship: decision("ACCESSORY_FOR_PRODUCT", 0.8, ["accessory-for-product"]),
      alternatives,
    };
  }

  // Manufacture signals before SERVICE — "50.000 adet kutu yaptırmak" is not a service job.
  const mfgProductEarly = detectManufactureProduct(text);
  /**
   * MİKTAR BİRİMİ ÜRETİM NESNESİ DEĞİLDİR (I44f). "steril eldiven arıyorum,
   * 100 kutu" cümlesinde 'kutu', sayı otoritesinin QUANTITY kararının
   * birimidir; ürün adı yalnız bu birim rolünde geçiyorsa üretim niyeti
   * kuramaz. Açık üretim fiili ("kutu ürettirmek") aşağıdaki üçüncü
   * disjunkttan geçmeye devam eder.
   */
  const mfgProductOnlyQuantityUnit = (() => {
    if (!mfgProductEarly) return false;
    const lower = text.toLocaleLowerCase("tr-TR");
    const noun = mfgProductEarly.product.toLocaleLowerCase("tr-TR");
    const quantitySpans = classifyNumbers(text)
      .filter((n) => n.role === "QUANTITY")
      .map((n) => [n.index, n.index + n.raw.length] as const);
    let at = lower.indexOf(noun);
    if (at < 0) return false;
    while (at >= 0) {
      const end = at + noun.length;
      const insideQuantity = quantitySpans.some(
        ([qs, qe]) => at >= qs && end <= qe,
      );
      if (!insideQuantity) return false;
      at = lower.indexOf(noun, end);
    }
    return true;
  })();
  const manufactureQuantity =
    input.quantity != null ||
    /(?:^|[^\p{L}\p{N}])(?:\d+[.\d]*\s*)?(?:adet|bin|tane)(?=[^\p{L}\p{N}]|$)/iu.test(
      text,
    );
  // "yaptırmak" is a commission verb: with a known manufacture product as its
  // object ("kartvizit yaptırmak") it means production, not a service visit.
  // Without this, the SERVICE trigger two branches below claims it and the
  // category gets overridden to services (business cards asked "Sıklık?").
  const commissionVerb =
    /(?:^|[^\p{L}\p{N}])(?:yaptır\w*|yaptir\w*)(?=[^\p{L}\p{N}]|$)/iu.test(text);
  const manufactureAsk =
    input.intent === "MANUFACTURE" ||
    (mfgProductEarly &&
      !mfgProductOnlyQuantityUnit &&
      (manufactureQuantity || commissionVerb)) ||
    /(?:^|[^\p{L}\p{N}])(?:bastır\w*|bastir\w*|ürettir\w*|urettir\w*|imalat)(?=[^\p{L}\p{N}]|$)/iu.test(
      text,
    );

  // --- SERVICE ---
  const serviceNegated =
    /(?:servis|bakım|bakim|tamir|onarım|onarim)\s*istemiyorum/i.test(text) ||
    /kendisini\s*(?:arıyorum|ariyorum)/i.test(text);
  /**
   * KANONİK ROL SINIFLANDIRICISININ SERVICE KARARI KIND'A TAŞINIR
   * (98+ Faz I, 2026-09-01). "logo tasarımı arıyorum" ifadesini tek yetkili
   * rol modülü taksonomiden SERVICE olarak çözüyordu
   * (tax:services:...:grafik-ve-logo-tasarimi SERVICE_TYPE) ama bu dal
   * yalnız SERVICE_LEMMAS sözlüğüne baktığı için kind PRODUCT çıkıyor ve
   * profesyonel metin öznesiz kalıyordu (ölçüldü). İkinci bir sözlük
   * KURULMAZ: karar zaten hesaplanan canonicalHeadVerdict'ten okunur ve
   * hizmet adı kullanıcının kendi ifadesidir.
   */
  const canonicalServicePhrase =
    canonicalHeadVerdict.role === "SERVICE" &&
    canonicalHeadVerdict.provenance !== "NONE"
      ? canonicalHeadVerdict.evidence[0] ?? null
      : null;
  /**
   * ÇIPLAK AD BACAĞI DA KONUM KURALINA TABİDİR (98+ Part IV): fiil
   * sonrası "montaj/bakım" eşlik eden spektir; tek yetkili kural
   * requested-item-role'den okunur (fiil bacakları yaptır/boyat muaf).
   */
  /**
   * ÇIPLAK HİZMET ADI NİTELEYİCİ DE OLABİLİR (2026-09-25).
   *
   * Türkçe ad tamlamasında baş SONDADIR: "bakım fırçası"nda istenen şey
   * FIRÇADIR, "bakım" onu niteler. Kural konumu okumuyordu ve sözcüğün
   * varlığını yeterli sayıyordu. Ölçüldü (`qa/open-set`, dev yarısı): "Köpek
   * için tüy bakım fırçası arıyorum" öznesi SERVICE oluyor, genel hizmet
   * pazarı talebi EMİN biçimde `services` köküne bağlıyordu — bir fırça
   * talebini temizlik/bakım ustalarına gönderiyordu.
   *
   * Ölçüt İKİNCİ BİR KURAL DEĞİL: baş denetimi bu depoda zaten tek yetkiliye
   * sahiptir (`requested-item-role` → `serviceLemmaIsPhraseHead`, 1G) ve
   * "destek ayağı", "koltuk destek mekanizması" için aynı işi yapıyordu.
   * Çıplak ad bacağı o yetkiliye hiç sormuyordu; artık soruyor.
   */
  const bareServiceNoun = (() => {
    const m =
      /(?:^|[^\p{L}\p{N}])(montaj|bakım|bakim)(?=[^\p{L}\p{N}]|$)/iu.exec(
        text,
      );
    if (!m) return false;
    const lemma = m[1] ?? "";
    const lemmaIndex = m.index + m[0].length - lemma.length;
    return serviceLemmaIsPhraseHead(text, lemmaIndex, lemma);
  })();
  if (
    !serviceNegated &&
    !manufactureAsk &&
    (input.intent === "SERVICE" ||
      serviceHit ||
      canonicalServicePhrase ||
      bareServiceNoun ||
      /(?:^|[^\p{L}\p{N}])(?:yaptır\w*|yaptir\w*|boyat\w*)(?=[^\p{L}\p{N}]|$)/iu.test(
        text,
      ))
  ) {
    const serviceLemma =
      serviceHit?.lemma ??
      canonicalServicePhrase ??
      (/\bboya|boyat|badana/i.test(text)
        ? "boyama"
        : /\bbakım|bakim/i.test(text)
          ? "bakım"
          : /\bmontaj|kurulum/i.test(text)
            ? "montaj"
            : "servis");
    // Generic heads ("hizmeti", "danışmanlığı") retain their specialty.
    // Reuse the same request-phrase boundary as products, without carrying
    // location/mode modifiers into the service's name.
    const servicePhrase = userProductPhrase(text, input.identity)
      ?.replace(/^(?:(?:uzaktan|yerinde)\s+)+/iu, "");
    // A location or audience prefix can make the whole user phrase longer
    // than the conservative product-phrase window ("Ankara'da yerinde web
    // tasarım hizmeti"). Keep the explicitly named service specialty while
    // dropping that context; this preserves the user's existing service
    // contract without inventing a new question.
    const specialtyService = text.match(
      /\b(?:web\s+tasarım|web\s+tasarim|yazılım(?:\s+geliştirme)?|yazilim(?:\s+gelistirme)?|logo\s+tasarımı|logo\s+tasarimi|grafik(?:\s+ve\s+logo)?\s+tasarımı|grafik(?:\s+ve\s+logo)?\s+tasarim)(?:\s+(?:hizmeti|danışmanlığı|danismanligi|danışmanlık|danismanlik))?/iu,
    )?.[0] ?? null;
    // Commissioned digital objects are not a generic repair/service visit.
    const commissionedDigital = text.match(
      /(?:^|[^\p{L}\p{N}])((?:şirket\s+|sirket\s+)?logosu|logo|web\s+sitesi)\s+(?:yaptır|yaptir)\w*/iu,
    )?.[1] ?? null;
    const serviceName = commissionedDigital ?? specialtyService ?? (servicePhrase &&
      /(?:hizmet(?:i)?|danışmanl[ıi][kğ][ıi]?|danismanli[kğ]i?)$/iu.test(servicePhrase)
      ? servicePhrase : serviceLemma);
    const target = detectServiceTarget(text);
    const serviceEvidence = commissionedDigital ?? specialtyService ?? serviceLemma;
    evidence.push(serviceEvidence);
    if (target) evidence.push(target);

    const parent = buildParentEntity(
      input.identity,
      identitySuggestsVehicle(input.identity) || input.automotiveModel
        ? "VEHICLE"
        : "OTHER",
      input.automotiveModel,
    );

    return {
      kind: decision("SERVICE", 0.86, evidence),
      name: uv(serviceName, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.85,
        evidence: [serviceEvidence],
      }),
      displayPhrase: uv(
        target && !serviceName.includes(target) ? `${target} ${serviceName}` : serviceName,
        {
          provenance: "EXPLICIT",
          source: "NORMALIZED_EXPLICIT",
          confidence: 0.85,
          evidence,
        },
      ),
      serviceType: uv(serviceName, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.85,
        evidence: [serviceEvidence],
      }),
      target: target
        ? uv(target, {
            provenance: "EXPLICIT",
            source: "USER_EXPLICIT",
            confidence: 0.85,
            evidence: [target],
          })
        : undefined,
      parentEntity: parent,
      relation: decision("SERVICE_FOR", 0.8, ["service-for"]),
      relationship: decision("SERVICE_FOR_OBJECT", 0.8, ["service-for-object"]),
    };
  }

  // --- MANUFACTURE ---
  // Note: bare "baskı" must not steal whole "baskı makinesi" equipment purchases.
  const mfgProduct = mfgProductEarly;
  const wholePrintMachine =
    /(?:baskı|baski|ofset)\s*makine/i.test(text) ||
    /makine(?:si)?\s*(?:arıyorum|ariyorum|lazım|lazim)/i.test(text);
  if (manufactureAsk && !(wholePrintMachine && !mfgProduct)) {
    /* 98+ Part II: yer tutucu "üretim" yerine kullanıcının kendi ürün öbeği
       ("Broşür bastırmak istiyorum" → "Broşür"); uydurma yok, öbek yoksa
       yer tutucu kalır ve publish köprüsü onu taşımaz. */
    const mfgUserPhrase = userProductPhrase(text, input.identity);
    /* Kullanıcının TAM öbeği, indirgeme lemmasını kapsıyorsa adı o taşır:
       "Karton kutu ürettirmek" → "kutu" değil "Karton kutu" (ölçüldü). */
    const name =
      mfgUserPhrase &&
      mfgProduct?.product &&
      mfgUserPhrase
        .toLocaleLowerCase("tr-TR")
        .includes(mfgProduct.product.toLocaleLowerCase("tr-TR"))
        ? mfgUserPhrase
        : mfgProduct?.product ?? mfgUserPhrase ?? "üretim";
    evidence.push(name);
    return {
      kind: decision("MANUFACTURED_ITEM", 0.88, evidence),
      name: uv(name, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.85,
        evidence: [name],
      }),
      displayPhrase: uv(
        [mfgProduct?.modifier && !name.includes(mfgProduct.modifier) ? mfgProduct.modifier : null, name].filter(Boolean).join(" "),
        {
          provenance: "EXPLICIT",
          source: "NORMALIZED_EXPLICIT",
          confidence: 0.85,
          evidence,
        },
      ),
      relation: decision("MANUFACTURED_AS", 0.8, ["manufacture"]),
      relationship: decision("MANUFACTURE_REQUEST", 0.88, ["manufacture-request"]),
    };
  }

  // --- REAL ESTATE ---
  if (
    (input.categoryId === "real-estate" || input.roomCount) &&
    !hasFurnitureObjectNoun(text)
  ) {
    /**
     * EMLAK KANITI İŞLEM TÜRÜNDEN DE GELEMEZ (KB-16).
     *
     * Dalın tetikleyicisinde `intent === "RENT" || intent === "SELL"` ve
     * `listingType` vardı. Üçü de İŞLEM hakkındadır, NESNE hakkında değil:
     * "Araç kiralamak istiyorum", "Forklift kiralamak istiyorum" ve "Hasta
     * yatağı arıyorum kiralık" bu yüzden emlak konusuna düşüyor, talep yanlış
     * teklif havuzuna gidiyordu. Kiralamak ve satmak her kategoride yapılır;
     * emlak kanıtı emlak NESNESİNDEN gelir. Kalan iki tetikleyici nesne
     * kanıtıdır: kategori otoritesinin real-estate kararı ve oda düzeni
     * (2+1) — ikincisi yalnız konutta anlamlıdır.
     *
     * EMLAK KANITI KULLANIM BAĞLAMINDAN GELEMEZ (1H).
     *
     * `input.categoryId` ham cümlenin tamamından türetiliyor; "Ev için klima
     * arıyorum" cümlesinde soldaki "Ev" kategoriyi real-estate yapıyor ve bu
     * dal ateşleniyordu — kullanıcının yazdığı KLİMA tamamen kayboluyordu.
     *
     * Sağ tarafta ayrı bir talep hedefi kurulmuşsa emlak belirteci ORADA
     * aranır. "Ailem için 3+1 daire" hedefinde "daire" bulunur ve dal
     * çalışmaya devam eder; "Ev için klima" hedefinde bulunmaz ve talep
     * emlak sayılmaz. Kullanıcının açıkça yazdığı yapısal emlak sinyalleri
     * (satılık/kiralık, oda sayısı) kuralı her hâlükârda geçersiz kılar.
     */
    const usage = readUsageContextSplit(text);
    const propScope = usage ? usage.target : text;
    /**
     * 98+ Part II (2026-09-01): kullanıcının adlandırdığı BÜTÜN mülk türleri
     * kendi sözcüğüyle taşınır — "Satılık arsa" ve "Ofis kiralamak" talepleri
     * "gayrimenkul" jeneriğine düşüyordu (ölçüldü). Sözcük sınıfı, emlak
     * kategori sözlüğünün mülk çıpalarıyla aynıdır.
     */
    const namedProp = (() => {
      const PROP_WORDS = [
        ["dükkan", /(?:^|[^\p{L}\p{N}])(?:dükkan|dukkan)(?=[^\p{L}\p{N}]|$)/iu],
        ["daire", /(?:^|[^\p{L}\p{N}])daire(?=[^\p{L}\p{N}]|$)/iu],
        ["arsa", /(?:^|[^\p{L}\p{N}])arsa(?=[^\p{L}\p{N}]|$)/iu],
        ["villa", /(?:^|[^\p{L}\p{N}])villa(?=[^\p{L}\p{N}]|$)/iu],
        ["ofis", /(?:^|[^\p{L}\p{N}])ofis(?=[^\p{L}\p{N}]|$)/iu],
        ["işyeri", /(?:^|[^\p{L}\p{N}])(?:işyeri|isyeri)(?=[^\p{L}\p{N}]|$)/iu],
        ["konut", /(?:^|[^\p{L}\p{N}])konut(?=[^\p{L}\p{N}]|$)/iu],
        ["ev", /(?:^|[^\p{L}\p{N}])ev(?=[^\p{L}\p{N}]|$)/iu],
      ] as const;
      for (const [word, re] of PROP_WORDS) {
        if (re.test(propScope)) return word;
      }
      return null;
    })();
    const structuralProperty = Boolean(input.roomCount || input.listingType);
    /**
     * 98+ Part IV: "villa temizliği haftalık" bir TEMİZLİK talebidir —
     * baş konumdaki hizmet lemması varken mülk sözcüğü emlak öznesi
     * üretemez (ölçüldü: kind REAL_ESTATE, metin "villa arıyorum."
     * oluyordu). Hizmet dalı aşağıda kendi kanıtıyla değerlendirilir.
     */
    const prop = serviceHit
      ? null
      : namedProp ?? (usage && !structuralProperty ? null : "gayrimenkul");
    // Kanıt yoksa dal ATEŞLENMEZ; talep aşağıdaki dallarda değerlendirilmeye
    // devam eder (erken dönüş yok — hiçbir talep sessizce düşmez).
    if (prop != null) {
      return {
        kind: decision("REAL_ESTATE", 0.9, [prop]),
        name: uv(prop, {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          confidence: 0.85,
          evidence: [prop],
        }),
        displayPhrase: uv(prop, {
          provenance: "EXPLICIT",
          source: "NORMALIZED_EXPLICIT",
          confidence: 0.85,
          evidence: [prop],
        }),
        relationship: decision("PROPERTY_REQUEST", 0.9, ["property-request"]),
        relation: decision("UNKNOWN", 0.5, []),
      };
    }
  }

  // --- INDUSTRIAL EQUIPMENT (whole) ---
  // Only when no part/accessory already resolved; require explicit machine ask
  if (
    (input.categoryId === "machinery" ||
      /(?:^|[^\p{L}\p{N}])(?:makine|pres|ofset)(?=[^\p{L}\p{N}]|$)/iu.test(text)) &&
    !partHit &&
    !accessoryHit &&
    /* 98+ Part IV: baş isim makine-dışı kanonik bir ürüne çözülüyorsa
       ("traktör lastiği" → lastik) bütün-makine dalı talebi sahiplenemez. */
    !(
      canonicalHeadVerdict.role === "WHOLE_PRODUCT" &&
      (() => {
        const aranan =
          canonicalHeadVerdict.head ?? canonicalHeadVerdict.evidence[0] ?? null;
        if (!aranan) return false;
        const node = classifyTaxonomyPhrase(aranan);
        return Boolean(node && node.categoryId !== "machinery");
      })()
    ) &&
    (acquiresWholeObject(input.intent) ||
      /* 98+ Faz I (2026-09-01): fiilsiz "CNC tezgahı" da bütün makine
         talebidir — araç dalıyla aynı kural (intent UNKNOWN kabul);
         kategori/makine kanıtı zaten koşulun başında aranıyor. */
      input.intent === "UNKNOWN" ||
      /ikinci\s*el|makine\s*(?:arıyorum|lazım|ariyorum|lazim)/i.test(text))
  ) {
    return {
      kind: decision("INDUSTRIAL_EQUIPMENT", 0.85, ["machinery"]),
      name: uv(
        userProductPhrase(text, input.identity) ||
          [input.identity.brand, input.identity.model].filter(Boolean).join(" ") ||
          "makine",
        {
          provenance: "EXPLICIT",
          source: "USER_EXPLICIT",
          confidence: 0.8,
          evidence: ["machinery-whole"],
        },
      ),
      parentEntity: undefined,
      relationship: decision("PRODUCT_REQUEST", 0.8, ["equipment-request"]),
      relation: decision("UNKNOWN", 0.4, []),
    };
  }

  // --- VEHICLE (whole) ---
  // Never default non-auto categories to VEHICLE (numeric false positives → "Araç").
  const categoryBlocksVehicle = NON_VEHICLE_CATEGORIES.has(
    input.categoryId ?? "",
  );
  const autoModelCredible =
    Boolean(input.automotiveModel) &&
    !categoryBlocksVehicle &&
    (input.categoryId === "automotive" ||
      input.categoryId == null ||
      identitySuggestsVehicle(input.identity));
  if (
    !categoryBlocksVehicle &&
    !canonicalHeadBlocksVehicle &&
    (wholeVehicle ||
      autoModelCredible ||
      (input.categoryId === "automotive" &&
        (acquiresWholeObject(input.intent) || input.intent === "UNKNOWN") &&
        !partHit &&
        !accessoryHit &&
        (explicitVehiclePurchase || identitySuggestsVehicle(input.identity))))
  ) {
    const parent = buildParentEntity(
      input.identity,
      "VEHICLE",
      input.automotiveModel,
    );
    const label = parentDisplay(parent) || "araç";
    return {
      kind: decision("VEHICLE", 0.85, ["vehicle-request"]),
      name: uv(label, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.8,
        evidence: ["vehicle"],
      }),
      parentEntity: parent,
      relationship: decision("VEHICLE_REQUEST", 0.85, ["vehicle-request"]),
      relation: decision("UNKNOWN", 0.4, []),
    };
  }

  // Ayrı satın alınan el aleti sapı tek başına marka ya da makine kanıtı değildir.
  const toolHandle = !input.categoryId && (input.intent === "BUY" || input.intent === "UNKNOWN")
    ? text.match(/^(?:ah[şs]ap\s+|tahta\s+)?(?:k[üu]rek|t[ıi]rm[ıi]k|[çc]apa|kazma|balta|[çc]eki[çc])\s+sap[ıi](?=\s*(?:$|[.,!?]|ar[ıi]yorum|laz[ıi]m|istiyorum|almak))/iu)?.[0]
    : null;
  // --- PRODUCT (whole retail) ---
  if (
    /* 98+ Faz I (2026-09-01): hizmet pazarında (services) çıplak BUY niyeti
       tek başına PRODUCT iddia edemez — "dugun fotogrfcisi ariyorum" (typo)
       hizmet lemmasını kaçırınca 0.75 güvenle PRODUCT üretiyordu (ölçüldü).
       Belirsizlikte UNKNOWN dürüstlüğü yüksek güvenli yanlıştan iyidir. */
    (input.intent === "BUY" &&
      (input.categoryId != null
        ? input.categoryId !== "services"
        : /* Kategori çözülmese de kanonik rol bütün ürün diyorsa ürün
             kanıtı vardır — "Jeneratör arıyorum 100 kVA" (ölçüldü). */
          canonicalHeadVerdict.role === "WHOLE_PRODUCT")) ||
    /* 98+ Part IV: baş isim kanonik BÜTÜN ÜRÜNE çözülüyorsa bu tek başına
       ürün kanıtıdır — fiilsiz "traktör lastiği 16.9-30" kind'sız
       kalıyordu (ölçüldü). */
    canonicalHeadVerdict.role === "WHOLE_PRODUCT" ||
    input.identity.brand ||
    input.identity.model ||
    input.categoryId === "appliances" ||
    input.categoryId === "technology" ||
    input.categoryId === "home-kitchen" ||
    input.categoryId === "furniture" ||
    input.categoryId === "baby" ||
    input.categoryId === "health" ||
    hasFurnitureObjectNoun(text) ||
    // Kullanıcı bağlacın sağında bütün bir ürün adlandırdıysa bu bir ürün
    // talebidir; soldaki kullanım bağlamının kategorisi onu düşüremez (1H).
    Boolean(toolHandle || wholeProductTarget)
  ) {
    const parent = buildParentEntity(input.identity, "PRODUCT");
    // Kullanıcı bağlacın sağında bütün bir ürün adlandırdıysa ad ODUR; soldaki
    // kullanım yerinden türetilen marka/model adayı onu bastıramaz.
    /**
     * KANONİK BAŞ, YER TUTUCUDAN VE MARKADAN ÖNCE GELİR (98+ Part II,
     * 2026-09-01). Ölçüldü (1077 korpus): "Buzdolabı arıyorum" gibi düz
     * ürün taleplerinde ad "ürün" yer tutucusuna, "Arçelik bulaşık
     * makinesi"nde MARKAYA düşüyordu; publish köprüsü yer tutucuyu haklı
     * olarak taşımadığı için keşif ürün kanalı %5,2'de kalıyordu. Rol
     * sınıflandırıcısı başı kullanıcının SÖZCÜĞÜYLE çözer (evidence[0]
     * orijinal jeton/ifade); marka bir ürün türü DEĞİLDİR ve ad zincirinde
     * en sona iner.
     */
    const userPhrase = userProductPhrase(text, input.identity);
    const canonicalHeadProductPhrase =
      canonicalHeadVerdict.role === "WHOLE_PRODUCT"
        ? userPhrase ??
          canonicalHeadVerdict.evidence[0] ??
          canonicalHeadVerdict.head ??
          null
        : userPhrase;
    const label =
      toolHandle ||
      wholeProductTarget ||
      canonicalHeadProductPhrase ||
      parentDisplay(parent) ||
      input.identity.model ||
      input.identity.brand ||
      "ürün";
    return {
      kind: decision("PRODUCT", 0.75, ["product-request"]),
      name: uv(String(label), {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.7,
        evidence: [
          wholeProductTarget
            ? "icin-whole-product-target"
            : canonicalHeadProductPhrase
              ? "canonical-head-product"
              : "product",
        ],
      }),
      parentEntity: parent,
      relationship: decision("PRODUCT_REQUEST", 0.75, ["product-request"]),
      relation: decision("UNKNOWN", 0.3, []),
    };
  }

  return {
    kind: decision("UNKNOWN", 0.2, ["no-subject-evidence"]),
    relationship: decision("UNKNOWN", 0.2, []),
    relation: decision("UNKNOWN", 0.2, []),
  };
}

/**
 * KULLANICININ ÜRÜN AD-ÖBEĞİ (98+ Part II, 2026-09-01).
 *
 * İstek fiilinden ÖNCE gelen sözcükler Türkçe talepte ürün öbeğidir:
 * "Oyun bilgisayarı arıyorum 32 GB RAM olsun" → "Oyun bilgisayarı",
 * "Arçelik bulaşık makinesi bakıyorum" → (marka soyulur) "bulaşık makinesi".
 * Yalnız kullanıcının KENDİ sözcükleri döner (uydurma yok); güvenli değilse
 * null. Selamlama yan cümleleri atılır; rakam ve rakamı izleyen birim
 * jetonları öbekten çıkar; marka/model jetonları başta soyulur (marka bir
 * ürün türü değildir).
 */
function userProductPhrase(
  text: string,
  identity: IdentityLite,
): string | null {
  /* Rakamlar arasındaki nokta ve virgül cümle sınırı değildir. Sayfa tutarı
     binlik noktayla yazar ("50.000 TL", "5.000 adet"); öbek o noktadan
     bölünüyor ve ürün baş isme iniyordu ("oyun bilgisayarı 50.000 TL" için
     "bilgisayarı"; noktasız yazımda "oyun bilgisayarı" çıkıyordu). */
  const clauses = String(text ?? "")
    .split(/[;:!?]|[.,](?!\d)|(?<!\d)[.,]/)
    .map((x) => x.trim())
    .filter(Boolean);
  /* İstek fiili taşıyan İLK yan cümle ürün öbeğini taşır ("Buzdolabı
     arıyorum, no-frost olsun" → 1. cümle); hiçbirinde yoksa son cümle
     (selamlama atılır: "Merhaba, X arıyorum" → 2. cümle). */
  const hasReqVerb = (cl: string) =>
    cl.split(/\s+/u).some((w) => {
      const f = foldRoleToken(w);
      if (REQUEST_VERB_WORDS.has(f)) return true;
      return w.length >= 6 && /(?:yorum|iyom|mak|mek)$/u.test(f) && !/(?:olmak)$/u.test(f);
    });
  const lastClause = clauses.find(hasReqVerb) ?? clauses.pop() ?? "";
  /**
   * "İÇİN" YAPISI BU YARDIMCININ YETKİSİ DEĞİLDİR (98+ Part IV düzeltmesi):
   * uyumluluk/kullanım-bağlamı cümlelerinde ad, kendi dallarında kurulur;
   * öbek "için"i yutarsa hem ada bağlaç sızar hem de çözümsüz uyumluluk
   * hedefi kaydı (capability-unknown) bastırılır (ölçüldü, I21).
   *
   * KAPSAM SINIRI (aynı dalganın ikinci ölçümü): denetim tüm cümleye değil,
   * fiil kesitinden ÖNCEKİ aday pencereye uygulanır. "Kompresör arıyorum
   * atölye için" cümlesinde "için" fiilden SONRA gelir — aday pencere
   * ("Kompresör") temizdir ve meşru ad düşürülmemelidir (ölçüldü, mach-08).
   */
  const tokens = lastClause.split(/\s+/u).filter(Boolean);
  if (!tokens.length) return null;
  const isVerbTail = (w: string) => {
    const f = foldRoleToken(w);
    if (VERB_TAIL_WORDS.has(f) || REQUEST_VERB_WORDS.has(f)) return true;
    return (
      (w.length >= 6 && /(?:yorum|iyom)$/u.test(f)) ||
      /* Ettirgen mastarın İNCE ünlü uyumu da fiildir: "diktirmek",
         "yeniletmek" ada sızıyordu (ölçüldü, 98+ Part IV). */
      (w.length >= 7 &&
        /(?:tirmak|tirmek|turmak|turmek|dirmak|dirmek|durmak|durmek|lamak|lemek|latmak|letmek)$/u.test(
          f,
        ))
    );
  };
  let end = tokens.length;
  for (let i = 0; i < tokens.length; i++) {
    if (isVerbTail(tokens[i] ?? "")) {
      end = i;
      break;
    }
  }
  let words = tokens.slice(0, end);
  if (
    words.some((w) =>
      /^(?:için|icin)$/iu.test(w.replace(/[^\p{L}\p{N}]+/gu, "").toLocaleLowerCase("tr-TR")),
    )
  ) {
    return null;
  }
  // Rakam ve rakamı izleyen kısa birim jetonları öbek dışıdır.
  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i] ?? "";
    if (/\d/.test(w)) continue;
    if (w.length <= 8 && /\d/.test(words[i - 1] ?? "")) continue;
    kept.push(w);
  }
  words = kept;
  // Baştaki marka/model jetonları soyulur.
  const idBits = new Set(
    [identity.brand, identity.model]
      .filter((v): v is string => Boolean(v))
      .flatMap((v) => v.split(/\s+/u))
      .map((v) => foldRoleToken(v)),
  );
  while (words.length && idBits.has(foldRoleToken(words[0] ?? ""))) {
    words.shift();
  }
  /* Baştaki 1. tekil iyelik+yönelme jetonu KONUM/YARARLANICI bağlamıdır,
     ürün adı değil: "işyerime güvenlik kamerası", "evime klima" (ölçüldü,
     98+ Part IV). Desen morfolojiktir ve BİLEREK dardır: iyelik eki YÜKSEK
     ünlülüdür (-ım/-im/-um/-üm), fiil-isim -ma/-me ise düşük ünlü taşır —
     "paketleme makinesi"nin "paketleme"si bu kapıdan geçemez (ölçüldü:
     geniş desen onu soyup ürünü "makinesi"ne indiriyordu). Ünlü-sonlu
     gövdelerin çıplak -m'li hâli ("kafeme") bilinçli kapsam dışıdır —
     yanlış soyma riski sıfır tutulur. Yalnız baş jeton, yalnız ad başka
     sözcük bırakıyorsa soyulur. */
  while (
    words.length > 1 &&
    /^\p{L}{2,}[ıiuü]m[ea]$/iu.test(
      (words[0] ?? "").toLocaleLowerCase("tr-TR"),
    )
  ) {
    words.shift();
  }
  if (words.length < 1 || words.length > 4) return null;
  if (words.some((w) => w.length < 2)) return null;
  /* Zamir/gösterme sözcükleri ürün ADI değildir: "yenisini arıyorum"
     cümlesinde ad "yenisini" oluyordu (ölçüldü). Öbek zamirse ürün adı
     üretilmez; karar diğer kanallara kalır. */
  if (
    words.every((w) =>
      /^(?:yeni(?:si|sini)?|aynısı|aynisi|aynısını|aynisini|biri|birini|bunu|şunu|sunu|onu|böyle|boyle|şöyle|soyle|tane|adet)$/iu.test(
        foldRoleToken(w) === "" ? w : w.toLocaleLowerCase("tr-TR"),
      ),
    )
  ) {
    return null;
  }
  return words.join(" ");
}

const REQUEST_VERB_WORDS: ReadonlySet<string> = new Set([
  "ariyorum",
  "ariyoruz",
  "lazim",
  "istiyorum",
  "istiyoruz",
  "gerekiyor",
  "bakiyorum",
  "almak",
  "bastirmak",
  "yaptirmak",
  "urettirmek",
  "kurdurmak",
  "kiralamak",
]);

const VERB_TAIL_WORDS: ReadonlySet<string> = new Set([
  "ariyorum",
  "arıyorum",
  "ariyoruz",
  "arıyoruz",
  "lazim",
  "lazım",
  "istiyorum",
  "istiyoruz",
  "gerekiyor",
  "gerek",
  "almak",
  "bakıyorum",
  "bakiyorum",
  "olsun",
  "acil",
]);

function identitySuggestsVehicle(identity: IdentityLite): boolean {
  // Heuristic without brand lists: model codes like C180, F30, Golf 7.
  // Bare digits (140, 256) are NOT vehicle signals — screen size / storage.
  const model = identity.model ?? "";
  const compact = model.replace(/\s/g, "");
  if (/^[A-Za-z]\d{2,3}[A-Za-z]?$/i.test(compact)) return true;
  if (/^\d{3}[A-Za-z]$/i.test(compact)) return true;
  if (/^[CESAGL]\d{2,3}/i.test(model)) return true;
  if (/^F\d{2}$/i.test(model)) return true;
  if (/\b\d\b/.test(model) && /^[A-Za-z]/.test(model)) return true;
  return false;
}

/**
 * Map semantic subject → legacy SubjectKind used elsewhere.
 */
export function subjectKindFromSemantic(
  kind: RequestSubjectKind | null,
): import("./types").SubjectKind {
  switch (kind) {
    case "VEHICLE":
      return "VEHICLE";
    case "PART":
    case "ACCESSORY":
      return "PART";
    case "SERVICE":
      return "SERVICE";
    case "REAL_ESTATE":
      return "PROPERTY";
    case "MANUFACTURED_ITEM":
      return "MANUFACTURED_GOOD";
    case "INDUSTRIAL_EQUIPMENT":
      return "MACHINE";
    case "PRODUCT":
    case "SOFTWARE":
    case "MEDICAL_DEVICE":
      return "PRODUCT";
    default:
      return "UNKNOWN";
  }
}

export function relationshipLabel(rel: RequestRelationship | null): string | null {
  switch (rel) {
    case "PART_FOR_PRODUCT":
      return "Yedek parça";
    case "ACCESSORY_FOR_PRODUCT":
      return "Aksesuar";
    case "SERVICE_FOR_OBJECT":
      return "Hizmet";
    case "VEHICLE_REQUEST":
      return "Araç";
    case "PROPERTY_REQUEST":
      return "Emlak";
    case "MANUFACTURE_REQUEST":
      return "Üretim";
    case "PRODUCT_REQUEST":
      return "Ürün";
    default:
      return null;
  }
}

export type { SubjectRelation };
