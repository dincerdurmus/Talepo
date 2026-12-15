import { resolveFieldOptionLabel } from "@/lib/field-display";
import type { DynamicField } from "@/lib/request-category-engine";
import { normalizeCasualTurkish } from "@/lib/ai/parser/normalize-casual-tr";
import { isVehicleMake } from "@/lib/ai/parser/brand-catalog";
import { withoutRejectedRequestClauses } from "@/lib/ai/parser/negation";
import { findPlaceEvidenceInText } from "@/lib/geo/turkey-districts";
import { composeRequestCardTitle } from "@/lib/request-composer/v2/request-card-model";
import { applyFounderTitleRules, withoutBudgetPhrase } from "@/lib/ai/request-title-rules";
import { foldLabel } from "@/lib/knowledge/slug";
import { resolveTaxonomyAlias } from "@/lib/taxonomy/registry";
import { withinOneEdit } from "@/lib/text/within-one-edit";

type CommonDraft = {
  title?: string;
  quantity?: string;
  city?: string;
  delivery?: string;
  budget?: string;
};

type CommonField = {
  key: string;
  label: string;
};

export type ComposeRequestTextInput = {
  categoryId: string;
  rawText: string;
  attributes?: Record<string, string | number | boolean>;
  city?: string;
  budget?: number;
  deliveryDays?: number;
  quantity?: number;
  unit?: string;
  fields?: DynamicField[];
  fieldValues?: Record<string, string>;
  commonDraft?: CommonDraft;
  commonFields?: CommonField[];
  /**
   * Kişinin ürün sorularına verdiği cevaplar (kurucu, 2026-12-03). Hacim,
   * malzeme gibi ürünün kendi soruları kategori formunda alan değildir; ölçüldü,
   * cevap kartta görünüyor ama tedarikçinin gördüğü açıklamaya hiç girmiyordu.
   */
  answerLines?: Array<{ label: string; value: string }>;
};

// Keep a concrete deliverable count out of the title and in the service brief.
// Only split a complete affirmative sentence; qualifiers and negations stay intact.
const DESIGN_SCOPE = /(?:^|[.!?]\s+)(\d{1,3}\s+(?:taslak|revizyon)(?:\s*(?:,|ve)\s*\d{1,3}\s+(?:taslak|revizyon))*)(?:\s+(?:olsun|istiyorum))?\s*(?=[.!?]|$)/iu;

const OFFER_INSTRUCTIONS: Record<string, string> = {
  services:
    "Teklifte işin kapsamını, toplam ücreti ve teslim süresini belirtin.",
  "real-estate":
    "Tekliflerde kira/satış bedeli, depozito, aidat ve taşınmazın genel durumu ayrı ayrı belirtilmelidir.",
  technology:
    "Teklifte toplam fiyat, proje süresi, kapsam detayı ve destek koşulları ayrı ayrı belirtilmelidir.",
  furniture:
    "Teklifte birim fiyat, toplam tutar, teslim süresi, montaj ve garanti koşulları ayrı ayrı belirtilmelidir.",
  appliances:
    "Teklifte birim fiyat, toplam tutar, enerji sınıfı, kurulum/montaj ve garanti koşulları ayrı ayrı belirtilmelidir.",
  health:
    "Teklifte birim fiyat, belgelendirme (CE/ISO), teslim süresi ve garanti/servis koşulları ayrı ayrı belirtilmelidir.",
  baby:
    "Teklifte birim fiyat, yaş uygunluğu, güvenlik standartları, teslim süresi ve garanti koşulları ayrı ayrı belirtilmelidir.",
  "home-kitchen":
    "Teklifte birim fiyat, parça/kişilik bilgisi, malzeme, teslim süresi ve varsa ambalaj koşulları ayrı ayrı belirtilmelidir.",
  default:
    "Teklifte toplam fiyat, teslim süresi, ödeme koşulları ve varsa garanti bilgisi ayrı ayrı belirtilmesi teklifinizi öne çıkaracaktır.",
};

const KNOWN_CITIES = [
  "İstanbul",
  "Ankara",
  "İzmir",
  "Bursa",
  "Antalya",
  "Adana",
  "Konya",
  "Gaziantep",
  "Kocaeli",
  "Mersin",
];

export function composeRequestTitle(input: ComposeRequestTextInput): string {
  const values = mergeFieldValues(input);
  const cleanRaw = normalizeCasualTurkish(input.rawText);

  if (input.categoryId === "real-estate") {
    return composeRealEstateShortTitle(cleanRaw, values, input.city);
  }

  if (input.categoryId === "automotive") {
    const needType = values.needType || "vehicle";
    if (needType === "part" || needType === "tire") {
      const subject = [values.modelYear, values.brand, values.model]
        .filter(Boolean)
        .join(" ");
      const part = values.part?.trim();
      /* Araç markası olmayan marka parçanın markasıdır: "Bosch akü", "Bosch için akü" değil. */
      const partBrandOnly = Boolean(values.brand) && !values.model && !values.modelYear && !isVehicleMake(values.brand);
      if (subject && part && partBrandOnly) {
        return `${values.brand} ${part}`.replace(/\s+/g, " ").trim();
      }
      if (subject && part) {
        return `${subject} için ${part}`.replace(/\s+/g, " ").trim();
      }
      if (subject) return subject;
      if (part) return capitalizeTurkish(part);
    } else if (needType === "service") {
      const parts = [
        values.brand,
        values.model,
        values.serviceType || "servis",
      ].filter(Boolean);
      if (parts.length >= 2) {
        return parts.join(" ").replace(/\s+/g, " ").trim();
      }
    } else {
      const parts = [values.modelYear, values.brand, values.model].filter(
        Boolean,
      );
      if (parts.length >= 2) {
        return parts.join(" ").replace(/\s+/g, " ").trim();
      }
      if (parts.length === 1) {
        return String(parts[0]);
      }
    }
  }

  if (input.categoryId === "furniture") {
    const qty = resolveTitleQuantity(input, values);
    const type =
      values.furnitureType?.trim() || inferFurnitureTypeLabel(cleanRaw);
    if (type) {
      return [qty, type].filter(Boolean).join(" ");
    }
  }

  if (input.categoryId === "technology") {
    const subject =
      values.solutionType?.trim() ||
      values.brand?.trim() ||
      (values.needType === "hardware"
        ? "Donanım"
        : values.needType === "service"
          ? "IT destek"
          : "Yazılım");
    // Never fall back to slang raw text when we already have a structured product.
    return subject;
  }

  if (input.categoryId === "machinery") {
    const subject =
      values.machineType?.trim() ||
      values.part?.trim() ||
      (values.needType === "service" ? "Makine servisi" : "Makine");
    return capitalizeTurkish(subject);
  }

  if (input.categoryId === "services") {
    const rawSubject = withoutBudgetPhrase(cleanRaw).replace(DESIGN_SCOPE, " ")
      .replace(
        /\b(?:arıyorum|ariyorum|istiyorum|yaptıracağım|yaptiracagim|yaptırmak|yaptirmak|yaptırıyorum|yaptiriyorum)\b/giu,
        " ",
      )
      .replace(/[.!?]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const serviceType = values.serviceType?.trim();
    const target = values.serviceLocation?.trim();
    const subject = rawSubject || [target, serviceType].filter(Boolean).join(" ");
    if (subject) {
      /**
       * "HİZMET" EKİYLE YAZILDIYSA İKİNCİ KEZ EKLENMEZ (2026-09-26).
       *
       * Ölçüldü: "Ofis boyama hizmeti arıyorum, Şişli" → "Ofis boyama
       * hizmeti … hizmeti arıyorum". Sözcük sınırı `hizmet`i yakalıyor ama
       * `hizmeti`yi yakalamıyordu; başlık kendini tekrar ediyordu.
       */
      const alreadyService = /(?:hizmet|servis|bakım|bakim)(?:[iı]|ler[iı]?)?\b/iu.test(
        subject,
      );
      return `${capitalizeTurkish(subject)}${alreadyService ? "" : " hizmeti"} arıyorum`;
    }
  }

  if (input.categoryId === "printing") {
    const product =
      inferPrintingProductLabel(cleanRaw) ||
      values.printType?.trim() ||
      "Matbaa / baskı";
    const subject = [product, values.material?.trim()]
      .filter(Boolean)
      .join(" — ");
    const qty = resolveTitleQuantity(input, values);
    return [qty, subject].filter(Boolean).join(" ");
  }

  if (
    input.categoryId === "appliances" ||
    input.categoryId === "baby" ||
    input.categoryId === "home-kitchen" ||
    input.categoryId === "health"
  ) {
    const qty = resolveTitleQuantity(input, values);
    const type =
      values.applianceType?.trim() ||
      values.babyProductType?.trim() ||
      values.kitchenProductType?.trim() ||
      values.productName?.trim() ||
      values.healthProductType?.trim();
    const brand =
      values.brand?.trim() ||
      values.brandPreference?.trim();
    if (type || brand) {
      return [qty, brand, type].filter(Boolean).join(" ");
    }
  }

  const firstDetail = input.fields
    ?.map((field) => {
      if (field.key === "needType") return "";
      return values[field.key]?.trim();
    })
    .find(Boolean);

  if (firstDetail && input.categoryId !== "real-estate") {
    return capitalizeTurkish(firstDetail);
  }

  /**
   * KART BAŞLIĞI İLE YAYIN BAŞLIĞI TEK KAYNAKTAN GELİR (2026-09-25).
   *
   * ÖLÇÜLEN KUSUR. Kart "Arçelik buzdolabı" gösterirken tedarikçinin gördüğü
   * yayın başlığı "Arçelik buzdolabı Kadıköy" oluyordu: ham metinden türetilen
   * kısa başlık cümlenin ilk altı sözcüğünü alıyor ve KONUM da o altıya
   * giriyordu. İki yüzeyin farklı başlık göstermesi, kullanıcının onayladığı
   * şeyin yayınlanandan farklı olması demektir.
   *
   * Marka + ürün türü biliniyorsa kısa ad deponun TEK yetkili kısa başlık
   * fonksiyonundan (`composeRequestCardTitle`) okunur — ikinci bir birleştirme
   * kuralı yazılmadı; kart o fonksiyonu zaten kullanıyor. Bilinmiyorsa ham
   * metin yedeği devreye girer ve o yedek artık konumu ve reddedilmiş
   * cümleleri dışarıda bırakır.
   */
  const shortBrand = values.brand?.trim() || values.brandPreference?.trim() || "";
  const shortProduct =
    values.productType?.trim() ||
    values.applianceType?.trim() ||
    values.babyProductType?.trim() ||
    values.kitchenProductType?.trim() ||
    values.healthProductType?.trim() ||
    values.productName?.trim() ||
    "";
  const fromRaw = deriveShortTitleFromRawText(input.rawText);
  if (shortProduct) {
    return composeRequestCardTitle({
      brand: shortBrand || null,
      productType: shortProduct,
      fallbackTitle: fromRaw ?? "Yeni talep",
    });
  }
  if (fromRaw) return fromRaw;

  return "Yeni talep";
}

/* ------------------------------------------------------------------ */
/* KULLANICIYA VE TEDARİKÇİYE GÖSTERİLEN BAŞLIK — TEK YER              */
/* ------------------------------------------------------------------ */

/**
 * ÖLÇÜLEN KUSUR (2026-09-26). `/talep` sayfası kendi `aiSuggestedTitle`
 * sarmalayıcısında üç şeyi ayrıca yapıyordu: (1) üretilmiş doğal cümleyi
 * başlık olarak seçiyor, (2) "sıfır / ikinci el" gibi durum sözcüklerini
 * atıyor, (3) SONUNA konumu ekliyordu ("kiralık 3+1 konut arıyorum -
 * Kadıköy, İstanbul"). Üçüncüsü kural 1e'yi (`4d6d587`) doğrudan çiğniyordu:
 * konum kartta kendi satırında duruyor, başlığa girmez. İkisinin de kararı
 * artık burada, deponun başlık yetkisinin yanında yaşıyor; sayfa ikinci bir
 * kural tutmuyor.
 *
 * YENİ ÇIKARIM YOKTUR. Girdiler zaten anlaşılmış alanlardan gelir: üretilmiş
 * doğal cümle, kategori başlığı (`composeRequestTitle`) ve anlaşılmış model
 * yılı. Burada hiçbir alan tahmin edilmez.
 */
export type SuggestedRequestTitleInput = {
  categoryId: string;
  rawText: string;
  /** Anlama sonucundan üretilmiş doğal cümle (varsa). */
  composedText?: string;
  /** `composeRequestTitle` çıktısı — kategori şemasından gelen başlık. */
  autoTitle: string;
  /** Zaten anlaşılmış yıl alanları: yearMin / yearMax / modelYear. */
  yearValues?: Record<string, string | undefined>;
  /**
   * Zaten anlaşılmış konum alanı ("İstanbul / Şişli" gibi). Yeni çıkarım
   * değildir: kullanıcının kartta gördüğü değerdir ve başlıkta durmaz.
   */
  resolvedPlace?: string;
  /**
   * Zaten anlaşılmış özne: marka ve ürün türü (`titleSubjectFromFields`).
   * Yeni çıkarım değildir; yalnız son başlığın özneyi kaybedip kaybetmediğini
   * denetlemek için okunur.
   */
  subject?: {
    brand?: string | null;
    model?: string | null;
    productType?: string | null;
    part?: string | null;
    propertyType?: string | null;
    serviceType?: string | null;
    needType?: string | null;
    /** Ürün türüyle aynı değeri taşıyabilen nitelik değerleri (kasa, renk…). */
    attributeValues?: readonly string[];
    /** Kurucu başlık kurallarının okuduğu alanlar (adet, marka kanıtı, araç kuşağı). */
    quantity?: string | null;
    brandEvidence?: string | null;
    generation?: string | null;
  };
};

/*
  BAŞLIK ÖZNEYİ KAYBEDEMEZ (kurucu, 2026-11-30; 588 cümlede ölçüldü).
  Kart ve yayın başlığı tek kaynaktan gelmeye başlayınca yayın başlığının
  kendi kusurları da görünür oldu: "ahşap kitaplık" → "Ahşap", "koltuk
  değneği" → "Koltuk değ ği", "baskılı kraft çanta 2000 adet" → "2000 Matbaa
  / baskı — Kraft". Üçünde de anlaşılmış ürün türü doğruydu, başlık onu
  yolda kaybediyordu. Son başlık ürün türünün baş ismini (son sözcük,
  ünsüz yumuşamasına dayanıklı ilk beş harf) taşımıyorsa kısa başlık
  (`composeRequestCardTitle`, marka + ürün) kullanılır.

  Denetim yalnız ürünün KAYBOLDUĞU durumda devreye girer; başlık başka
  güvenilir bir özne taşıyorsa korunur: araç talebinde araç (ürün türü
  orada kasa tipidir: "Ford Transit" doğru, "Ford minibüs" değil), model,
  emlak tipi ("Kiralık stüdyo"), hizmet türü ve ürünü nitelemeyen parça
  ("Fiat Doblo için arka silecek motoru"). Ürün türü bir nitelikse ("Sedan")
  ya da ürün yoksa davranış değişmez.
*/
function titleWords(value: string): string[] {
  return value
    .toLocaleLowerCase("tr-TR")
    .split(/[^a-zçğıöşüâî0-9]+/u)
    .filter((word) => word.length >= 3);
}

function headStem(value: string): string | null {
  const words = titleWords(value).filter((word) => /[a-zçğıöşüâî]/u.test(word));
  const head = words[words.length - 1];
  return head ? head.slice(0, 5) : null;
}

function titleKeepsProductHead(title: string, productType: string): boolean {
  const head = headStem(productType);
  if (!head) return true;
  return title.toLocaleLowerCase("tr-TR").includes(head);
}

function enforceTitleSubject(
  title: string,
  subject: SuggestedRequestTitleInput["subject"],
): string {
  const fold = (value: string) => value.trim().toLocaleLowerCase("tr-TR");
  /*
    İSTENEN ŞEY PARÇA YA DA AKSESUARSA BAŞLIK ONU TAŞIR (kurucu, 2026-12-01:
    "ne olduğu belli değil ilan başlığının"). Ölçüm: "100 adet telefon kılıfı"
    başlığı "Telefon" oluyordu, çünkü denetim yalnız ürün türüne bakıyor ve
    başlık ait olduğu ürünü taşıdığı için geçiyordu; "Merhaba, 3 tane deri
    çanta lazım" başlığı "Merhaba" idi. Tedarikçi telefona değil kılıfa
    teklif verir. Başlık parçanın baş ismini taşımıyorsa parçanın adı başlık
    olur. Adı olmayan parça ("parça", "yedek parça") bu kuralı çalıştırmaz.
  */
  const requestedPart = (subject?.part ?? "").trim();
  if (
    requestedPart &&
    fold(subject?.needType ?? "") === "part" &&
    !/^(?:yedek\s+)?par[çc]a(?:s[ıi])?$/iu.test(requestedPart) &&
    !titleKeepsProductHead(title, requestedPart)
  ) {
    return capitalizeTurkish(requestedPart);
  }
  const product = (subject?.productType ?? "").trim();
  if (!product) return title;
  if ((subject?.attributeValues ?? []).some((value) => fold(value) === fold(product))) {
    return title;
  }
  if ((subject?.needType ?? "").toLocaleLowerCase("tr-TR") === "vehicle") return title;
  if (titleKeepsProductHead(title, product)) return title;
  const lowerTitle = title.toLocaleLowerCase("tr-TR");
  const model = (subject?.model ?? "").trim();
  if (model && lowerTitle.includes(model.toLocaleLowerCase("tr-TR"))) return title;
  for (const other of [subject?.propertyType, subject?.serviceType]) {
    if (other && other.trim() && titleKeepsProductHead(title, other)) return title;
  }
  const part = (subject?.part ?? "").trim();
  const partHead = part ? headStem(part) : null;
  const productStems = titleWords(product).map((word) => word.slice(0, 5));
  if (partHead && !productStems.includes(partHead) && lowerTitle.includes(partHead)) {
    return title;
  }
  return capitalizeTurkish(
    composeRequestCardTitle({
      brand: subject?.brand ?? null,
      productType: product,
      fallbackTitle: title,
    }),
  );
}

/*
  İKİ ADIM. Önce özne bulunur (`resolveTitleSubject`: ne isteniyor), sonra
  kurucunun başlık kuralları uygulanır (`applyFounderTitleRules`: adet, durum,
  özellik, yer, uydurma sözcük, fiil). Kurallar yalnız kişinin yazdığına ve
  zaten anlaşılmış alanlara bakar.
*/
/**
 * İÇİNDE NOKTALAMA OLAN MARKA BAŞLIKTA KENDİ YAZIMIYLA DURUR (2026-12-03).
 * Başlık süzgeci noktalamayı boşluğa çevirir; "Dr. Brown's biberon" başlığı
 * "Dr Brown s Biberon" oluyordu. Yalnız markanın harf öbekleri aynı sırayla
 * geçiyorsa yerine markanın kendi yazımı konur.
 */
function restoreBrandSpelling(title: string, brand: string | null | undefined): string {
  const name = (brand ?? "").trim();
  if (!name || !/[^\p{L}\p{N}\s]/u.test(name)) return title;
  const chunks = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((chunk) => chunk.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  if (chunks.length < 2) return title;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${chunks.join("[\\s.'’-]*")}(?![\\p{L}\\p{N}])`, "iu");
  return title.replace(pattern, name);
}

export function resolveSuggestedRequestTitle(
  input: SuggestedRequestTitleInput,
): string {
  const resolved = resolveTitleSubject(input);
  const ownWords = resolved.ownWords;
  const title = resolved.title;
  const subject = input.subject;
  /*
    YER ALANI BOŞSA BAŞLIKTAN DÜŞEN YER KAYBOLMAZ (2026-12-02). Başlık süzgeci
    yeri kişinin cümlesinden bulup atar; anlama katmanı ise yalın ilçe adını
    kanıt saymayabilir ("Kadıköy kiralık 3+1 daire": alan boş). O durumda yer
    hem başlıktan hem karttan kayboluyordu. Süzgecin bulduğu yer başlığın
    sonuna geri konur.
  */
  const written = findPlaceEvidenceInText(withoutRejectedRequestClauses(input.rawText));
  const place = (input.resolvedPlace ?? "").trim() || written?.ilce || written?.il || "";
  return restoreBrandSpelling(applyFounderTitleRules(title, {
    rawText: input.rawText,
    place,
    ownWords,
    spellings: catalogSpellings(`${title} ${ownWords}`),
    answered: [...(subject?.attributeValues ?? []), ...Object.values(input.yearValues ?? {}).filter((value): value is string => Boolean(value))],
    quantity: subject?.quantity,
    brand: subject?.brand,
    model: subject?.model,
    brandEvidence: subject?.brandEvidence,
    generation: subject?.generation,
  }), subject?.brand);
}

/*
  YAZIM KATALOGDAN GELİR (kurucu, 2026-12-02: "tanıdıysak düzelt"). Başlıktaki
  öbek katalogda bir ada denk geliyorsa o adın yazımı kullanılır: "camasir
  makinesi" için "Çamaşır Makinesi", "buzdolbı" için "Buzdolabı". Tek yazım
  hatası tanımı deponundur (`resolveTaxonomyAlias`, bir harf uzaklık, tek
  aday). Katalogun tanımadığı sözcüğe dokunulmaz.
*/
function catalogSpellings(text: string): [string, string][] {
  const words = text.split(/\s+/u).filter((word) => /^[\p{L}]+$/u.test(word));
  const pairs: [string, string][] = [];
  for (let size = Math.min(4, words.length); size >= 1; size -= 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const typed = words.slice(start, start + size);
      const span = typed.join(" ");
      if (span.length < 4) continue;
      const hit = resolveTaxonomyAlias(span);
      if (!hit) continue;
      /* Katalogdaki adın kendisi: yazılanla aynı harflere katlanan ad ya da takma ad. */
      /* Katalogda Türkçe harfsiz takma adlar da durur ("buzdolabi"); doğru yazım
         Türkçe harfi daha çok olandır, tersi düzeltme değildir. */
      const turkish = (value: string) => (value.match(/[çğıöşüÇĞİÖŞÜ]/gu) ?? []).length;
      const same = [hit.node.canonicalName, hit.matchedAlias, ...hit.node.aliases].find(
        (name) => foldLabel(name) === foldLabel(span) && turkish(name) > turkish(span),
      );
      const exact = [hit.node.canonicalName, ...hit.node.aliases].some((name) => foldLabel(name) === foldLabel(span));
      const known = (same ?? "").split(/\s+/u);
      if (same && known.length === typed.length) {
        /* Aynı ad, başka harflerle: "camasir makinesi" ile "Çamaşır Makinesi". */
        typed.forEach((word, index) => pairs.push([word, known[index]!]));
        continue;
      }
      if (size > 1 || exact) continue;
      /*
        Bir harfi EKSİK yazılmış ad: "buzdolbı", "çamaşr", "telefn". Yalnız
        eksik harf düzeltilir. Harf değişimi ve fazla harf düzeltilmez, çünkü
        ikisi de başka bir sözcük olabilir: ölçümde "elektrikli" "elektrikçi",
        "gardırop" "gardrop", "konsolu" "konsol" oluyordu.
      */
      const near = [hit.node.canonicalName, ...hit.node.aliases]
        .flatMap((name) => name.split(/\s+/u))
        .find((word) => word.length === span.length + 1 && withinOneEdit(foldLabel(span), foldLabel(word)));
      if (near) pairs.push([span, near]);
    }
  }
  return pairs;
}

function resolveTitleSubject(
  input: SuggestedRequestTitleInput,
): { title: string; ownWords: string } {
  const composed = (input.composedText ?? "").replace(/[.!\s]+$/u, "");
  // A generated sentence may only replace the title when it still contains
  // the subject the user actually wrote. This blocks stale/cross-category
  // titles such as "konut arıyorum" for an office painting request.
  let base =
    input.categoryId !== "services" &&
    composed &&
    titlePreservesRequestSubject(composed, input.rawText) &&
    !titleRepeatsContent(composed)
      ? composed
      : input.autoTitle;
  if (!titleHasMeaningfulSubject(base)) {
    base = rawTitleFallback(input.rawText) || base;
  }

  if (input.categoryId === "automotive") {
    /* Yıl etiketi deponun tek yetkili yıl biçimleyicisinden türetilir. */
    const preference = formatModelYearPreference({
      yearMin: input.yearValues?.yearMin,
      yearMax: input.yearValues?.yearMax,
      modelYear: input.yearValues?.modelYear,
    });
    const yearLabel = preference
      ? /^\d{4}$/u.test(preference)
        ? `${preference} model`
        : preference
      : "";
    const numericYear =
      yearLikeValue(input.yearValues?.yearMin) ||
      yearLikeValue(input.yearValues?.yearMax) ||
      yearLikeValue(input.yearValues?.modelYear);
    if (yearLabel && numericYear && !base.includes(numericYear)) {
      base = `${yearLabel} ${base}`.trim();
    }
  }

  /**
   * SON SÜZGEÇ — kural 1e. Konum, reddedilmiş cümle ve arama fiili burada
   * düşer. Temizlik başlığı anlamsız bırakırsa (yalnız konumdan oluşan bir
   * cümle gibi) temizlenmemiş hâl korunur; boş başlık uydurmaktan kötüdür.
   */
  const clean = (candidate: string): string => {
    const withoutCondition = candidate
      .replace(/\b(?:sıfır|ikinci\s+el|2\.\s*el)\b/giu, " ")
      .replace(/\s+/g, " ")
      .trim();
    const trimmed = toRequestTitle(withoutCondition, {
      placeSource: input.rawText,
      placeNames: [input.resolvedPlace],
    });
    return titleHasMeaningfulSubject(trimmed) ? capitalizeTurkish(trimmed) : withoutCondition;
  };
  const title = enforceTitleSubject(clean(base), input.subject);

  /*
    BAŞLIK KİŞİNİN YAZDIĞINDAN EN AZ BİR SÖZCÜK TAŞIR (kurucu, 2026-12-01:
    "ne olduğu belli değil ilan başlığının"; toplu taramada ölçüldü). Başlık
    kurulurken ürün yolda kaybolabiliyor: "2. el kompresör" başlığı "arıyorum",
    "tv sehpası" başlığı "Televizyon", "köy evi almak istiyorum" başlığı "Emlak
    talebi", "5.000 adet kaplayıcı film" başlığı "5000 adet Matbaa / baskı".
    Her birinin nedeni ayrıdır; ortak olan, başlığın yazılanla tek sözcük
    paylaşmamasıdır. O durumda motorun öznesine güvenilmez ve başlık kişinin
    kendi cümlesinden kurulur (aynı süzgeç: konum, fiil ve dolgu düşer).
    Yazılanı adlandıran başlığa dokunulmaz; bu bir yama değil son emniyettir.
  */
  const place = input.resolvedPlace ?? "";
  const ownWords = clean(rawTitleFallback(
    input.categoryId === "services" ? input.rawText.replace(DESIGN_SCOPE, " ") : input.rawText,
  ));
  const ownWordsUsable =
    titleHasMeaningfulSubject(ownWords) && titleNamesWhatWasWritten(ownWords, input.rawText, place);
  const usableOwnWords = ownWordsUsable ? ownWords : "";
  if (!titleNamesWhatWasWritten(title, input.rawText, place)) return { title: ownWordsUsable ? ownWords : title, ownWords: usableOwnWords };

  /*
    KISA ÖBEĞİN BAŞ İSMİ BAŞLIKTA DURUR. Türkçede baş isim sondadır: "tv
    sehpası" bir sehpadır, "ofis mobilyası" mobilyadır, "karton çanta" çantadır.
    Bugün canlıda görülen başlık kusurlarının hepsi baş ismin düşmesiydi
    ("Karton", "Telefon", "Televizyon", "Ofis"). Kişi iki ya da üç sözcüklük
    yalın bir öbek yazdıysa ve başlık o öbeğin son sözcüğünü taşımıyorsa
    başlık kişinin öbeği olur. Uzun cümlede baş isim bu kadar basit bulunmaz;
    orada bu kural susar.
  */
  const head = shortPhraseHead(input.rawText, ownWords);
  if (head && ownWordsUsable && !title.toLocaleLowerCase("tr-TR").includes(head)) return { title: ownWords, ownWords: usableOwnWords };
  return { title, ownWords: usableOwnWords };
}

/**
 * Yalın kısa öbeğin baş ismi (son sözcüğün ilk dört harfi); öbek yalın ve kısa
 * değilse null. `cleaned` aynı cümlenin konum, fiil ve dolgudan arınmış hâlidir.
 */
function shortPhraseHead(rawText: string, cleaned: string): string | null {
  if (/[,;:/()]|\d|(?:^|\s)(?:ve|veya|ile|için|icin)(?:\s|$)/iu.test(rawText)) return null;
  const words = cleaned.toLocaleLowerCase("tr-TR").match(/[a-zçğıöşüâî]{3,}/giu) ?? [];
  if (words.length < 2 || words.length > 3) return null;
  return words[words.length - 1]!.slice(0, 4);
}

/**
 * Adlandıran sözcüklerin ilk dört harfi (ek ve yumuşama farkına dayanıklı) ve
 * oda düzeni ("2+1"). Yer adı ve talep fiili bir şey adlandırmaz.
 */
function namingStems(value: string, place: string): string[] {
  const placeStems = new Set(
    (place.toLocaleLowerCase("tr-TR").match(/[a-zçğıöşüâî]{3,}/giu) ?? []).map((token) => token.slice(0, 4)),
  );
  const lowered = value.toLocaleLowerCase("tr-TR");
  return [
    ...(lowered.match(/[a-zçğıöşüâî]{3,}/giu) ?? [])
      .filter((token) => !TITLE_OVERLAP_STOP_WORDS.has(token))
      .map((token) => token.slice(0, 4))
      /* Dolgu sözcüğü ek alınca da dolgudur: "makinesi", "ürünleri". */
      .filter((stem) => !placeStems.has(stem) && !NAMING_STOP_STEMS.has(stem)),
    ...(lowered.match(/\d+\s*\+\s*\d+/gu) ?? []).map((rooms) => rooms.replace(/\s+/gu, "")),
  ];
}

/**
 * Başlık, kişinin yazdığı (ya da gündelik yazımdan çevrilmiş hâlindeki)
 * adlandıran sözcüklerden en az birini taşıyor mu. Yazılanda adlandıran
 * sözcük yoksa sorulacak bir şey yoktur.
 */
export function titleNamesWhatWasWritten(title: string, rawText: string, place = ""): boolean {
  const written = new Set([
    ...namingStems(rawText, place),
    ...namingStems(normalizeCasualTurkish(rawText), place),
  ]);
  if (written.size === 0) return true;
  return namingStems(title, place).some((stem) => written.has(stem));
}

const TITLE_OVERLAP_STOP_WORDS = new Set([
  "arıyorum",
  "ariyorum",
  "istiyorum",
  "lazım",
  "lazim",
  "bir",
  "için",
  "icin",
  "ve",
  "ile",
  "adet",
  "tane",
  "m²",
  "metrekare",
  "urun",
  "ürün",
  "mobilya",
  "makine",
  "hizmet",
  "servis",
]);

/** Dolgu sözcüklerinin ilk dört harfi: ek alınca da ad sayılmazlar. */
const NAMING_STOP_STEMS = new Set(
  [...TITLE_OVERLAP_STOP_WORDS].filter((word) => word.length >= 4).map((word) => word.slice(0, 4)),
);

function titleTokens(value: string): string[] {
  return (
    value
      .toLocaleLowerCase("tr-TR")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .match(/[a-z0-9çğıöşü²+.-]+/giu)
      ?.filter(
        (token) =>
          token.length >= 2 &&
          !/^\d[\d.,+²-]*$/u.test(token) &&
          !TITLE_OVERLAP_STOP_WORDS.has(token),
      ) ?? []
  );
}

export function titlePreservesRequestSubject(
  candidate: string,
  rawText: string,
): boolean {
  const rawTokens = new Set(titleTokens(rawText));
  const candidateTokens = titleTokens(candidate);
  if (rawTokens.size === 0 || candidateTokens.length === 0) return false;
  return candidateTokens.some((token) => rawTokens.has(token));
}

export function titleRepeatsContent(candidate: string): boolean {
  const seen = new Set<string>();
  for (const token of candidate
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .match(/[a-zçğıöşü]{4,}/giu) ?? []) {
    if (TITLE_OVERLAP_STOP_WORDS.has(token)) continue;
    if (seen.has(token)) return true;
    seen.add(token);
  }
  return false;
}

export function titleHasMeaningfulSubject(candidate: string): boolean {
  return (
    candidate
      .toLocaleLowerCase("tr-TR")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .match(/[a-zçğıöşü]{3,}/giu)
      ?.some((token) => !TITLE_OVERLAP_STOP_WORDS.has(token)) ?? false
  );
}

function rawTitleFallback(rawText: string): string {
  const text = rawText.replace(/\s+/gu, " ").replace(/[.!?]+$/u, "").trim();
  if (text.length <= 110) return text;
  const boundary = text.lastIndexOf(" ", 110);
  return boundary > 0 ? text.slice(0, boundary) : text.split(" ", 1)[0]!;
}

export function composeProfessionalDescription(
  input: ComposeRequestTextInput,
): string {
  const values = mergeFieldValues(input);
  const normalizedInput: ComposeRequestTextInput = {
    ...input,
    rawText: normalizeCasualTurkish(input.rawText),
  };
  const opening = composeOpeningSentence(normalizedInput, values);
  const detailLines = collectDetailLines(normalizedInput, values);
  const instruction = resolveOfferInstruction(input.categoryId, values);

  return [opening, detailLines.length ? detailLines.join("\n") : "", instruction]
    .filter(Boolean)
    .join("\n\n");
}

function resolveOfferInstruction(
  categoryId: string,
  values: Record<string, string>,
): string {
  if (categoryId === "technology" && values.needType === "hardware") {
    return "Teklifte birim/toplam fiyat, teslim süresi, garanti ve cihaz durumu ayrı ayrı belirtilmelidir.";
  }
  return OFFER_INSTRUCTIONS[categoryId] ?? OFFER_INSTRUCTIONS.default;
}

/*
  AÇIKLAMA DA YAZILANI ADLANDIRIR (kurucu, 2026-12-01; toplu taramada ölçüldü).
  Her kategorinin kendi açılış cümlesi var ve ürün alanı boşsa kategorinin
  adına düşüyor: "Daire arıyorum" için "Gayrimenkul tedarik / kiralama talebi
  oluşturuyoruz", "aracımın triger seti değişecek" için "Araç satın alma talebi
  oluşturuyoruz". Ölçüm: 1252 katalog adının 580'inde ve 629 gerçek cümlenin
  156'sında açılış cümlesi yazılanla tek sözcük paylaşmıyordu.

  Başlık tek yetkiliden gelir ve yazılanı adlandırır. Açılış cümlesi başlığın
  adlandıran sözcüklerini taşımıyorsa cümle başlıktan kurulur. Başlığı taşıyan
  açılışa dokunulmaz; başlık verilmemişse davranış değişmez.
*/
function composeOpeningSentence(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  /* Başlık yoksa ya da yazılanı adlandırmıyorsa kategorinin kendi cümlesi kalır;
     o da alıcının ağzına çevrilir. */
  const opening = composeCategoryOpening(input, values)
    .replace(/\s+için teklif talep ediyoruz/iu, " arıyorum")
    .replace(/\s+tedarik talebi oluşturuyoruz/iu, " arıyorum")
    .replace(/\s+talebi oluşturuyoruz/iu, " arıyorum")
    .replace(/\s+tedarik etmek istiyoruz/iu, " arıyorum")
    .replace(/\s+etmek istiyoruz/iu, " etmek istiyorum");
  const title = (input.commonDraft?.title ?? "").trim();
  if (!title) return opening;
  const city = resolveCity(input, values);
  const place = city ?? "";
  if (!titleHasMeaningfulSubject(title) || !titleNamesWhatWasWritten(title, input.rawText, place)) {
    return opening;
  }
  /*
    AÇILIŞ CÜMLESİ ALICININ AĞZINDANDIR, TEK BİÇİMDİR (kurucu, 2026-12-02).
    Ölçüm: 784 cümlenin hepsi "teklif talep ediyoruz", "tedarik talebi
    oluşturuyoruz" ya da "tedarik etmek istiyoruz" diye açılıyordu. Cümle
    başlıktan kurulur: "5000 adet karton çanta arıyorum." Yer başlığın sonunda
    durur ve cümleye girmez; kartta kendi satırı vardır.
  */
  const placeName = place.split("/").map((part) => part.trim()).filter(Boolean).pop() ?? "";
  /* Başlık bir yolla bitiyorsa ("…, Kadıköy'den Ataşehir'e") yol cümlenin başına geçer:
     "Kadıköy'den Ataşehir'e evden eve nakliye arıyorum." */
  const routeMatch = title.match(/, (\p{Lu}[\p{L}]*['’](?:dan|den|tan|ten) \p{Lu}[\p{L}]*['’](?:ya|ye|a|e))$/u);
  const subjectPhrase = routeMatch
    ? title.slice(0, title.length - routeMatch[0].length).trim()
    : placeName && title.toLocaleLowerCase("tr-TR").endsWith(`, ${placeName.toLocaleLowerCase("tr-TR")}`)
      ? title.slice(0, title.length - placeName.length - 2).trim()
      : title;
  /* Başlık adedi taşımıyorsa (kişi başlığı elle yazdıysa) adet cümlede kaybolmaz. */
  const quantity = (input.commonDraft?.quantity ?? values.quantity ?? "").trim();
  const amount = (quantity.match(/^\d[\d.]*/u)?.[0] ?? "").replace(/\./gu, "");
  const counted = amount && !subjectPhrase.replace(/[\s.]/gu, "").includes(amount)
    ? `${/\p{L}/u.test(quantity) ? quantity : `${quantity} adet`} ${subjectPhrase.charAt(0).toLocaleLowerCase("tr-TR")}${subjectPhrase.slice(1)}`
    : subjectPhrase;
  if (input.categoryId === "services" && /(?:^|\s)yapt[ıi]rmak\s+istiyorum(?!\p{L})/iu.test(input.rawText) && !routeMatch) {
    // Sonda yazılan ayrıntıyı işin adına katma. Yalnız temizlenmiş
    // başlıktaki sözcükleri kullan, ham girdiden ek bilgi kopyalama.
    const detail = input.rawText.trim().match(/^(.+?)\s+yapt[ıi]rmak\s+istiyorum\s+([^.!?]+)[.!?]*$/iu);
    if (detail && counted.toLocaleLowerCase("tr-TR") === [detail[1], detail[2]].join(" ").toLocaleLowerCase("tr-TR")) {
      const boundary = detail[1].length;
      return capitalizeTurkish(counted.slice(0, boundary)) + " yaptırmak istiyorum (" + counted.slice(boundary + 1) + ").";
    }
    return capitalizeTurkish(counted) + " yaptırmak istiyorum.";
  }
  return routeMatch
    ? `${routeMatch[1]} ${counted.charAt(0).toLocaleLowerCase("tr-TR")}${counted.slice(1)} arıyorum.`
    : `${capitalizeTurkish(counted)} arıyorum.`;
}

function composeCategoryOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  if (input.categoryId === "real-estate") {
    const sentence = composeRealEstateTitle(input.rawText, values, input.city);
    return sentence.endsWith(".") ? sentence : `${sentence}.`;
  }

  if (input.categoryId === "furniture") {
    return composeFurnitureOpening(input, values);
  }

  if (input.categoryId === "automotive") {
    return composeAutomotiveOpening(input, values);
  }

  if (input.categoryId === "technology") {
    return composeTechnologyOpening(input, values);
  }

  if (input.categoryId === "machinery") {
    return composeMachineryOpening(input, values);
  }

  if (input.categoryId === "printing") {
    return composePrintingOpening(input, values);
  }

  if (
    input.categoryId === "appliances" ||
    input.categoryId === "health" ||
    input.categoryId === "baby" ||
    input.categoryId === "home-kitchen"
  ) {
    return composeProductCategoryOpening(input, values);
  }

  return composeGenericOpening(input, values);
}

function composeProductCategoryOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  const type =
    values.applianceType?.trim() ||
    values.babyProductType?.trim() ||
    values.kitchenProductType?.trim() ||
    values.productName?.trim() ||
    values.healthProductType?.trim() ||
    "ürün";
  const brand =
    values.brand?.trim() || values.brandPreference?.trim() || "";
  const city = resolveCity(input, values);
  const qtyLabel = formatQuantityPhrase(input, values);
  const qtyPhrase = qtyLabel ? `${qtyLabel} ` : "";
  const cityPhrase = city ? `${city} içinde ` : "";
  const brandPhrase = brand ? `${brand} ` : "";
  const featureBits: string[] = [];
  const featureSource = [
    values.features,
    values.specs,
    input.rawText,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("tr-TR");
  if (featureSource.includes("no-frost") || featureSource.includes("nofrost")) {
    featureBits.push("no-frost");
  }
  const featurePhrase = featureBits.length
    ? ` (${featureBits.join(", ")})`
    : "";

  return capitalizeTurkish(
    `${cityPhrase}${qtyPhrase}${brandPhrase}${lowerTurkish(type)}${featurePhrase} tedarik etmek istiyoruz.`,
  );
}

function composeFurnitureOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  const type =
    values.furnitureType?.trim() ||
    inferFurnitureTypeLabel(input.rawText) ||
    "ofis mobilyası";
  const city = resolveCity(input, values);
  const purpose = extractFurniturePurpose(input.rawText, values);
  const qtyLabel = formatQuantityPhrase(input, values);

  let typePhrase = lowerTurkish(type);
  // Avoid "makam odası için makam / yönetici masa takımı…" redundancy.
  if (purpose?.includes("makam") && typePhrase.includes("makam")) {
    typePhrase = "yönetici masa takımı";
  }

  const purposePhrase = purpose ? `${purpose} için ` : "";
  const qtyPhrase = qtyLabel ? `${qtyLabel} ` : "";
  const cityPhrase = city ? `${city} içinde ` : "";

  return capitalizeTurkish(
    `${purposePhrase}${cityPhrase}${qtyPhrase}${typePhrase} tedarik etmek istiyoruz.`,
  );
}

function composeAutomotiveOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  const city = resolveCity(input, values);
  const needType = values.needType || "vehicle";
  const citySuffix = city ? ` (${city})` : "";
  const year = formatModelYearPreference(values);

  if (needType === "part" || needType === "tire") {
    const subject = [year, values.brand, values.model]
      .filter(Boolean)
      .join(" ");
    const part = values.part || (needType === "tire" ? "lastik" : "yedek parça");
    if (subject && values.brand && !values.model && !year && !isVehicleMake(values.brand)) {
      return `${values.brand} ${lowerTurkish(part)} tedarik talebi oluşturuyoruz${citySuffix}.`;
    }
    if (subject) {
      return `${subject} için ${lowerTurkish(part)} tedarik talebi oluşturuyoruz${citySuffix}.`;
    }
    return `${capitalizeTurkish(part)} tedarik talebi oluşturuyoruz${citySuffix}.`;
  }

  if (needType === "service") {
    const subject = [values.brand, values.model].filter(Boolean).join(" ");
    const service = values.serviceType || "servis / bakım";
    if (subject) {
      return `${subject} için ${lowerTurkish(service)} hizmeti talep ediyoruz${citySuffix}.`;
    }
    return `${capitalizeTurkish(service)} hizmeti talep ediyoruz${citySuffix}.`;
  }

  const subject = [year, values.brand, values.model]
    .filter(Boolean)
    .join(" ");
  const condition = values.condition ? `, ${lowerTurkish(values.condition)}` : "";
  if (subject) {
    return `${subject}${condition} araç satın alma talebi oluşturuyoruz${citySuffix}.`;
  }

  return `Araç satın alma talebi oluşturuyoruz${citySuffix}.`;
}

function composeTechnologyOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  const city = resolveCity(input, values);
  const citySuffix = city ? ` (${city})` : "";
  const needType = values.needType || "software";
  const solution =
    values.solutionType?.trim() ||
    (needType === "hardware"
      ? "donanım"
      : needType === "service"
        ? "bakım ve destek"
        : "yazılım çözümü");

  const preferenceClause = composeHardwarePreferenceClause(values);
  const subjectLabel = formatTechnologySubject(solution);

  if (needType === "hardware") {
    return `${subjectLabel} tedarik talebi oluşturuyoruz${citySuffix}.${preferenceClause}`;
  }
  if (needType === "service") {
    return `${subjectLabel} hizmeti talep ediyoruz${citySuffix}.`;
  }
  return `${subjectLabel} geliştirme / tedarik talebi oluşturuyoruz${citySuffix}.`;
}

/** Keep Apple-style casing (iPhone / iPad); otherwise Turkish-capitalize. */
function formatTechnologySubject(solution: string): string {
  if (/^i[A-ZÇĞİÖŞÜ]/.test(solution)) return solution;
  return capitalizeTurkish(solution);
}

/** Corporate preference sentence from structured specs (never echoes slang). */
function composeHardwarePreferenceClause(
  values: Record<string, string>,
): string {
  const specs = values.specs?.trim();
  if (!specs) return "";

  const parts: string[] = [];
  const lower = specs.toLocaleLowerCase("tr-TR");
  if (lower.includes("temiz") || lower.includes("iyi durumda")) {
    parts.push("temiz / iyi durumda");
  }
  if (lower.includes("uygun fiyat")) {
    parts.push("bütçeye uygun fiyatlı");
  }

  if (parts.length === 0) return "";
  return ` Tercihen ${parts.join(" ve ")} olmalıdır.`;
}

function composeMachineryOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  const city = resolveCity(input, values);
  const citySuffix = city ? ` (${city})` : "";
  const needType = values.needType || "machine";
  const machine = values.machineType?.trim() || values.part?.trim();

  if (needType === "part") {
    return `${capitalizeTurkish(machine || "yedek parça")} tedarik talebi oluşturuyoruz${citySuffix}.`;
  }
  if (needType === "service") {
    return `Makine servis / bakım hizmeti talep ediyoruz${citySuffix}.`;
  }
  return `${capitalizeTurkish(machine || "üretim makinesi")} tedarik talebi oluşturuyoruz${citySuffix}.`;
}

function composePrintingOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  const city = resolveCity(input, values);
  const citySuffix = city ? ` (${city})` : "";
  const qtyLabel = formatQuantityPhrase(input, values);
  const material = values.material?.trim();
  const printType = values.printType?.trim();
  /*
    ÜRÜNÜN ADI AÇIKLAMADA DA DURUR (kurucu, 2026-12-01, canlı talep). "Karton
    çanta" isteyen talebin açıklaması "5000 adet matbaa / baskı işi için
    teklif talep ediyoruz" idi: matbaa şemasında ürün alanı yok, baskı türü
    boşsa cümle kategorinin adına düşüyordu. Başlık tek yetkiliden gelir
    (`resolveSuggestedRequestTitle`) ve ürünü taşır; baskı türü yoksa o
    kullanılır. Başlığın kendisi kategori adına düşmüşse eski cümle kalır.
  */
  const titled = (input.commonDraft?.title ?? "").trim();
  const namedInTitle =
    titled && !/^(?:\d[\d.]*\s+\p{L}+\s+)?matbaa\s*\/\s*bask[ıi]/iu.test(titled) ? titled : "";
  /* Başlık adedi zaten taşıyorsa ("5000 adet karton çanta") adet yinelenmez. */
  const titleCarriesQuantity = Boolean(
    qtyLabel &&
      namedInTitle.toLocaleLowerCase("tr-TR").startsWith(qtyLabel.toLocaleLowerCase("tr-TR")),
  );
  const subjectParts = printType
    ? [qtyLabel, material, printType]
    : namedInTitle
      ? [titleCarriesQuantity ? "" : qtyLabel, namedInTitle]
      : [qtyLabel, material, "matbaa / baskı işi"];
  const subject = subjectParts.filter(Boolean).join(" ");

  return `${capitalizeTurkish(subject)} için teklif talep ediyoruz${citySuffix}.`;
}

function composeGenericOpening(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string {
  const city = resolveCity(input, values);
  const citySuffix = city ? ` (${city})` : "";
  const primary =
    input.fields
      ?.map((field) => values[field.key]?.trim())
      .find(Boolean) || input.commonDraft?.title?.trim();

  if (primary) {
    return `${capitalizeTurkish(primary)} tedarik talebi oluşturuyoruz${citySuffix}.`;
  }

  return `Kurumsal tedarik talebi oluşturuyoruz${citySuffix}.`;
}

function composeRealEstateTitle(
  rawText: string,
  values: Record<string, string>,
  city?: string,
): string {
  const short = composeRealEstateShortTitle(rawText, values, city);
  if (short === "Emlak talebi") {
    return "Gayrimenkul tedarik / kiralama talebi oluşturuyoruz.";
  }
  return short.endsWith(".")
    ? short
    : `${short} için teklif talep ediyoruz.`;
}

/** Compact listing title for the form field (no trailing "arıyorum"). */
function composeRealEstateShortTitle(
  rawText: string,
  values: Record<string, string>,
  city?: string,
): string {
  const normalized = rawText.toLocaleLowerCase("tr-TR");
  const listing =
    values.listingType?.toLocaleLowerCase("tr-TR") ||
    (normalized.includes("satılık") || normalized.includes("satilik")
      ? "satılık"
      : normalized.includes("kiralık") || normalized.includes("kirilik")
        ? "kiralık"
        : "");

  const property = (
    values.propertyType?.toLocaleLowerCase("tr-TR") ||
    (normalized.includes("daire")
      ? "daire"
      : normalized.includes("villa")
        ? "villa"
        : normalized.includes("ev") || normalized.includes("konut")
          ? "daire"
          : "gayrimenkul")
  ).toLocaleLowerCase("tr-TR");

  const district =
    extractDistrictFromCity(city) ||
    capitalizeTurkish(values.location || "") ||
    undefined;

  const room = values.roomCount?.trim();
  const roomPhrase = room ? `${room} ` : "";

  if (district && listing) {
    return `${formatDistrict(district)}'da ${listing} ${roomPhrase}${property}`
      .replace(/\s+/g, " ")
      .trim();
  }

  if (listing) {
    return `${capitalizeTurkish(listing)} ${roomPhrase}${property}`
      .replace(/\s+/g, " ")
      .trim();
  }

  if (room) {
    return `${room} ${property}`.replace(/\s+/g, " ").trim();
  }

  return "Emlak talebi";
}

/**
 * KURAL 1e'NİN TEK UYGULAYICISI (2026-09-25 / genişletildi 2026-09-26).
 *
 * KONUM VE REDDEDİLMİŞ CÜMLE BAŞLIĞA GİRMEZ, ARAMA FİİLİ DÜŞER.
 *
 * Ölçüldü: "Arçelik buzdolabı arıyorum, Kadıköy" → "Arçelik buzdolabı
 * Kadıköy" ve "Buzdolabı arıyorum, Bosch hariç" → "Buzdolabı Bosch hariç".
 * Birincisinde konum başlığı kirletiyor (konum kendi alanında zaten var),
 * ikincisinde kullanıcının REDDETTİĞİ marka başlıkta duruyor — tedarikçi
 * tam tersini okuyor.
 *
 * İki yetki de mevcut: reddedilmiş cümleleri düşüren tek maske
 * (`withoutRejectedRequestClauses`) ve konumun tek yetkili okuyucusu
 * (`findPlaceEvidenceInText`). Yeni bir liste yazılmadı; çözülen yer adı
 * (il, ilçe ve varsa semt) metinden çıkarılır.
 *
 * 2026-09-26: bu temizlik artık YALNIZ ham metin yedeğinin değil, kullanıcıya
 * ve tedarikçiye gösterilen HER başlığın geçtiği yer. `/talep` sayfası kendi
 * konum-ekleme ve fiil-bırakma kurallarını tutuyordu ("kiralık 3+1 konut
 * arıyorum - Kadıköy, İstanbul"); o ikinci kural silindi, sayfa buradan
 * okuyor. Sözcük sınırı (altı sözcük) BİLEREK buraya değil yalnız ham metin
 * yedeğine bağlı: yapılandırılmış bir başlık ("2018 ve üzeri Fiat Egea için
 * kış lastiği") ortadan kesilmemeli.
 *
 * YER ADI KISALTILMIŞ BAŞLIKTAN DEĞİL, İSTEĞİN KENDİSİNDEN ÇÖZÜLÜR
 * (`placeSource`). Ölçüldü: "Ağrı kesici ilaç arıyorum, İstanbul" başlığı
 * "Ağrı kesici ilaç" iken, konumu bu kısa başlığın İÇİNDE aramak "Ağrı"yı il
 * sanıp ürünü yok ediyordu ("Kesici ilaç"). Konum bir kez, isteğin tamamı
 * üzerinden çözülür; ayrıca zaten anlaşılmış konum alanı `placeNames` ile
 * verilebilir (çıplak ilçe adı geo yetkisine göre kanıt değildir, ama
 * kullanıcı onu alan olarak onayladıysa başlıkta durmaz).
 */
export function toRequestTitle(
  text: string,
  options?: { placeSource?: string; placeNames?: Array<string | undefined | null> },
): string {
  const source = String(text ?? "");
  /* Bütçe cümlesi başlığa girmez; kural tek yerde durur (`withoutBudgetPhrase`). */
  const affirmative = withoutBudgetPhrase(withoutRejectedRequestClauses(source));
  const place = findPlaceEvidenceInText(
    withoutRejectedRequestClauses(String(options?.placeSource ?? source)),
  );
  let withoutPlace = affirmative;
  const placeNames = [
    place?.mahalle,
    place?.ilce,
    place?.il,
    ...(options?.placeNames ?? []).flatMap((entry) =>
      String(entry ?? "")
        .split(/[\/,]/u)
        .map((part) => part.trim()),
    ),
  ];
  for (const name of placeNames) {
    const value = name?.trim();
    if (!value) continue;
    /* Noktalı ve noktasız I büyük-küçük harf eşleşmesinde kendiliğinden eşleşmez: /İstanbul/iu
       "istanbul"u bulmaz (canlı kartta görüldü, 2026-12-02: "buzdolabı istanbul" başlığı
       "Buzdolabı istanbul, İstanbul" oluyordu; "izmir" de aynı, "ankara" değil). */
    const escaped = value
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/[İi]/gu, "[İi]")
      .replace(/[Iı]/gu, "[Iı]");
    withoutPlace = withoutPlace.replace(
      new RegExp(
        `(?<![\\p{L}\\p{N}])${escaped}(?:['’]?(?:nda|nde|ndan|nden|na|ne|da|de|ta|te|dan|den|tan|ten))?(?![\\p{L}\\p{N}])`,
        "giu",
      ),
      " ",
    );
  }
  /*
    SÖZCÜK SINIRI TÜRKÇE HARFİ TANIR (ölçüldü 2026-11-30). JavaScript'in \b
    sınırı yalnız ASCII harfleri sözcük sayar; "ğ", "ş", "ü" sınır gibi
    davranıyordu. "koltuk değneği" içindeki "ne" ayrı sözcük sanılıp
    siliniyor ve başlık "Koltuk değ ği" oluyordu; "güneş paneli" de
    "gü ş paneli" oluyordu. Sınır artık Unicode harf ve rakamına bakıyor.
  */
  const fillerWord = (pattern: string) =>
    new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "giu");
  // Always normalize first so slang openers never become the title.
  const cleaned = normalizeCasualTurkish(withoutPlace)
    .replace(
      fillerWord(
        "ben|ne|arıyorum|ariyorum|arıyom|ariyom|arıyorm|aranıyor|araniyor|lazım|lazim|lazm|istiyorum|istiyom|istiyorm|olsun|lütfen|lutfen|teşekkürler|tesekkurler|acil|uygun|fiyatlı|fiyatli|temiz|durumda|iyi|bütçeye|butceye",
      ),
      " ",
    )
    .replace(
      fillerWord(
        "biliyo(?:r)?\\s*musun|biliyosun|biliyor\\s*musunuz|baba|abi|kanka|lan|moruk|kral|valla|vallahi|yani|işte|iste|şey|sey",
      ),
      " ",
    )
    .replace(/(?:^|\s)ya(?:\s|$)/gi, " ")
    /* Noktalama düşer; RAKAMLAR ARASINDAKİ nokta ve virgül sayının parçasıdır.
       Ölçüldü (2026-12-01): "10.000 adet" başlıkta "10 000 adet", lastik
       ölçüsü "22.5" ise "22 5" oluyordu. */
    .replace(/(?<!\d)[.,]+|[.,]+(?!\d)|[;:!?'"]+/g, " ")
    .replace(/\s+/g, " ")
    /* Reddedilmiş cümle düştükten sonra başta kalan bağlacı bırakma:
       "ama Bosch olmasın Buzdolabı" → "Buzdolabı". */
    .replace(/^(?:ama|ancak|fakat|ve|veya|ya\s+da)\s+/giu, "")
    /* Konum adı düştükten sonra kalan bağlaç tirelerini bırakma: "Kiralık
       3+1 konut - " → "Kiralık 3+1 konut". Ortadaki " — " ayracı (matbaa
       başlığı "Kraft kutu — Kuşe") bilerek korunur.
       2026-11-30 canlı sitede ölçüldü: konum artık "İstanbul / Kadıköy"
       biçiminde geliyor; iki ad düşünce eğik çizgi başlığın ucunda
       kalıyordu ("Kiralık 2+1 daire /", "Fiat Egea I için kış lastiği /").
       Uçta kalan eğik çizgi ve dikey çizgi de bırakılmaz. */
    .replace(/^[-–—/|\s]+|[\s]*[-–—/|]+[\s]*$/g, "")
    .trim();
  return restoreSourceCapitalization(cleaned, source);
}

/**
 * TEMİZLİK SÖZCÜK DÜŞÜRÜR, YAZIMI KÜÇÜLTMEZ.
 *
 * Ölçüldü: "500 adet Kartvizit" başlığı temizlikten "500 adet kartvizit"
 * olarak çıkıyordu — gündelik Türkçe normalleştiricisi kanonik yazımı küçük
 * harfle tutuyor. Büyük harf yalnız kaynakta varsa geri konur; asla
 * eklenmez, asla silinmez.
 */
function restoreSourceCapitalization(cleaned: string, source: string): string {
  if (!cleaned) return cleaned;
  const sourceWords = source.split(/\s+/u).filter(Boolean);
  const upperCount = (value: string) =>
    (value.match(/\p{Lu}/gu) ?? []).length;
  return cleaned
    .split(" ")
    .map((word) => {
      const lower = word.toLocaleLowerCase("tr-TR");
      const match = sourceWords.find(
        (candidate) => candidate.toLocaleLowerCase("tr-TR") === lower,
      );
      if (!match || match === word) return word;
      return upperCount(match) > upperCount(word) ? match : word;
    })
    .join(" ");
}

function deriveShortTitleFromRawText(rawText: string): string | undefined {
  const cleaned = toRequestTitle(rawText);

  if (cleaned.length < 3) return undefined;

  const words = cleaned.split(" ").filter(Boolean).slice(0, 6);
  if (words.length === 0) return undefined;

  // Reject leftover conversational debris ("Ben ne …")
  if (
    words.some((word) =>
      /^(ben|biliyo|biliyosun|musun|baba|abi|kral|lan|şey)$/i.test(word),
    )
  ) {
    return undefined;
  }

  return capitalizeTurkish(words.join(" "));
}

function collectDetailLines(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();

  const city = normalizeCityDisplay(
    input.commonDraft?.city?.trim() ||
      input.city?.trim() ||
      values.city?.trim(),
  );

  if (city) {
    const label =
      input.categoryId === "real-estate" ? "Konum" : "Şehir / Teslimat yeri";
    lines.push(`• ${label}: ${city}`);
    seen.add(normalizeKey(label));
    seen.add(normalizeKey("Şehir / İlçe"));
    seen.add(normalizeKey("Konum / Adres"));
  }

  if (input.categoryId === "services") {
    const scope = input.rawText.match(DESIGN_SCOPE)?.[1];
    if (scope) {
      lines.push("• Kapsam: " + scope);
      seen.add(normalizeKey("Kapsam"));
    }
  }

  if (input.categoryId === "furniture") {
    const purpose = extractFurniturePurpose(input.rawText, values);
    if (purpose) {
      lines.push(`• Kullanım amacı: ${capitalizeTurkish(purpose)}`);
      seen.add(normalizeKey("Kullanım amacı"));
    }
  }

  for (const field of input.fields ?? []) {
    const value =
      field.key === "modelYear"
        ? formatModelYearPreference(values)
        : values[field.key]?.trim();
    if (!value) continue;

    if (
      input.categoryId === "real-estate" &&
      field.key === "location" &&
      isRedundantLocation(value, city)
    ) {
      continue;
    }

    const normalizedLabel = normalizeKey(field.label);
    if (seen.has(normalizedLabel)) continue;

    lines.push(
      `• ${field.label}: ${softCorrectValue(field.key, value, input.categoryId, field.options)}`,
    );
    seen.add(normalizedLabel);
  }

  for (const field of input.commonFields ?? []) {
    if (field.key === "title" || field.key === "city") continue;

    const value = input.commonDraft?.[field.key as keyof CommonDraft]?.trim();
    if (!value) continue;

    const normalizedLabel = normalizeKey(field.label);
    if (seen.has(normalizedLabel)) continue;

    lines.push(`• ${field.label}: ${value}`);
    seen.add(normalizedLabel);
  }

  for (const answer of input.answerLines ?? []) {
    const label = answer.label.trim();
    const value = answer.value.trim();
    if (!label || !value) continue;
    const normalizedLabel = normalizeKey(label);
    if (seen.has(normalizedLabel)) continue;
    lines.push(`• ${label}: ${value}`);
    seen.add(normalizedLabel);
  }

  if (
    input.categoryId !== "real-estate" &&
    input.quantity &&
    /* Büyük küçük harfe bakmaz: "Satın alma miktarı ve birimi" satırı varken "Miktar" ikinci kez
       yazılıyordu (2026-12-05, canlı denemede görüldü: "1000 adet" açıklamada iki kez). */
    !lines.some((line) => /miktar/iu.test(line))
  ) {
    lines.push(
      `• Miktar: ${input.quantity}${input.unit ? ` ${input.unit}` : ""}`,
    );
  }

  if (
    input.deliveryDays &&
    !lines.some((line) => line.toLowerCase().includes("teslim"))
  ) {
    const label =
      input.categoryId === "technology" && values.needType !== "hardware"
        ? "Proje süresi"
        : "Teslim süresi";
    lines.push(`• ${label}: ${input.deliveryDays} gün`);
  }

  if (
    input.budget &&
    !lines.some((line) => line.toLocaleLowerCase("tr-TR").includes("bütçe"))
  ) {
    const formatted = new Intl.NumberFormat("tr-TR", {
      style: "currency",
      currency: "TRY",
      maximumFractionDigits: 0,
    }).format(input.budget);
    lines.push(`• Bütçe: ${formatted}`);
  }

  return lines;
}

/*
  YIL ALANI YALNIZ YIL TAŞIR (canlı sitede ölçüldü 2026-11-30). Model yılı
  sorusuna "Henüz bilmiyorum" diyen kişinin talep başlığı "Henüz bilmiyorum
  Mercedes C200" oluyordu: cevap etiketi dinamik alana yazılıyor ve bu
  biçimleyici onu yıl sanıyordu. "Fark etmez" ve "Esnek" de aynı yoldan
  girebiliyordu. İçinde dört haneli bir yıl olmayan değer yıl tercihi
  değildir; başlığa, açılış cümlesine ve yıl satırına girmez. Cevabın
  kendisi kartta kendi satırında görünmeye devam eder.
*/
function yearLikeValue(value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  return /(?:^|\D)(?:19|20)\d{2}(?:\D|$)/u.test(trimmed) ? trimmed : "";
}

function formatModelYearPreference(
  values: Record<string, string | undefined>,
): string | undefined {
  const yearMin = yearLikeValue(values.yearMin);
  if (yearMin) return `${yearMin} ve üzeri`;
  const yearMax = yearLikeValue(values.yearMax);
  if (yearMax) return `${yearMax} ve altı`;
  return yearLikeValue(values.modelYear) || undefined;
}

function resolveTitleQuantity(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string | undefined {
  const draftQty = input.commonDraft?.quantity?.trim();
  if (draftQty) return draftQty;
  if (input.quantity) {
    return `${input.quantity} ${input.unit || "adet"}`;
  }
  return values.quantity?.trim() || undefined;
}

function mergeFieldValues(input: ComposeRequestTextInput): Record<string, string> {
  const values: Record<string, string> = {};

  for (const [key, value] of Object.entries(input.attributes ?? {})) {
    if (value !== undefined && value !== null && String(value).trim()) {
      values[key] = String(value).trim();
    }
  }

  for (const [key, value] of Object.entries(input.fieldValues ?? {})) {
    if (value?.trim()) {
      values[key] = value.trim();
    }
  }

  return values;
}

function resolveCity(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string | undefined {
  return normalizeCityDisplay(
    input.commonDraft?.city?.trim() ||
      input.city?.trim() ||
      values.city?.trim(),
  );
}

function formatQuantityPhrase(
  input: ComposeRequestTextInput,
  values: Record<string, string>,
): string | undefined {
  const draftQty = input.commonDraft?.quantity?.trim();
  if (draftQty) return draftQty;

  if (input.quantity) {
    return `${input.quantity} ${input.unit || "adet"}`;
  }

  const rawQty = values.quantity?.trim();
  return rawQty || undefined;
}

function extractFurniturePurpose(
  rawText: string,
  values: Record<string, string>,
): string | undefined {
  const normalized = rawText.toLocaleLowerCase("tr-TR");

  if (
    normalized.includes("makam odası") ||
    normalized.includes("makam odasi") ||
    normalized.includes("makam")
  ) {
    return "makam odası";
  }
  if (
    normalized.includes("toplantı odası") ||
    normalized.includes("toplantı odasi")
  ) {
    return "toplantı odası";
  }
  if (normalized.includes("yönetici odası") || normalized.includes("yonetici odasi")) {
    return "yönetici odası";
  }
  if (normalized.includes("resepsiyon")) {
    return "resepsiyon";
  }

  const usage = values.usageArea?.trim();
  if (usage && usage !== "Diğer" && usage !== "Ofis") {
    return lowerTurkish(usage);
  }

  return undefined;
}

function inferFurnitureTypeLabel(rawText: string): string | undefined {
  const normalized = rawText.toLocaleLowerCase("tr-TR");

  if (
    normalized.includes("masa takımı") ||
    normalized.includes("masa takimi") ||
    normalized.includes("makam") ||
    normalized.includes("yönetici masa") ||
    normalized.includes("yonetici masa")
  ) {
    return "Makam / yönetici masa takımı";
  }
  if (
    normalized.includes("toplantı masası") ||
    normalized.includes("toplantı masasi")
  ) {
    return "Toplantı masası";
  }
  if (
    normalized.includes("ofis sandalyesi") ||
    (normalized.includes("sandalye") && normalized.includes("ofis"))
  ) {
    return "Ofis sandalyesi";
  }
  if (normalized.includes("sandalye")) return "Ofis sandalyesi";
  if (
    normalized.includes("çalışma masası") ||
    normalized.includes("calisma masasi") ||
    normalized.includes("ofis masası") ||
    normalized.includes("ofis masasi") ||
    normalized.includes("masa")
  ) {
    return "Çalışma / ofis masası";
  }
  if (normalized.includes("koltuk")) return "Koltuk grubu";
  if (normalized.includes("dolap")) return "Dolap / raf";

  return undefined;
}

function inferPrintingProductLabel(rawText: string): string | undefined {
  const normalized = rawText.toLocaleLowerCase("tr-TR");

  const products: Array<[string, string]> = [
    ["kart vizit", "Kartvizit"],
    ["kartvizit", "Kartvizit"],
    ["kraft kutu", "Kraft kutu"],
    ["oluklu kutu", "Oluklu kutu"],
    ["cepli dosya", "Cepli dosya"],
    ["roll up", "Roll-up"],
    ["broşür", "Broşür"],
    ["brosur", "Broşür"],
    ["flyer", "Flyer"],
    ["afiş", "Afiş"],
    ["afis", "Afiş"],
    ["katalog", "Katalog"],
    ["davetiye", "Davetiye"],
    ["sticker", "Sticker"],
    ["etiket", "Etiket"],
    ["ambalaj", "Ambalaj"],
    ["branda", "Branda"],
    ["tabela", "Tabela"],
    ["magnet", "Magnet"],
    ["mıknatıs", "Magnet"],
    ["miknatis", "Magnet"],
    ["antetli", "Antetli kağıt"],
    ["zarf", "Zarf"],
    ["poşet", "Poşet"],
    ["poset", "Poşet"],
    ["kutu", "Kutu"],
  ];

  for (const [needle, label] of products) {
    if (normalized.includes(needle)) return label;
  }

  return undefined;
}

function softCorrectValue(
  key: string,
  value: string,
  categoryId?: string,
  options?: DynamicField["options"],
): string {
  if (key === "city" || key === "location") {
    return normalizeCityDisplay(value) || value;
  }
  return resolveFieldOptionLabel({
    value,
    fieldKey: key,
    categoryId,
    options,
  });
}

function normalizeCityDisplay(city?: string): string | undefined {
  if (!city) return undefined;

  const parts = city
    .split(/\s*\/\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const known = KNOWN_CITIES.find(
        (item) =>
          item.toLocaleLowerCase("tr-TR") === part.toLocaleLowerCase("tr-TR"),
      );
      return known || capitalizeTurkish(part);
    });

  return parts.join(" / ");
}

function extractDistrictFromCity(city?: string): string | undefined {
  if (!city) return undefined;

  const parts = city.split(" / ").map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : undefined;
}

function isRedundantLocation(location: string, city?: string): boolean {
  if (!location || !city) return false;

  const normalizedLocation = location.toLocaleLowerCase("tr-TR");
  const normalizedCity = city.toLocaleLowerCase("tr-TR");

  return normalizedCity.includes(normalizedLocation);
}

function formatDistrict(district: string): string {
  return capitalizeTurkish(district.trim());
}

function capitalizeTurkish(text: string): string {
  if (!text) return text;
  return text.charAt(0).toLocaleUpperCase("tr-TR") + text.slice(1);
}

function lowerTurkish(text: string): string {
  return text.toLocaleLowerCase("tr-TR");
}

function normalizeKey(value: string): string {
  return value.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
}
