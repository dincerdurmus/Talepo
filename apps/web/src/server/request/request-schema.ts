import type { PrintJob } from "@/lib/printing/types";
import { incomingPrintJob, omitPrintJob } from "./printing-job";
import { formatBudgetAnswer } from "@/lib/request-composer/v2/answer-apply-plan";
import { syncFromText } from "@/lib/request-composer/sync";
import { isBudgetSatisfiedForPublish, isLocationSatisfiedForPublish } from "@/lib/request-composer/v2/global-core-profile";
import { parseDiscoveryProjection } from "@/lib/discovery";
import {
  isValidRealEstateLocation,
  parseRealEstateCity,
  resolveLocationPair,
  splitDistrictSelection,
} from "@/lib/geo/turkey-districts";
import { keepValidNeighborhoodsValue } from "@/lib/geo/turkey-neighborhoods";
import { getCategoryById, type RequestCategory } from "@/lib/request-category-engine";
import {
  isFieldValueKind,
  type FieldValueKind,
} from "@/lib/request-composer";
import {
  UNRESOLVED_CATEGORY_NAME,
  UNRESOLVED_CATEGORY_SLUG,
  isSystemCategorySlug,
  sanitizeRawInput,
} from "@/lib/request/raw-input";
import { outOfScopeNoticeFor } from "@/lib/request-composer/v2/publish-readiness";
import {
  NO_SUBJECT_EVIDENCE,
  readRequestSubject,
  SUBJECT_MISSING_NOTICE,
} from "@/lib/request-composer/v2/request-subject";
import {
  isCategoryChosenByUser,
  CATEGORY_UNCONFIRMED,
  requestPublishDisposition,
} from "@/lib/request-understanding/publish-disposition";
import {
  describeContactInfo,
  stripContactInfo,
  type ContactInfoKind,
} from "@/lib/membership/contact-filter";
import { parseContactChoice, type ContactChoice } from "@/lib/request/contact-notice";
import { isUnsupportedRequestScope } from "@/lib/request-understanding/types";
import type { JevDecisionBundle } from "@/lib/request-decisions/jev";
import { understandRequest } from "@/lib/request-understanding/understand-request";
import { isLearnablePhrase, normalizeLearnedPhrase } from "@/lib/request-understanding/learned-routes";
import { verifyRouteProduct, verifyRouteVerdict, verifyRouteVerdictHigh } from "@/server/request-understanding/ai-route-core";

export type RequestFieldInput = {
  key: string;
  label: string;
  type: "text" | "number" | "select";
  value: string;
  /**
   * CEVABIN MODU (D3e, 2026-08-27) — ADDITIVE ve OPSİYONEL.
   *
   * `value` tek başına DEĞER TAŞIMAYAN bir cevabı ifade edemez: kullanıcı
   * "Fark etmez" seçtiğinde kanonik durumda `kind:"ANY", value:null` oluşur,
   * ama kanala yalnız yerelleştirilmiş etiket girerdi ve sunucuda bu bir
   * DEĞER gibi görünürdü. `mode` kanonik `FieldValueKind`tir — yeni bir enum
   * değildir.
   *
   * ALAN YOKSA `VALUE` KABUL EDİLİR: eski istemcilerin davranışı birebir
   * korunur ve mevcut payload'ların JSON şekli değişmez.
   */
  mode?: FieldValueKind;
  required?: boolean;
  placeholder?: string;
  unit?: string;
  options?: Array<{ label: string; value: string }>;
};

export type CreateRequestInput = {
  title: string;
  description: string;
  /**
   * User-authored free text.
   * - create: always resolved (explicit or description fallback)
   * - update: undefined means "do not overwrite existing rawInput"
   */
  rawInput?: string;
  professionalDescription?: string;
  category: {
    slug: string;
    name: string;
    description?: string;
  };
  city?: string;
  district?: string;
  quantity?: string;
  delivery?: string;
  budget?: string;
  aiScore?: number;
  aiSummary?: string;
  publishVersion: "manual" | "ai";
  isUrgent?: boolean;
  featureBoost?: "FEATURE_24H" | "FEATURE_3D" | "FEATURE_7D" | null;
  /**
   * When true, attach the client-confirmed cover URL (AI/stock suggestion).
   * When false/omitted, no cover image is stored.
   */
  useCoverImage?: boolean;
  coverImageUrl?: string | null;
  fields: RequestFieldInput[];
  /**
   * Phase 3A — validated discovery projection from Single Brain / hybrid state.
   * Optional; server may rebuild from text when missing.
   * May include Phase 1 `understanding` audit snapshot.
   */
  discoveryProjection?: unknown;
  printingJob?: PrintJob;
  /** Phase 4B — optional client Idempotency-Key (also accepted via header). */
  idempotencyKey?: string | null;
  /**
   * D-0032: sunucunun kendi metinden türettiği "incelemeye al" hükmü.
   *
   * İstemci gönderemez — `parseCreateRequestInput` onu her zaman yeniden
   * hesaplar ve gelen değeri kullanmaz. Doluysa talep kaydedilir ama
   * yayınlanmaz; içindeki kanıt etiketleri admin kuyruğunda "neden kuyrukta"
   * olarak görünür.
   */
  publishHold?: { evidence: string[] } | null;
  /**
   * Onaylanmamış ve emin olunmayan kök, talep yayınlanırken sistem
   * kategorisine indirildiyse istemcinin göndermek istediği kök. Yalnız
   * kayıt ve ölçüm içindir; dağıtım öneriyi talebin metninden kendisi türetir.
   */
  categoryDowngradedFrom?: string | null;
  /**
   * Öğrenme listesine aday (kurucu, 2026-12-03). Yalnız sunucuda, yapay
   * zekânın imzalı okumasından türetilir: kişi yapay zekânın kökünü seçti ya
   * da kural motoru aynı kökü emin olmadan söyledi ve talep o kökte yayına
   * gidiyor. İstemci gönderemez.
   */
  aiLearning?: { phrase: string; categoryId: string; example: string } | null;
  /**
   * D-0031: kullanıcının iletişim bilgisi seçimi. Metin bu seçime göre
   * sunucuda ZATEN uygulanmıştır; alan analitik ve denetim içindir.
   */
  contactChoice?: ContactChoice;
  /** Bulunan iletişim bilgisinin TÜRLERİ — değerin kendisi asla taşınmaz. */
  contactKinds?: readonly ContactInfoKind[];
};

export class RequestValidationError extends Error {
  issues: string[];

  constructor(issues: string[]) {
    super(issues[0] ?? "Talep bilgileri geçersiz.");
    this.name = "RequestValidationError";
    this.issues = issues;
  }
}

function asCleanString(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

/** Parse a POST body without using Request.json() (which yields 500 SyntaxError). */
export function parseJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new RequestValidationError(["Geçerli bir talep verisi gönderilmedi."]);
  }
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new RequestValidationError(["Geçerli bir talep verisi gönderilmedi."]);
    }
    throw error;
  }
}

/**
 * Normalize category slug for persistence.
 * Unknown / empty engine ids become soft `unresolved` — never invent a product category.
 */
export function resolvePersistCategorySlug(input: {
  slug: string;
  name: string;
}, availableCategories?: readonly RequestCategory[]): { slug: string; name: string } {
  const slug = input.slug.trim();
  const name = input.name.trim();
  if (!slug || slug === "unknown") {
    return {
      slug: UNRESOLVED_CATEGORY_SLUG,
      name: UNRESOLVED_CATEGORY_NAME,
    };
  }
  if (slug === UNRESOLVED_CATEGORY_SLUG) {
    return { slug, name: UNRESOLVED_CATEGORY_NAME };
  }
  const known = availableCategories ? availableCategories.find((category) => category.id === slug) : getCategoryById(slug);
  if (!known?.id) {
    return {
      slug: UNRESOLVED_CATEGORY_SLUG,
      name: UNRESOLVED_CATEGORY_NAME,
    };
  }
  return { slug: known.id, name: availableCategories ? known.label : name || known.label };
}

/**
 * İSTEK BAŞINA KARAR DEMETİ (2026-09-21) — opsiyonel ikinci argüman.
 *
 * Kapsam kararı bu kapıda kullanıcının kendi metninden YENİDEN türetilir;
 * karar sağlayıcısı geçişi açıldığında o türetmenin de aynı demeti okuması
 * gerekir, yoksa yayın kapısı ile akışın geri kalanı iki ayrı beyinden karar
 * almış olur. Argüman verilmezse davranış birebir eskisidir.
 */
/**
 * Kullanıcı kategoriyi KENDİ ELİYLE seçti mi (2026-11-27).
 *
 * Yayın yükündeki understanding fotoğrafının `categoryResolution` kaydı tek
 * kaynaktır: `userSelected` elle kilitlenen kategoriyi, `picked_candidate` ve
 * `multi_candidates` karttaki onayı ya da aday seçimini taşır. Fotoğraf yoksa,
 * bozuksa ya da tanınmayan bir değer taşıyorsa cevap HAYIR'dır: eksik
 * metadata hiçbir koşulda "kullanıcı seçti" sayılmaz.
 */
/** İstemcinin gönderdiği yapay zekâ okuması; biçimi bozuksa yok sayılır. İmza ayrıca doğrulanır. */
function readAiRoute(value: unknown): {
  categoryId: string;
  signature: string;
  product: string | null;
  productSignature: string | null;
  highSignature: string | null;
} | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const categoryId = typeof record.categoryId === "string" ? record.categoryId.trim().slice(0, 80) : "";
  const signature = typeof record.signature === "string" ? record.signature.slice(0, 64) : "";
  if (!categoryId || !signature) return null;
  return {
    categoryId,
    signature,
    product: typeof record.product === "string" ? record.product.slice(0, 120) : null,
    productSignature: typeof record.productSignature === "string" ? record.productSignature.slice(0, 64) : null,
    highSignature: typeof record.highSignature === "string" ? record.highSignature.slice(0, 64) : null,
  };
}

export function readCategoryChosenByUser(rawProjection: unknown): boolean {
  if (!rawProjection || typeof rawProjection !== "object") return false;
  const understanding = (rawProjection as Record<string, unknown>).understanding;
  if (!understanding || typeof understanding !== "object") return false;
  const resolution = (understanding as Record<string, unknown>).categoryResolution;
  if (!resolution || typeof resolution !== "object") return false;
  return isCategoryChosenByUser(resolution as Record<string, unknown>);
}

export function parseCreateRequestInput(
  value: unknown,
  options?: { decisionBundle?: JevDecisionBundle | null; availableCategories?: readonly RequestCategory[] },
): CreateRequestInput {
  if (!value || typeof value !== "object") {
    throw new RequestValidationError(["Geçerli bir talep verisi gönderilmedi."]);
  }

  const raw = value as Record<string, unknown>;
  const rawCategory =
    raw.category && typeof raw.category === "object"
      ? (raw.category as Record<string, unknown>)
      : {};

  const title = asCleanString(raw.title, 160);
  const description = asCleanString(raw.description, 10_000);
  const professionalDescription = asCleanString(
    raw.professionalDescription,
    10_000,
  );
  // Explicit non-empty rawInput only. Omitted/empty on update must NOT fall
  // back to description (which may be AI professional text) and wipe originals.
  const rawInputExplicit =
    typeof raw.rawInput === "string" && sanitizeRawInput(raw.rawInput).length > 0
      ? sanitizeRawInput(raw.rawInput)
      : undefined;

  let categorySlug = asCleanString(rawCategory.slug, 80)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  let categoryName = asCleanString(rawCategory.name, 120);
  const publishVersion = raw.publishVersion === "manual" ? "manual" : "ai";

  const persisted = resolvePersistCategorySlug({
    slug: categorySlug,
    name: categoryName,
  }, options?.availableCategories);
  categorySlug = persisted.slug;
  categoryName = persisted.name;

  const issues: string[] = [];
  if (title.length < 3) issues.push("Talep başlığı en az 3 karakter olmalı.");
  // Allow rawInput to satisfy the body length gate for soft-category publishes.
  const bodyForGate =
    description.length >= 10
      ? description
      : rawInputExplicit ?? sanitizeRawInput(description);
  if (bodyForGate.length < 10) {
    issues.push("Talep açıklaması en az 10 karakter olmalı.");
  }
  if (!categorySlug) issues.push("Kategori bilgisi eksik.");
  if (!categoryName) issues.push("Kategori adı eksik.");

  /**
   * KAPSAM KAPISI — TEK YETKİLİ SUNUCU KARARI (kurucu kararı, 2026-08-25).
   *
   * Talepo arz ilanı kabul etmez. Karar istemciden GELEN snapshot'a
   * güvenilerek verilmez; kullanıcının kendi metninden burada YENİDEN
   * türetilir. Bu kapı `createRequest`ten ÖNCEDİR: hiçbir Request satırı
   * oluşmaz, dolayısıyla eşleştirme, fanout ve bildirim yollarına
   * ULAŞILAMAZ — engelleme yapısaldır, bir bayrak kontrolü değildir.
   *
   * KAPI BÜTÜN YAZMA YOLLARINI KAPSAR. `rawInput` göndermemek bir kaçış
   * yolu OLAMAZ: eski istemciler ve doğrudan API çağrıları talebin metnini
   * yalnız `description` alanında taşıyabiliyor. Bu yüzden kapsam metni
   * `rawInput ?? description` olarak okunur — kullanıcının kendi cümlesi
   * varsa o tercih edilir, yoksa gövde metni okunur. Aynı fonksiyon PATCH
   * yolunda da çalıştığı için güncelleme ile arz ilanı yayınlanamaz.
   */
  /**
   * İLETİŞİM BİLGİSİ SUNUCUDA GİZLENİR (kurucu, 2026-12-02; D-0031'in yerine).
   *
   * İstemci metni temizlemeyi unutsa da, eski bir istemci "KEPT" gönderse de
   * yayınlanan başlık, açıklama ve saklanan cümle iletişim bilgisi taşımaz
   * (`parseContactChoice` her değeri "kaldır" okur).
   */
  const contactChoice = parseContactChoice(raw.contactChoice);
  /*
   * Panel ve tedarikçi sayfaları açıklamayı `professionalDescription ||
   * description` sırasıyla okur; yani tedarikçinin gördüğü metin çoğu zaman
   * düzenlenmiş açıklamadır. O da aynı temizlikten geçer (2026-12-05: yalnız
   * `description` temizleniyordu).
   */
  const contactKinds = describeContactInfo(
    `${title} ${description} ${professionalDescription} ${rawInputExplicit ?? ""}`,
  );
  const stripContacts = contactKinds.length > 0 && contactChoice === "REMOVED";
  const publishTitle = stripContacts ? stripContactInfo(title) : title;
  const publishDescription = stripContacts ? stripContactInfo(description) : description;
  const publishProfessionalDescription =
    stripContacts && professionalDescription ? stripContactInfo(professionalDescription) : professionalDescription;
  const publishRawInput =
    stripContacts && rawInputExplicit ? stripContactInfo(rawInputExplicit) : rawInputExplicit;

  let publishHold: { evidence: string[] } | null = null;
  let categoryDowngradedFrom: string | null = null;
  let aiLearning: { phrase: string; categoryId: string; example: string } | null = null;
  /*
    YAPAY ZEKÂNIN İMZALI OKUMASI (kurucu, 2026-12-03). İstemci "yapay zekâ
    böyle dedi" diyebilir ama söz geçmez: okuma, kişinin gönderdiği metne ve
    köke bağlı imzasıyla doğrulanır. İmza tutmazsa okuma hiç yokmuş sayılır.
  */
  const aiRoute = readAiRoute(raw.aiRoute);
  const aiRouteText = rawInputExplicit ?? "";
  const aiCategoryVerified =
    aiRoute !== null && aiRouteText.length > 0 && verifyRouteVerdict(aiRouteText, aiRoute.categoryId, aiRoute.signature);
  /* Yapay zekâ bu kökten ÇOK EMİN: "yüksek" imzası ayrıca doğrulanır (kurucu, 2026-12-06). */
  const aiCategoryHighVerified =
    aiCategoryVerified &&
    aiRoute !== null &&
    verifyRouteVerdictHigh(aiRouteText, aiRoute.categoryId, aiRoute.highSignature);
  // Kapsam kararı da TEMİZLENMİŞ metin üstünde verilir: yayınlanacak metin
  // hangisiyse kapının okuduğu da o olmalıdır, yoksa iki farklı cümle üstünde
  // iki farklı karar verilir.
  const scopeText = publishRawInput ?? publishDescription;
  if (scopeText.length >= 3) {
    const understood = understandRequest({
      rawInput: scopeText,
      decisionBundle: options?.decisionBundle ?? null,
    });
    const scope = understood.requestScope;
    /**
     * KAPSAM DEĞERLERİ BURADA ELLE SAYILMAZ (2026-09-21).
     *
     * Önceki hâli üç ayrı `scope.value === "..."` dalıydı ve listede olmayan
     * her yeni kapsam değeri bu kapıdan SESSİZCE GEÇİYORDU. Ölçüldü:
     * `UNSUPPORTED_PHARMACY` eklendiğinde "Ağrı kesici arıyorum" sunucu
     * kapısında hiçbir `issue` üretmiyordu — yani ilaç talebi Request satırı
     * oluşturabiliyor, oradan eşleştirme/fanout/bildirim yollarına
     * ulaşabiliyordu. Güvenlik sınırı olarak ele alınan bir kararın en
     * yetkili kapısında açık kalması, kapının hiç olmamasıyla aynı şeydir.
     *
     * Artık tek yardımcı (`isUnsupportedRequestScope`) sorar, metni de tek
     * kanonik eşleme (`outOfScopeNoticeFor`) verir: kullanıcıya gösterilen
     * cümle composer ile sunucuda AYNIDIR ve `RequestScope`'a eklenen yeni
     * bir değer bu kapıyı kendiliğinden kapatır.
     */
    /**
     * ÜÇ SONUÇ, TEK OTORİTE (D-0032, 2026-09-23).
     *
     * Kapı artık "kapsam dışı mı" değil "bu talep yayınlanmalı mı" sorusunu
     * sorar ve cevabı `requestPublishDisposition` verir. BLOCK bugünkü
     * davranıştır. REVIEW reddetmez — kayıt oluşur ama YAYINLANMAZ; kararın
     * kanıtı `publishHold` ile `createRequest`e taşınır ve oradan admin
     * kuyruğuna yazılır.
     *
     * KANIT İSTEMCİDEN GELMEZ. Hem kapsam hem hüküm burada, kullanıcının
     * kendi metninden yeniden türetilir; istemcinin gönderdiği hiçbir alan
     * bir talebi kuyruktan kaçıramaz ya da kuyruğa sokamaz.
     */
    /**
     * AYRIŞMA KANITI DA BURADAN OKUNUR (2026-09-25). Kategori kararının kanıtı
     * istemciden GELMEZ: kullanıcının kendi metninden yeniden türetilir, tıpkı
     * kapsam gibi. Bugün bu alan yalnız Jev sağlayıcısı devredeyse dolabilir ve
     * o bayrak kapalıdır.
     */
    const dispositionInput = {
      requestScope: scope.value,
      scopeConfidence: scope.confidence,
      scopeEvidence: scope.evidence,
      categoryEvidence: understood.category.evidence,
      /**
       * ONAYSIZ + EMİN OLUNMAYAN KÖK ANINDA YAYINLANMAZ (2026-11-27).
       *
       * Motorun kararı burada da kullanıcının kendi metninden yeniden
       * türetilir; istemcinin "motor emindi" demesi hiçbir şey ifade etmez.
       * İstemciden okunan TEK şey kullanıcının kategoriyi kendi eliyle
       * seçip seçmediğidir. Bu, "kanıt istemciden gelmez" ilkesini delmez:
       * kategori zaten kullanıcının beyanıdır (elle seçebilir) ve bu işaret
       * yalnız kategori bekletmesini kapatır; kapsam ve şüphe hükümleri
       * yukarıda, ondan bağımsız verilir ve hiçbir istemci alanıyla
       * atlanamaz.
       */
      categoryDecision: understood.category,
      publishedCategoryId: isSystemCategorySlug(categorySlug) ? null : categorySlug,
      categoryChosenByUser: readCategoryChosenByUser(raw.discoveryProjection),
      /*
        Kural motoru ile yapay zekâ aynı kökü söyledi (kurucu, 2026-12-03):
        motorun kararı burada da metinden yeniden türetilir, yapay zekânın kökü
        imzasıyla doğrulanır; ikisi ve yayınlanan kök aynıysa kök dayanaklıdır.
      */
      categoryAgreedByAi:
        aiCategoryVerified &&
        aiRoute !== null &&
        aiRoute.categoryId === understood.category.value &&
        aiRoute.categoryId === categorySlug,
      /*
        Kural motoru emin değilken yapay zekâ bu kökten çok emin (kurucu,
        2026-12-06: "yapay zekâ karar versin"). Motorun kararı yine metinden
        yeniden türetilir: motor EMİNSE yapay zekâ onu ezemez; yayınlanan kök
        yapay zekânın kökü olmalı ve "yüksek" imzası doğrulanmalıdır.
      */
      categoryDecidedByAi:
        aiCategoryHighVerified &&
        aiRoute !== null &&
        understood.category.status !== "CONFIDENT" &&
        aiRoute.categoryId === categorySlug,
      /**
       * KONU DA KULLANICININ KENDİ METNİNDEN OKUNUR (2026-12-01). Ekrandaki
       * kapıyla aynı kural, aynı metin: sayfayı atlayan bir istemci "emlak"
       * yazıp talep oluşturamaz. İstemciden hiçbir şey okunmaz. İki koşulu
       * yalnız ekrandaki kapı tutar, çünkü sunucu onları metinden göremez:
       * kişinin durduğu kutucuk ve emlakta işlemin (satılık / kiralık)
       * seçilmiş olması. Burada "konut" işlem biliniyormuş gibi okunur ki
       * ekranın geçirdiği bir talep sunucuda reddedilmesin (KB-27).
       */
      subjectNamed: readRequestSubject({ text: scopeText, listingTypeKnown: true }).named,
      /**
       * Satıcı gibi görünen cümlede kişinin "arıyorum" cevabı (kurucu,
       * 2026-12-02). Kapsam yukarıda cevap OKUNMADAN metinden verilir; cevap
       * yalnız engeli incelemeye çevirir, talebi yayınlatamaz.
       */
      supplyRole: raw.supplyRole === "BUYER" ? ("BUYER" as const) : null,
    };
    const disposition = requestPublishDisposition(dispositionInput);
    if (disposition.decision === "BLOCK") {
      issues.push(
        disposition.evidence.includes(NO_SUBJECT_EVIDENCE)
          ? SUBJECT_MISSING_NOTICE
          : outOfScopeNoticeFor(scope.value),
      );
    } else if (
      disposition.decision === "REVIEW" &&
      disposition.evidence.includes(CATEGORY_UNCONFIRMED)
    ) {
      /**
       * EMİN OLUNMAYAN KÖK BEKLETİLMEZ, İDDİA DA EDİLMEZ (2026-11-28).
       *
       * 2026-11-27 kuralı bu talebi inceleme kuyruğuna alıyordu. Ölçüm
       * (popülasyon simülasyonu): taleplerin yüzde 11'i bir yöneticinin tek
       * tek onayını bekledi ve bekleyen kök taleplerin hepsinde öneri zaten
       * doğruydu. Kurucu kararı aynı: emin değilse emin gibi davranmasın.
       * Artık talep KATEGORİSİZ yayınlanır; öneri yalnız "olası" etiketiyle
       * dağıtımda kullanılır (tentative-routing.ts).
       *
       * Kategori dışındaki hükümler kategorisiz hâl üstünde yeniden sorulur:
       * başka bir sebeple inceleme gerekiyorsa talep yine bekler ve o
       * durumda da onaylanmamış kökle değil kategorisiz bekler.
       */
      categoryDowngradedFrom = categorySlug;
      categorySlug = UNRESOLVED_CATEGORY_SLUG;
      categoryName = UNRESOLVED_CATEGORY_NAME;
      const rest = requestPublishDisposition({
        ...dispositionInput,
        publishedCategoryId: null,
        tentativeCategoryId: categoryDowngradedFrom,
      });
      if (rest.decision === "BLOCK") {
        issues.push(outOfScopeNoticeFor(scope.value));
      } else if (rest.decision === "REVIEW") {
        publishHold = { evidence: rest.evidence };
      }
    } else if (disposition.decision === "REVIEW") {
      publishHold = { evidence: disposition.evidence };
    }

    /*
      ÖĞRENME ADAYI (kurucu, 2026-12-03). Talep yapay zekânın kökünde yayına
      gidiyorsa ve kural motoru o kökte emin değildiyse, modelin bu cümle için
      söylediği ürün adı (imzalı) öğrenme listesine aday olur. Admin onaylamadan
      hiçbir şeyi değiştirmez. Engellenen talepten aday çıkmaz.
    */
    const productVerified =
      aiCategoryVerified &&
      aiRoute !== null &&
      typeof aiRoute.product === "string" &&
      verifyRouteProduct(aiRouteText, aiRoute.categoryId, aiRoute.product, aiRoute.productSignature);
    if (
      productVerified &&
      aiRoute?.product &&
      disposition.decision !== "BLOCK" &&
      categorySlug === aiRoute.categoryId &&
      !(understood.category.status === "CONFIDENT" && understood.category.value === aiRoute.categoryId) &&
      isLearnablePhrase(aiRoute.product)
    ) {
      aiLearning = {
        phrase: normalizeLearnedPhrase(aiRoute.product),
        categoryId: aiRoute.categoryId,
        example: stripContactInfo(scopeText).slice(0, 160),
      };
    }
  }

  const fields: RequestFieldInput[] = Array.isArray(raw.fields)
    ? raw.fields
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
        .map((item) => ({
          key: asCleanString(item.key, 80),
          label: asCleanString(item.label, 120),
          type: (
            item.type === "number" || item.type === "select"
              ? item.type
              : "text"
          ) as RequestFieldInput["type"],
          value: asCleanString(item.value, 4_000),
          /* Tanınmayan mod SESSİZCE DÜŞÜRÜLÜR (alan `undefined` kalır) ve
           * aşağıda `VALUE` gibi davranır; istek bu yüzden reddedilmez. */
          mode: isFieldValueKind(item.mode) ? item.mode : undefined,
          required: item.required === true,
          placeholder: asCleanString(item.placeholder, 240) || undefined,
          unit: asCleanString(item.unit, 40) || undefined,
          options: Array.isArray(item.options)
            ? item.options
                .filter((option): option is Record<string, unknown> => Boolean(option) && typeof option === "object")
                .map((option) => ({
                  label: asCleanString(option.label, 120),
                  value: asCleanString(option.value, 120),
                }))
                .filter((option) => option.label && option.value)
            : undefined,
        }))
        .filter((field) => field.key && field.label)
    : [];

  const suppliedCity = asCleanString(raw.city, 120);
  const suppliedDistrict = asCleanString(raw.district, 120);
  const completedLocation = resolveLocationPair(suppliedCity, suppliedDistrict);
  /* Birden çok ilçe tek biçimde saklanır ("Kadıköy, Üsküdar"); ilçe süzgeci bu
     biçime güvenir (`districtFilterWhere`). */
  const district = splitDistrictSelection(suppliedDistrict || completedLocation?.ilce || "").join(", ");
  const city = completedLocation?.ilce
    ? categorySlug === "real-estate" || suppliedCity.includes("/") ? `${completedLocation.il} / ${completedLocation.ilce}` : completedLocation.il
    : suppliedCity;
  if (!isBudgetSatisfiedForPublish(asCleanString(raw.budget, 120))) issues.push("Bütçe belirtin veya teklifleri görmek istediğinizi seçin.");
  if (categorySlug !== "real-estate" && !isLocationSatisfiedForPublish({ cityValue: city, districtValue: district, categoryId: categorySlug })) issues.push("İlçe, il veya teslimat kapsamını belirtin.");
  /* Kurucu, 2026-12-02: yayını yalnız ne arandığı, bütçe ve yer tutar. Miktar
     burada artık reddetmez; ekrandaki kapıyla aynı karar. */

  let quantity = asCleanString(raw.quantity, 120);
  let delivery = asCleanString(raw.delivery, 120);
  const printingJob = incomingPrintJob(raw.printingJob, categorySlug, city, issues);
  if (printingJob) {
    const { quantity: amount, unit, days } = printingJob;
    const amounts = [String(amount), amount.toLocaleString("tr-TR")];
    const matches = (val: string) => amounts.some(n => val === n + " " + unit);
    if (quantity && !matches(quantity)) issues.push("Üretim miktarı talepteki miktarla eşleşmiyor.");
    if (delivery && delivery !== days + " gün") issues.push("Üretim süresi teslim tarihiyle eşleşmiyor.");
    quantity = amount.toLocaleString("tr-TR") + " " + unit;
    delivery = days + " gün";
    for (const key of ["city", "quantity", "delivery", "unit", "quantityUnit"]) {
      const rows = fields.filter(row => row.key === key);
      const row = rows[0];
      if (!row) continue;
      if (rows.length > 1 || (row.mode && row.mode !== "VALUE") ||
          ((key === "unit" || key === "quantityUnit") && row.value !== unit)) {
        issues.push("Matbaa siparişinde çelişen alanları düzeltin.");
      }
      if (key === "quantity" && matches(row.value)) row.value = quantity;
    }
  }

  // Store the same application answer in the editable form and dedicated payload.
  // Otherwise direct API callers could validate one value and persist another.
  for (const [key, label, value] of [
    ["quantity", "Satın alma miktarı ve birimi", quantity],
    ["delivery", "Teslim süresi", delivery],
    ["budget", "Bütçe", asCleanString(raw.budget, 120)],
    ["city", "Konum", city],
  ]) {
    if (!value) continue;
    const field = fields.find((f) => f.key === key);
    if (field) {
      // A known district completes the location even if the province control
      // was left blank. Do this before required-field validation.
      if (key === "city" && completedLocation?.ilce && !field.value.trim()) {
        field.value = value;
        field.mode = "VALUE";
      }
      const fieldLocation = key === "city" ? resolveLocationPair(field.value, suppliedDistrict) : null;
      const sameValue = key === "budget" ? formatBudgetAnswer(field.value) === formatBudgetAnswer(value) :
        key === "city" && fieldLocation && completedLocation ? fieldLocation.il === completedLocation.il && fieldLocation.ilce === completedLocation.ilce : field.value === value;
      if (!sameValue && (field.mode === undefined || field.mode === "VALUE")) {
        issues.push(`${label} bilgisi formdaki cevapla eşleşmiyor.`);
      }
      if (field.mode && field.mode !== "VALUE" &&
          ((key === "budget" && value !== "open_to_offers" && value !== "Teklifleri görmek istiyorum") ||
           (key === "city" && field.mode === "UNKNOWN"))) {
        issues.push(`${label} için gerçek cevap veya uygun kapsam seçin.`);
      }
      // Numeric storage would discard the unit and approximation/range.
      field.type = "text";
      if (key === "city" && sameValue) field.value = value;
    } else {
      fields.push({ key, label, type: "text", value, mode: "VALUE" });
    }
  }

  for (const field of fields) {
    if (field.required && !field.value) issues.push(`${field.label} alanı zorunludur.`);
  }

  if (categorySlug === "real-estate") {
    const parsed = parseRealEstateCity(city);
    const il = parsed?.il ?? "";
    const ilce = district || parsed?.ilce || "";
    if (!isValidRealEstateLocation(il, ilce)) {
      issues.push("Geçerli bir ilçe belirtin; aynı isimli ilçelerde ili de netleştirin.");
    } else {
      const neighborhoodsField = fields.find(
        (field) => field.key === "neighborhoods",
      );
      /*
        İLÇEYE AİT OLMAYAN MAHALLE TALEBİ DURDURMAZ (2026-12-04). Mahalle
        isteğe bağlı bir tercihtir; ilçeyle uyuşmayan bir ad eskiden bütün
        talebi reddettiriyordu ("Seçilen mahalleler ilçe ile uyumlu değil").
        Alıcı engellenemez: uyuşmayan adlar düşer, uyuşanlar kalır, talep
        yayınlanır (`keepValidNeighborhoodsValue`).
      */
      if (neighborhoodsField?.value) {
        neighborhoodsField.value = keepValidNeighborhoodsValue(il, ilce, neighborhoodsField.value);
      }
    }
  }

  if (issues.length) {
    throw new RequestValidationError(issues);
  }

  const aiScoreNumber = Number(raw.aiScore);
  const useCoverImage = raw.useCoverImage === true;
  const rawCoverUrl = asCleanString(raw.coverImageUrl, 2_048);
  const coverImageUrl =
    useCoverImage && rawCoverUrl.startsWith("https://") ? rawCoverUrl : null;

  return {
    title: publishTitle,
    description: publishDescription || publishRawInput || "",
    rawInput: publishRawInput,
    professionalDescription: publishProfessionalDescription || undefined,
    category: {
      slug: categorySlug,
      name: categoryName,
      description: asCleanString(rawCategory.description, 1_000) || undefined,
    },
    city: city || undefined,
    district: district || undefined,
    quantity: quantity || undefined,
    delivery: delivery || undefined,
    ...(printingJob && { printingJob }),
    budget: asCleanString(raw.budget, 120) || undefined,
    aiScore: Number.isFinite(aiScoreNumber)
      ? Math.max(0, Math.min(100, Math.round(aiScoreNumber)))
      : undefined,
    aiSummary: asCleanString(raw.aiSummary, 4_000) || undefined,
    publishVersion,
    isUrgent: raw.isUrgent === true,
    featureBoost:
      raw.featureBoost === "FEATURE_24H" ||
      raw.featureBoost === "FEATURE_3D" ||
      raw.featureBoost === "FEATURE_7D"
        ? raw.featureBoost
        : null,
    useCoverImage,
    coverImageUrl,
    fields,
    discoveryProjection: omitPrintJob(parseDiscoveryProjection(raw.discoveryProjection)),
    idempotencyKey:
      typeof raw.idempotencyKey === "string" ? raw.idempotencyKey : null,
    publishHold,
    categoryDowngradedFrom,
    aiLearning,
    contactChoice,
    contactKinds,
  };
}
