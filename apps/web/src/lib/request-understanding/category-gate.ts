/**
 * KATEGORİ KAPISI — talebin kategori kararının tek yetkilisi (2026-09-20).
 *
 * Bu fonksiyon understand-request.ts içinden TAŞINDI, yeniden yazılmadı;
 * karar mantığının tek satırı değişmedi (git geçmişi taşımayı gösterir).
 * Taşımanın sebebi mimaridir: karar katmanı (request-decisions) bu mantığı
 * bir sözleşmenin arkasına sarmak zorundadır ve understand-request'in içinde
 * kaldığı sürece bunu döngüsüz import edemez (understand-request karar
 * sağlayıcısını import eder; sağlayıcı da bu mantığı import eder).
 *
 * Buradaki öncelik sözleşmesi ve kurucu kararların tamamı yerinde durur:
 * ev-destek hizmeti önce, sahipli araç + arıza dili otomotiv, lastik ailesi
 * routing kanıtı, parça uyumluluk alanı, kanonik en-uzun eşleşme, ürün
 * kategorisinde servis niyeti yönlendirmesi, zayıf services bastırması.
 */
import type { RequestIntent, UnderstandingDecision } from "./types";
import {
  CATEGORY_DECISION,
  decisionStatus,
} from "./confidence-config";
import { readNamedTradeProduct } from "./named-trade-product";
import { foldTr } from "./tr-fold";
import { markOutOfTaxonomy } from "@/lib/request-decisions/out-of-taxonomy";
import { BABY_BRANDS, FURNITURE_BRANDS } from "@/lib/ai/parser/brand-catalog";
import { hasBicycleWheelSize, readTireRequestContext } from "./tire-request-context";
import { clamp01 } from "@/lib/request-understanding/provenance";
import { detectCategoryResult } from "@/lib/ai/parser/category";
import { CLAIM_TAIL, findCanonicalCategoryClaim, withoutListingWords, withoutPlaceAndBudget, withoutRetailBrands } from "@/lib/taxonomy/phrase-classification";
import { categoryOwnsServiceLeaves } from "@/lib/taxonomy";
import {
  SERVICE_LEMMAS,
} from "@/lib/request-understanding/requested-item-role";
import {
  resolveRelationDomain,
  splitCompatibilityPhrase,
  readRequestedTarget,
  classifyRequestedRelationTarget,
} from "@/lib/request-understanding/part-relation";

/**
 * Lastik/jant/servis sinyali — tek yetkili tire-request-context'tir; burada
 * yalnız kategori kapısının okuduğu dar görünüm vardır. understand-request
 * de aynı görünümü buradan import eder (ikinci tanım yok).
 */
export function lastikWheelOrServiceSignal(text: string): boolean {
  return readTireRequestContext(text)?.isTireRequest ?? false;
}

/**
 * DAYANAK BURADA DENETLENMEZ — VE BU BİR ÖLÇÜM SONUCUDUR (2026-09-25).
 *
 * İlk tasarımda bu kapı her token-skorlayıcı kararını bir "dayanak" ölçütünden
 * geçiriyordu: kanıt aranan şeyin adına bağlanamıyorsa karar kesinleşmiyordu.
 * Ölçüldü ve REDDEDİLDİ: 1077 vakalık adversarial korpusun kategori doğruluğu
 * %100'den %85,5'e düştü, 32 taban cümle bozuldu ("Logo muhasebe programı" →
 * technology, "Matematik özel ders" → services, "Düğün fotoğrafçısı" →
 * services). Korpus bu deponun mevcut YETKİSİDİR ve kurucunun kararlarını
 * taşır; onunla çelişen bir ölçüt yeni bir kural değil, bir regresyondur.
 *
 * Dayanak ölçümü kaldırılmadı, YERİ değişti: kategori kararı boş kaldığında
 * "ölçemedim" ile "ölçtüm, yok" ayrımı `understand-request` sonunda TEK yerde
 * yapılır (bkz. `category-membership-proof` → `hasNoCategoryMembership`).
 * Orada karar DEĞİŞTİRİLMEZ, yalnız işaretlenir; hiçbir talebin kategorisi
 * bu yüzden kaybolamaz.
 */

/**
 * İddianın dışında kalan sözcükler. Aynı kategoride başka bir kanonik adın
 * parçası olan sözcük de dışarıda sayılmaz: "cnc torna tezgahı" cümlesinde
 * iddia "cnc torna"dır ve kalan "tezgahı", yine Makine'nin "torna tezgahı"
 * adının parçasıdır.
 */
function outsideOfClaim(rawInput: string, phrase: string, categoryId: string): string {
  const all = rawInput.toLocaleLowerCase("tr-TR").split(/\s+/u).filter(Boolean);
  const claimWords = phrase.toLocaleLowerCase("tr-TR").split(/\s+/u).filter(Boolean);
  let start = -1;
  for (let i = 0; i + claimWords.length <= all.length; i += 1) {
    if (claimWords.every((word, k) => all[i + k] === word)) { start = i; break; }
  }
  if (start < 0) return rawInput.toLocaleLowerCase("tr-TR").replace(phrase.toLocaleLowerCase("tr-TR"), " ").trim();
  const inClaim = (i: number) => i >= start && i < start + claimWords.length;
  const sameCategoryPair = (a: number, b: number) => {
    if (a < 0 || b >= all.length) return false;
    const pair = findCanonicalCategoryClaim(`${all[a]} ${all[b]}`);
    return pair?.kind === "unique" && pair.categoryId === categoryId && pair.span === 2;
  };
  return all
    .filter((_, i) => !inClaim(i) && !sameCategoryPair(i - 1, i) && !sameCategoryPair(i, i + 1))
    .join(" ");
}

/**
 * KONUT TALEBİ EMLAKTIR (kurucu, 2026-12-02: "kiralık ev yazınca emin olalım,
 * mantıken emlak zaten"). Canlı sitede "kiralık ev", "satılık köy evi",
 * "öğrenci evi", "yazlık arıyorum" ve "kiralık oda" kategori soruyordu: "ev"
 * tek başına başka ailelerde de geçtiği için skorlayıcıda anahtar değil,
 * yazlık, apart, oda ve köy evi taksonomide ad değil.
 *
 * Kural dar tutulur: cümleden ilan durumu, yer, bütçe, oda düzeni, metrekare,
 * niteleme ("eşyalı", "deniz manzaralı", "denize sıfır") ve talep fiili
 * çıkarıldıktan sonra GERİYE YALNIZ bir konut adı kalmalıdır. "kuş evi",
 * "yazlık lastik", "ev tekstili" ya da "ev arkadaşı" bu yüzden emlak olmaz.
 * Oda, kat ve bina tek başına konut değildir; ancak ilan durumu yazıldıysa
 * ("kiralık oda") emlaktır.
 */
const DWELLING = new Set([
  "ev", "daire", "villa", "yazlık", "apart", "apart daire", "rezidans", "residence", "konut",
  "köy evi", "bağ evi", "dağ evi", "öğrenci evi", "çiftlik evi", "müstakil", "müstakil ev",
  "dubleks", "tripleks", "dubleks daire", "stüdyo daire", "bahçe katı", "çatı katı", "yalı", "köşk", "konak",
]);
const DWELLING_WITH_LISTING = new Set(["oda", "kat", "bina", "çiftlik", "stüdyo"]);
/* Niteleme yalnız bu kökler için düşer; genel "-lı/-li" kuralı "ev tekstili" gibi tamlamaları da yutardı. */
const DWELLING_QUALIFIER =
  /^(?:eşya|bahçe|havuz|asansör|otopark|balkon|doğalgaz|kombi|güvenlik|teras|şömine|klima|jakuzi|manzara|merkez|site|metro|garaj|bodrum)(?:l[ıiuü]|s[ıiuü]z)$/u;
const DWELLING_FILLER = new Set([
  "uygun", "acil", "temiz", "geniş", "ucuz", "lüks", "yeni", "full", "aylık", "günlük", "haftalık",
  "yıllık", "sezonluk", "öğrenciye", "aileye", "bekara", "site", "içinde", "içi", "ve", "bir",
]);

export function readDwellingRequest(rawInput: string): boolean {
  const text = rawInput
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N}+\s'’]/gu, " ")
    .replace(/(?<![\p{L}])\p{L}+\s+manzaral[ıi](?![\p{L}])/gu, " ")
    .replace(/(?<![\p{L}])\p{L}+(?:a|e|ya|ye)\s+(?:s[ıi]f[ıi]r|yak[ıi]n)(?![\p{L}])/gu, " ")
    .replace(/\d+\s*\+\s*\d+/gu, " ")
    .replace(/\d+\s*(?:m2|m²|metrekare)(?![\p{L}])/gu, " ");
  const parts = text.split(/\s+/u).filter(Boolean);
  const listed = withoutListingWords(parts).length < parts.length;
  const core = withoutListingWords(withoutPlaceAndBudget(parts, rawInput))
    .filter((word) => !CLAIM_TAIL.has(word) && !DWELLING_FILLER.has(word))
    .filter((word) => !DWELLING_QUALIFIER.test(word));
  const phrase = core.join(" ");
  return DWELLING.has(phrase) || (listed && DWELLING_WITH_LISTING.has(phrase));
}

/**
 * SKORLAYICIDA DA ADI YAZILMIŞ ÜRÜN BELİRLER, MARKA DEĞİL (2026-12-04, ölçüldü).
 *
 * Kanonik iddia markayı ürünün adı saymaz (`findCanonicalCategoryClaim`). Ürünün
 * kategorisi tek sahipli bir yapraktan değil skorlayıcıdan geliyorsa aynı kusur
 * burada sürüyordu: "kahve makinesi" beyaz eşyaya giderken "sony kahve
 * makinesi" teknolojiye, "yemek takımı" ev ve mutfağa giderken "arçelik yemek
 * takımı" beyaz eşyaya gidiyordu, çünkü marka adları da kategori oyu verir.
 *
 * Cümle perakende markası çıkarılınca da bir ürün kökü gösteriyorsa
 * skorlayıcının kararı odur; emin değilse emin olmadan gösterir ("samsung
 * ssd" de "ssd" gibi teknolojiye, onay isteyerek gider). Marka yalnız ürün adı
 * kategori göstermediğinde belirler ("samsung 55", "bosch"). Hizmet kökü
 * dışarıda tutulur ki hizmet cümlelerinde eski davranış aynen kalsın; denenen
 * 37 hizmet cümlesinde bu sınır fark üretmedi, yani ölçülmüş bir gereklilik
 * değil ihtiyat sınırıdır.
 */
/** Perakende markalarının sattığı kökler; markanın katalog alanı bu köklerdeyse ürün kararını geri alamaz. */
export const RETAIL_ROOTS = new Set(["appliances", "home-kitchen", "technology", "baby", "furniture"]);

function detectedByNamedProduct(rawInput: string): ReturnType<typeof detectCategoryResult> {
  const withBrand = detectCategoryResult(rawInput);
  const parts = rawInput.trim().split(/\s+/u).filter(Boolean);
  const unbranded = withoutRetailBrands(parts);
  if (unbranded.length === parts.length) return withBrand;
  const byProduct = detectCategoryResult(unbranded.join(" "));
  return byProduct.score > 0 && byProduct.categoryId !== "services" && byProduct.categoryId !== withBrand.categoryId
    ? byProduct
    : withBrand;
}

/**
 * KARAR ÜRÜNÜN ADINDAN MI GELİYOR? Kapı bunu kendisi işaretler (2026-12-04).
 *
 * Cümlede perakende markası varsa karar marka çıkarılmış cümleyle bir kez daha
 * alınır; aynı kök çıkıyorsa karar markadan değil ürünün adından gelmiştir ve
 * kanıta bu iz eklenir. Beyin bu izi okur: markanın katalog alanı ürünün
 * adından gelen kararı geri alamaz ("arçelik yemek takımı"), ama ürün adı kök
 * göstermiyorsa eskisi gibi düzeltir ("corsair kamera" cümlesinde karar marka
 * ile aynı adı taşıyan araç modelinden gelir). Netleştirme isteyen ad karar
 * üretmediği için ("davlumbaz") orada skorlayıcının gösterdiği kök sayılır.
 * Karşılaştırma kapının içinde yapılır ki beyindeki karar çağrısı sayısı
 * değişmesin (bkz. verify-decision-layer-boundary-v1).
 */
export const NAMED_PRODUCT_EVIDENCE = "named-product";

// Katalog ipucu, özellikle belirsiz bırakılan bir ürünü tek başına kesinleştiremez.
export const MISSING_PRODUCT_CONTEXT = "missing-product-context";

/**
 * MARKA, KAPSAM DIŞI ÜRÜNE KÖK VERMEZ (2026-12-05, taramada ölçüldü).
 *
 * Kurucu kararı (fresh-holdout ve qa/open-set A kümesi): aydınlatma, ev
 * tekstili ve dekorasyon 11 kökün dışındadır ve bunlara kök iddia etmek "en
 * tehlikeli hata sınıfı"dır. "ampul arıyorum" kök almıyordu ama "philips
 * ampul" Beyaz Eşya'ya, "osram ampul" Ev ve Mutfak'a, "samsung perde" Beyaz
 * Eşya'ya EMİN gidiyordu: karar ürünün adından değil, yalnız markadan
 * geliyordu. Tarama: kapsam dışı 15 ad × 12 marka, ölçümler commit gövdesinde.
 *
 * Kural dar tutuldu: marka çıkarılınca ürün adı hiçbir kök göstermiyorsa VE
 * ad aşağıdaki listedeyse karar "taksonomi dışı" olur. Ürün adı kök
 * gösteriyorsa ("bebek nevresimi", "dikiz aynası", "masa lambası") bu kural
 * hiç çalışmaz. Liste ELLE SEÇİLMİŞTİR (curated): kurucunun kapsam dışı
 * dediği alanların gündelik adları; bilinmeyen bir sözcük ("philips sonicare")
 * listede olmadığı için markanın kökünü korur.
 */
export const OUT_OF_SCOPE_PRODUCT_EVIDENCE = "out-of-scope-product";

const OUT_OF_SCOPE_PRODUCT_NOUNS = [
  /* aydınlatma */ "ampul", "lamba", "aplik", "lambader", "abajur", "avize", "spot lamba",
  /* ev tekstili */ "nevresim", "nevresim takimi", "yorgan", "yastik", "yastigi", "battaniye", "havlu", "bornoz", "perde", "hali", "carsaf", "pike", "kirlent",
  /* dekorasyon ve ev düzeni */ "ayna", "saksi", "tablo", "mum", "duvar saati", "cop kovasi", "camasir sepeti",
];

const OUT_OF_SCOPE_PRODUCT_RE = new RegExp(
  `(?:^|[^a-z0-9])(?:${OUT_OF_SCOPE_PRODUCT_NOUNS.map((noun) => noun.replace(/ /g, "\\s+")).join("|")})(?:lar|ler)?(?:i|u|si|su|in|un|sin|sun)?(?![a-z0-9])`,
  "u",
);

export function namesOutOfScopeProduct(text: string): boolean {
  return OUT_OF_SCOPE_PRODUCT_RE.test(foldTr(text));
}

export function gateCategory(
  rawInput: string,
  intent: RequestIntent,
): UnderstandingDecision<string> {
  const decision = gateCategoryCore(rawInput, intent);
  if (decision.value === "services") return decision;
  if (brandOnOutOfScopeProduct(rawInput, intent)) {
    return markOutOfTaxonomy(decision.confidence, [OUT_OF_SCOPE_PRODUCT_EVIDENCE, `brand-root-withheld=${decision.value ?? "-"}`]);
  }
  if (!decision.value) return decision;
  const parts = rawInput.trim().split(/\s+/u).filter(Boolean);
  const unbranded = withoutRetailBrands(parts);
  if (unbranded.length === parts.length) return decision;
  const brandless = unbranded.join(" ");
  let byName = gateCategoryCore(brandless, intent).value ?? null;
  if (!byName) {
    const scored = detectCategoryResult(brandless);
    byName = scored.score > 0 && scored.categoryId !== "services" ? scored.categoryId : null;
  }
  return byName === decision.value
    ? { ...decision, evidence: [...(decision.evidence ?? []), NAMED_PRODUCT_EVIDENCE] }
    : decision;
}

/** Mobilya ve bebek markaları da kapsam dışı ürüne kök vermez ("ikea avize"); bu yüzden burada onlar da çıkarılır. */
const FURNITURE_AND_BABY_ALIASES: readonly string[][] = [...FURNITURE_BRANDS, ...BABY_BRANDS]
  .flatMap((brand) => brand.aliases)
  .map((alias) => alias.toLocaleLowerCase("tr-TR").trim().split(/\s+/u))
  .filter((words) => words.length > 0 && words[0] !== "")
  .sort((a, b) => b.length - a.length);

function brandOnOutOfScopeProduct(rawInput: string, intent: RequestIntent): boolean {
  if (!namesOutOfScopeProduct(rawInput)) return false;
  const parts = rawInput.trim().split(/\s+/u).filter(Boolean);
  const retailFree = withoutRetailBrands(parts);
  const lower = retailFree.map((part) => part.toLocaleLowerCase("tr-TR").replace(/[.,;:!?]+$/u, "").replace(/['’]\p{L}+$/u, ""));
  const drop = new Set<number>();
  for (let i = 0; i < lower.length; i += 1) {
    const alias = FURNITURE_AND_BABY_ALIASES.find((words) => words.every((word, offset) => lower[i + offset] === word));
    if (alias) alias.forEach((_, offset) => drop.add(i + offset));
  }
  const kept = retailFree.filter((_, i) => !drop.has(i));
  if (kept.length === parts.length || kept.length === 0) return false;
  const brandless = kept.join(" ");
  if (!namesOutOfScopeProduct(brandless)) return false;
  if (gateCategoryCore(brandless, intent).value) return false;
  return detectCategoryResult(brandless).score === 0;
}

function gateCategoryCore(
  rawInput: string,
  intent: RequestIntent,
): UnderstandingDecision<string> {
  const foldedInput = foldTr(rawInput);
  const trade = readNamedTradeProduct(rawInput);
  if (trade) {
    if (!trade.categoryId) return markOutOfTaxonomy(0, [trade.family]);
    return { value: trade.categoryId, confidence: trade.inferred ? 0.8 : 0.95, status: "CONFIDENT", evidence: [trade.family] };
  }
  // Dar bağlamlar için önce talep fiilini, yeri ve bütçeyi ayır. Ürün
  // veya model belirtilmişse normal katalog kararı geçerli kalır.
  if (/\b(?:bosch|samsung|inverter|bisiklet|bisikleti|priz|otel|surucu)\b/u.test(foldedInput)) {
    const words = rawInput.toLocaleLowerCase("tr-TR").match(/[\p{L}\p{N}₺]+/gu) ?? [];
    const core = foldTr(withoutPlaceAndBudget(words, rawInput)
      .filter(w => !CLAIM_TAIL.has(w)).join(" "))
      .replace(/\b\d+ (?:adet|tane)\b/gu, " ").replace(/\s+/gu, " ").trim();
    if (/^(?:surucu (?:kursu(?: fiyatlari)?|kursuna kayit)|otel rezervasyon(?:u)?)$/u.test(core)) {
      return { value: "services", status: "CONFIDENT", confidence: 0.9, evidence: ["explicit-service-phrase", core] };
    }
    if (/^(?:bosch|samsung)(?: marka)?$/u.test(core) ||
        /^(?:(?:solar|gunes paneli|\d+\s*(?:v|volt|w|kw)) )?inverter$/u.test(core)) {
      return { value: null, status: "UNKNOWN", confidence: 0, evidence: [MISSING_PRODUCT_CONTEXT] };
    }
    if (/^(?:priz (?:ve )?anahtar|anahtar (?:ve )?priz)$/u.test(core)) {
      return { value: null, status: "UNKNOWN", confidence: 0, evidence: [MISSING_PRODUCT_CONTEXT, "electrical-accessories"] };
    }
    if (hasBicycleWheelSize(core) &&
        /^(?:[a-z]+ ){0,3}bisikleti?$/u.test(core.replace(/\b\d{2}\s*jant\b/u, "").trim())) {
      return /\bcocuk\b/u.test(core)
        ? { value: "baby", status: "TENTATIVE", confidence: 0.5, evidence: ["child-bicycle"] }
        : { value: null, status: "UNKNOWN", confidence: 0, evidence: [MISSING_PRODUCT_CONTEXT, "bicycle"] };
    }
  }
  const explicitHomeSupport = /ev\s+(?:de\s+)?yardimcisi|ev\s+(?:de\s+)?hizmetli|ev\s+isleri\s+yardimcisi|(?:yasli|hasta)\s+bak(?:im|ici)/.test(
    foldedInput,
  );
  const ambiguousHelper = /(?:^|\s)yardimci\s+ariyorum(?:\s|$)/.test(
    foldedInput,
  );

  // "Ev" is also an Emlak keyword. Explicit human-support phrases must
  // enter Hizmetler before the generic category scorer sees that token.
  if (explicitHomeSupport) {
    return {
      value: "services",
      confidence: 0.98,
      status: "CONFIDENT",
      evidence: ["explicit-home-support-service"],
    };
  }
  // A bare "yardımcı arıyorum" is a clarification case, not a reason to
  // guess Emlak or another product root.
  if (ambiguousHelper) {
    return {
      value: "services",
      confidence: 0.55,
      status: "TENTATIVE",
      evidence: ["ambiguous-helper-service-clarification"],
    };
  }
  if (readDwellingRequest(rawInput)) {
    return {
      value: "real-estate",
      confidence: 0.95,
      status: "CONFIDENT",
      evidence: ["dwelling-request"],
    };
  }

  /**
   * SAHİPLİ ARAÇ + ARIZA/BAKIM DİLİ OTOMOTİV SERVİSİDİR (kurucu, 2026-09-12).
   *
   * Ölçüldü: "Aracım çalışmıyor arıza var" Hizmetler › Teknik Servis'e
   * gidiyordu. Skorlayıcı "aracım" iyelik biçimini araç kanıtı saymıyor
   * (anahtar kelime "araç"), "arıza" ise Hizmetler'e puan yazıyordu. Aracın
   * kendi servis akışı vardır (kurucu istisnası, 2026-08-23, ürün→hizmet
   * yönlendirmesi otomotivi zaten dışarıda tutar); iyelikli araç adı ile
   * servis/arıza dili aynı cümlede geçince talep otomotive gider, alt tür
   * intent-signals'ın SERVICE kararıyla "service" olur. Yalnız iyelik
   * biçimi aranır ("aracım", "arabamız", "otomobilimin"); yalın "araç"
   * eskisi gibi skorlayıcıya kalır ki "araç kiralama" gibi cümleler bu
   * kuralın dışında kalsın.
   */
  const ownedVehicle =
    /(?<![a-z])(?:arac|araba|otomobil|kamyon|kamyonet|minibus|motosiklet|motor|tir)(?:[iua])?m(?:iz)?(?:[iua]n?|d[ae]n?)?(?![a-z])/u.test(
      foldedInput,
    );
  const vehicleFaultOrService =
    /(?<![a-z])(?:calismiyor|bozuldu|bozuk|ariza|arizali|tamir|bakim|servis|onarim|muayene|ekspertiz|kaza|hasar|ses geliyor|isik yaniyor|yag degisimi|calismiyor)(?![a-z])/u.test(
      foldedInput,
    );
  if (ownedVehicle && vehicleFaultOrService) {
    return {
      value: "automotive",
      confidence: 0.9,
      status: "CONFIDENT",
      evidence: ["owned-vehicle-service"],
    };
  }

  const detected = detectedByNamedProduct(rawInput);
  const scoreConf = clamp01(detected.score / 6);

  /* Kamyon/araba gibi üst ürün adları lastik/jant tamlamasında alan kanıtını
     gölgeleyebilir. Lastik ailesi kendi başına otomotiv routing kanıtıdır;
     böylece "kamyon lastiği" de kategori dışı kalmaz. */
  const canonicalClaimBeforeTireRouting = findCanonicalCategoryClaim(rawInput);
  const tireContext = readTireRequestContext(rawInput);
  if (!canonicalClaimBeforeTireRouting && tireContext?.competingCategory) {
    return {
      value: tireContext.competingCategory,
      confidence: 0.85,
      status: "CONFIDENT",
      evidence: ["canonical-claim", `node=${tireContext.head?.id}`, "tire-modifier-only"],
    };
  }
  const tireSignalOwnsRouting =
    !canonicalClaimBeforeTireRouting ||
    canonicalClaimBeforeTireRouting.kind !== "unique" ||
    canonicalClaimBeforeTireRouting.categoryId === "automotive" ||
    (tireContext?.serviceType && canonicalClaimBeforeTireRouting.categoryId === "services");
  if (lastikWheelOrServiceSignal(rawInput) && tireSignalOwnsRouting) {
    return {
      value: "automotive",
      confidence: 0.88,
      status: "CONFIDENT",
      evidence: ["automotive-tire-or-wheel"],
    };
  }

  /**
   * PARÇA UYUMLULUK ALANI, GENEL PARÇA ALIAS'INDAN ÖNCE GELİR.
   *
   * "Torna tezgahı için yedek parça" gibi cümlelerde sağ hedef olan
   * "yedek parça" birden fazla katalog alanında bulunabilir. Sol taraftaki
   * doğrulanmış üst ürün alanı (burada machinery) daha güçlü kanıttır; aksi
   * halde genel "yedek parça" alias'ı Beyaz Eşya'ya kilitlenebilir.
   */
  const compatibility = splitCompatibilityPhrase(rawInput);
  if (compatibility) {
    const target = readRequestedTarget(compatibility.requested).value;
    const targetClaim = target ? findCanonicalCategoryClaim(target) : null;
    if (targetClaim?.kind === "unique" &&
      targetClaim.node.id.startsWith("tax:automotive:diger:diger-otomotiv:aksesuar:")) {
      return {
        value: targetClaim.categoryId, confidence: 0.85, status: "CONFIDENT",
        evidence: ["canonical-claim", `phrase=${targetClaim.phrase}`, `node=${targetClaim.node.id}`, "accessory-target"],
      };
    }
    const targetRole = classifyRequestedRelationTarget(compatibility.parent, compatibility.requested).role;
    if (targetRole === "COMPONENT_OR_ACCESSORY") {
      const relationDomain = resolveRelationDomain(rawInput);
      if (relationDomain?.categoryId) {
        return {
          value: relationDomain.categoryId,
          confidence: relationDomain.verified ? 0.92 : 0.62,
          status: relationDomain.verified ? "CONFIDENT" : "TENTATIVE",
          evidence: [relationDomain.code, `domainSpan=${relationDomain.span}`],
        };
      }
    }
  }

  /**
   * ÖNCELİK 1 — KANONİK EN-UZUN EŞLEŞME (2026-08-30).
   *
   * Ölçüldü: tam katalog matrisinde 804 kanonik yaprak adı taksonomide
   * çözülebildiği hâlde token skorlayıcı içlerindeki tek bir genel
   * kelimeye yenildi ("Klima gaz dolumu" → appliances, "Buz Makinesi" →
   * machinery). Metindeki en uzun tam kanonik yaprak/alias eşleşmesi ve
   * onun katalog sahibi artık token skorundan önce gelir; skorlayıcı
   * yalnız kanonik kanıt bulunamayınca çalışan fallback'tir. Çok sahipli
   * ifade tipli belirsizlik politikasından okunur; karar UYDURULMAZ.
   *
   * KURUCU İSTİSNASI KORUNUR (2026-08-23): ürün kategorisinde SERVİS
   * niyeti Hizmetler'e yönlenir (otomotiv hariç). Kanonik iddia bir
   * HİZMET yaprağına çözülüyorsa yönlendirmeye gerek yoktur — sahip
   * kategori hizmetin kanonik evidir; ürün yaprağına çözülüyorsa ve
   * niyet servisse mevcut yönlendirme aynen işler.
   */
  /**
   * "X için Y" cümlelerinde iddia ÜRETİLMEZ: uyumluluk ilişkisinin tek
   * yetkilisi part-relation zinciridir ve kategori kararını rol + bağlam
   * verir (öncelik sözleşmesinin 4. basamağı oradadır). Ölçülen
   * regresyonlar: "Klima için dış ünite fan motoru" iddia yüzünden
   * otomotive, "Renault Clio için bakım" bebek "Bakım" düğümüne
   * kayıyordu. Bağlaçsız düz metinde iddia tam yetkilidir.
   */
  const rawClaim = findCanonicalCategoryClaim(rawInput);
  const claimSpansConnective =
    rawClaim != null && /(?:^|[^\p{L}])i[cç]in(?:[^\p{L}]|$)/iu.test(rawClaim.phrase);
  const stableClaim =
    splitCompatibilityPhrase(rawInput) && !claimSpansConnective
      ? null
      : rawClaim;
  /* Baş addan çıkarılan iddia yalnız BOŞLUĞU doldurur: skorlayıcı cümle için herhangi bir kök
     gösteriyorsa karar eskisi gibi ona kalır. Ölçülen kusur kategorisiz kalan cümlelerdi; skorlayıcının
     zaten karar verdiği cümlelerde davranış değişmez ("65 inç 4k televizyon" emin kalır). */
  const headOverruled = stableClaim?.kind === "unique" && stableClaim.headOnly === true && detected.score > 0;
  const claim = headOverruled ? null : stableClaim;
  /**
   * Servis niyeti kanıtı, iddia edilen kanonik adın DIŞINDA aranır: "Video
   * Montaj Donanımı ... arıyorum" bir donanım satın alma talebidir; ürün
   * adının içindeki "montaj" sözcüğü servis niyeti sayılırsa kanonik ürün
   * Hizmetler'e sürülür (ölçüldü). Ad çıkarıldıktan sonra kalan metinde
   * servis dili varsa kurucu yönlendirmesi aynen işler.
   */
  /**
   * Hizmet dili tek yetkiliden türetilir (SERVICE_LEMMAS) — ikinci bir
   * fiil listesi tutulmaz. "yaptır" lemmalarda yoktur çünkü o bir niyet
   * fiilidir; burada niyet + lemma birlikte arandığı için eklenir.
   */
  const SERVICE_WORD_RE = new RegExp(
    [...SERVICE_LEMMAS, "yaptır", "yaptir", "arıza", "ariza"]
      /* Türkçe ünsüz yumuşaması: "temizlik" iyelikle "temizliği" olur. */
      .map((l) => l.replace(/k$/u, "[kğg]"))
      .join("|"),
    "i",
  );
  const textOutsideClaim = claim
    ? rawInput
        .toLocaleLowerCase("tr-TR")
        .replace(claim.phrase.toLocaleLowerCase("tr-TR"), " ")
    : rawInput;
  /* Niyet etiketi bu noktada henüz kaba olabilir; belirleyici olan, adın
     DIŞINDA gerçek servis dili bulunmasıdır ("web sitesi yaptırmak
     istiyorum" → yaptır dışarıda → kurucu yönlendirmesi işler). */
  const serviceIntentForClaim = SERVICE_WORD_RE.test(textOutsideClaim);
  if (claim?.kind === "unique") {
    const claimIsService = claim.node.nodeType === "SERVICE_TYPE";
    /**
     * Servis niyeti Hizmetler'e YÖNLENDİRMEZ, eğer iddia edilen kategori
     * hizmeti KENDİ kanonik taksonomisinde adlandırıyorsa (98+ Faz I,
     * 2026-09-01). Eski istisna ada özeldi ("automotive"); gerçek gerekçe
     * kategorinin SERVICE_TYPE yaprağı sahipliğidir ve artık kanonik
     * veriden türetilir. Ölçüldü: "Sunucu bakım hizmeti arıyorum" —
     * technology "Bakım / destek sözleşmesi" yaprağına sahipken talep
     * services'e kaçıyor, IT tedarikçileri onu hiç görmüyordu. Kombi
     * örneği değişmez: appliances hizmet yaprağı taşımaz, yönlendirme
     * kurucu kararıyla sürer.
     */
    const productServiceRedirect =
      serviceIntentForClaim &&
      !claimIsService &&
      !categoryOwnsServiceLeaves(claim.categoryId);
    if (!productServiceRedirect) {
      /**
       * KISMİ İDDİA + KARARSIZ SKORLAYICI = KESİN DEĞİL (2026-09-15).
       *
       * Ölçüldü: "Klima dış ünite fan motoru arıyorum" — "fan motoru"
       * yalnız otomotiv yaprağında var diye beş sözcüklük cümle otomotive
       * CONFIDENT bağlanıyor, beyaz eşya tedarikçisi talebi hiç görmüyordu.
       * ("Klima İÇİN dış ünite fan motoru" bağlaç yoluyla zaten
       * korunuyordu; bağlaçsız yazım korunmuyordu.) Yaprak adı cümlenin
       * yalnız bir PARÇASIYSA, token skorlayıcı emin DEĞİLSE ve
       * skorlayıcının kazananı ya da ikincisi BAŞKA bir kategoriyse karar
       * TENTATIVE'dir; iki aday da netleştirme kartına gider. Çekirdeği
       * tamamen kapsayan iddia ("Klima gaz dolumu", "Buz makinesi") ve
       * skorlayıcının zaten emin olduğu iddia değişmez.
       */
      const contestant =
        detected.categoryId !== claim.categoryId && detected.score > 0
          ? detected.categoryId
          : detected.runnerUpId &&
              detected.runnerUpId !== claim.categoryId &&
              detected.runnerUpScore > 0
            ? detected.runnerUpId
            : null;
      /* Rakip, iddianın DIŞINDAKİ sözcüklerden gelmelidir (canlı sitede görüldü, 2026-12-02):
         "torna tezgahı cnc" Makine'ye emin gitmiyordu, çünkü skorlayıcı "tezgah"ı mobilya
         sayıyordu; o sözcük iddianın kendisinin içindedir. İddia çıkarılınca kalan metin rakibi
         hâlâ gösteriyorsa çekişme sürer ("klima dış ünite fan motoru": kalan "klima" beyaz eşya). */
      const outside = contestant ? detectCategoryResult(outsideOfClaim(rawInput, claim.phrase, claim.categoryId)) : null;
      const contestFromOutside = Boolean(
        outside &&
          ((outside.categoryId === contestant && outside.score > 0) ||
            (outside.runnerUpId === contestant && outside.runnerUpScore > 0)),
      );
      if (!claim.coversCore && !detected.confident && contestant && contestFromOutside) {
        return {
          value: claim.categoryId,
          confidence: 0.5,
          status: "TENTATIVE",
          evidence: [
            "canonical-claim-partial",
            `phrase=${claim.phrase}`,
            `node=${claim.node.id}`,
            `span=${claim.span}`,
            `contested-by=${contestant}`,
          ],
          alternatives: [
            {
              value: contestant,
              confidence: 0.45,
              evidence: [`detector=${detected.categoryId}`, `score=${detected.score}`],
            },
          ],
        };
      }
      /* Baş addan çıkarılan iddia emin değildir: önündeki bilinmeyen sözcük anlamı değiştiriyor olabilir. */
      if (claim.headOnly) {
        return {
          value: claim.categoryId,
          confidence: 0.6,
          status: "TENTATIVE",
          evidence: ["canonical-claim-head", `phrase=${claim.phrase}`, `node=${claim.node.id}`, `span=${claim.span}`],
        };
      }
      return {
        value: claim.categoryId,
        confidence: Math.max(0.85, scoreConf),
        status: "CONFIDENT",
        evidence: [
          "canonical-claim",
          `phrase=${claim.phrase}`,
          `node=${claim.node.id}`,
          `span=${claim.span}`,
        ],
      };
    }
  } else if (claim?.kind === "ambiguous") {
    return {
      value: null,
      confidence: 0.4,
      status: "UNKNOWN",
      evidence: [
        "canonical-claim-ambiguous",
        `phrase=${claim.phrase}`,
        `allowed=${claim.categoryIds.join("|")}`,
      ],
      alternatives: claim.categoryIds.map((cid) => ({
        value: cid,
        confidence: 0.5,
        evidence: ["ambiguity-policy"],
      })),
    };
  }

  const alternatives =
    detected.runnerUpId && detected.runnerUpScore > 0
      ? [
          {
            value: detected.runnerUpId,
            confidence: clamp01(detected.runnerUpScore / 6),
            evidence: [`runnerUpScore=${detected.runnerUpScore}`],
          },
        ]
      : undefined;

  // Kurucu (2026-08-23): ürün kategorisinde SERVİS niyeti (kombi bakımı,
  // buzdolabı tamiri, web sitesi yaptırmak…) Hizmetler'e yönlenir.
  // Otomotiv hariç — aracın kendi servis akışı (arac-bakim) vardır.
  const PRODUCT_TO_SERVICE_CATEGORIES = new Set([
    "appliances",
    "technology",
    "home-kitchen",
    "furniture",
    "machinery",
    "baby",
  ]);
  // "yaptırmak" MANUFACTURE niyeti sayılır (kartvizit akışı) — bakım/tamir
  // bağlamında ise bu bir hizmet talebidir, üretim değil.
  const SERVICE_CONTEXT_RE =
    /bak[ıi]m|tamir|onar[ıi]m|montaj|kurulum|servis|ar[ıi]za/i;
  const serviceIntentDetected =
    intent === "SERVICE" ||
    (intent === "MANUFACTURE" && SERVICE_CONTEXT_RE.test(rawInput));
  if (
    serviceIntentDetected &&
    detected.categoryId &&
    PRODUCT_TO_SERVICE_CATEGORIES.has(detected.categoryId)
  ) {
    return {
      value: "services",
      confidence: Math.max(scoreConf, 0.75),
      status: "CONFIDENT",
      evidence: [
        `detector=${detected.categoryId}`,
        "service-intent-routes-to-services",
      ],
      alternatives: [
        {
          value: detected.categoryId,
          confidence: scoreConf,
          evidence: [`productCategory=${detected.categoryId}`],
        },
      ],
    };
  }

  // Ölçülü özel kesim kutu, ambalaj için ipucudur. Malzemeyi kullanıcı seçer.
  if (detected.score <= 0 && !serviceIntentDetected &&
      /\bozel kesim kutu\b/u.test(foldedInput) &&
      /\d+\s*[x×*]\s*\d+\s*[x×*]\s*\d+\s*(?:cm|mm)\b/iu.test(rawInput)) {
    return { value: "printing", confidence: 0.5, status: "TENTATIVE",
      evidence: ["dimensioned-custom-box"], alternatives };
  }

  // NO DEFAULT SERVICES: score 0 / unconfident services → UNKNOWN
  if (detected.score <= 0) {
    return {
      value: null,
      confidence: 0,
      status: "UNKNOWN",
      evidence: ["no category evidence"],
      alternatives,
    };
  }

  if (detected.categoryId === "services" && !detected.confident) {
    return {
      value: null,
      confidence: scoreConf,
      status: "UNKNOWN",
      evidence: [
        `detector=${detected.categoryId}`,
        `score=${detected.score}`,
        "unconfident-services-suppressed",
      ],
      alternatives,
    };
  }

  // Purchase/product intents should not inherit a confident SERVICE category from weak lexicon
  if (
    detected.categoryId === "services" &&
    (intent === "BUY" || intent === "SELL" || intent === "PART" || intent === "MANUFACTURE") &&
    detected.score < CATEGORY_DECISION.confidentMinScore + 2
  ) {
    return {
      value: detected.confident ? detected.categoryId : null,
      confidence: Math.min(scoreConf, 0.4),
      status: "TENTATIVE",
      evidence: [
        `detector=${detected.categoryId}`,
        `score=${detected.score}`,
        "intent-overrides-weak-services",
      ],
      alternatives,
    };
  }

  /**
   * TAMLAMANIN BAŞ İSMİ BAŞKA KÖKÜ GÖSTERİYORSA EMİN OLUNMAZ (kurucu,
   * 2026-12-01, canlı kart). "tv sehpası" Teknoloji'ye EMİN düşüyor, kartta
   * ürün "Televizyon" yazıyordu: sözcük puanı niteleyenden ("tv", 11 puan)
   * geliyor, baş isim ("sehpa", mobilya) bir puanla ikinci kalıyordu. Talep
   * mobilyacıya değil teknoloji satıcısına gider; bu sessiz bir kaçırmadır.
   *
   * Türkçede belirtisiz ad tamlamasının baş ismi sondadır ve iyelik eki
   * taşır: "tv sehpası" bir sehpadır. Kural dardır ve ölçülmüştür: iki ya da
   * üç sözcüklük öbek, son sözcük iyelik ekli, baş isim puana hiçbir şey
   * katmamış (o sözcük çıkınca kazanan ve puanı aynı), ve baş isim tek
   * başına BAŞKA bir ürün kökünü gösteriyor. O durumda karar baş ismin
   * köküne TENTATIVE düşer, kişiye sorulur; eski kazanan seçenek olarak
   * kalır. Hizmet baş isimleri ("tamiri", "montajı") bu kuralın dışındadır,
   * onların kendi yönlendirmesi var. 473 taze cümlede yalnız bu örnekte
   * ateşler; 63 doğru EMİN karar değişmez.
   */
  const headRoot = compoundHeadRoot(rawInput, detected);
  if (detected.confident && headRoot) {
    return {
      value: headRoot,
      confidence: 0.5,
      status: "TENTATIVE",
      evidence: [
        `detector=${detected.categoryId}`,
        `score=${detected.score}`,
        "compound-head-points-elsewhere",
        `headRoot=${headRoot}`,
      ],
      alternatives: [
        {
          value: detected.categoryId,
          confidence: scoreConf,
          evidence: ["modifier-keyword"],
        },
      ],
    };
  }

  // Detector found evidence (score > 0): never nullify value.
  // Weak scores stay TENTATIVE so filters follow the detected category.
  const status = decisionStatus(scoreConf, {
    detectorConfident: detected.confident,
  });
  const resolvedStatus =
    detected.confident && scoreConf >= CATEGORY_DECISION.tentativeBelow
      ? "CONFIDENT"
      : status === "UNKNOWN"
        ? "TENTATIVE"
        : status;

  return {
    value: detected.categoryId,
    confidence: Math.max(scoreConf, CATEGORY_DECISION.unknownBelow),
    status: resolvedStatus,
    evidence: [
      `detector=${detected.categoryId}`,
      `score=${detected.score}`,
      `confident=${detected.confident}`,
    ],
    alternatives,
  };
}

/** İstek kuyruğu; baş isim aranırken sondan atılır. */
const REQUEST_TAIL_WORDS = new Set([
  "arıyorum", "ariyorum", "lazım", "lazim", "istiyorum", "gerekiyor", "gerek", "bakıyorum", "bakiyorum",
]);

/**
 * İki ya da üç sözcüklük tamlamada, puana katkısı olmayan iyelik ekli baş
 * ismin tek başına gösterdiği kök; kural ateşlemiyorsa null.
 */
/**
 * İki ya da üç sözcüklük yalın tamlamanın iyelik ekli baş ismi ("tv sehpası"
 * için sehpası / sehpa); öbek böyle bir tamlama değilse null. Tek tanım:
 * kategori kararı da kart alanları da buraya sorar.
 */
export function readCompoundHead(
  rawInput: string,
): { words: string[]; head: string; lemma: string } | null {
  /* Yer ve bütçe tamlamanın parçası değildir: "tv sehpası istanbul 3000 tl" de "tv sehpası"dır
     (canlı sitede ölçüldü, 2026-12-02; bkz. withoutPlaceAndBudget). */
  const core = withoutPlaceAndBudget(rawInput.trim().split(/\s+/u).filter(Boolean), rawInput).join(" ");
  if (/[\d,;:/()]/u.test(core)) return null;
  const words = core.toLocaleLowerCase("tr-TR").split(/\s+/u).filter(Boolean);
  while (words.length && REQUEST_TAIL_WORDS.has(words[words.length - 1]!)) words.pop();
  if (words.length < 2 || words.length > 3) return null;
  const head = words[words.length - 1]!;
  const lemma = head.replace(/(?:s[ıiuü]|[ıiuü])$/u, "");
  if (lemma === head || lemma.length < 3) return null;
  return { words, head, lemma };
}

function compoundHeadRoot(
  rawInput: string,
  detected: { categoryId: string | null; score: number },
): string | null {
  if (!detected.categoryId) return null;
  const compound = readCompoundHead(rawInput);
  if (!compound) return null;
  const { words, head, lemma } = compound;
  const withoutHead = detectCategoryResult(words.slice(0, -1).join(" "));
  if (withoutHead.categoryId !== detected.categoryId || withoutHead.score < detected.score) return null;
  const claim = findCanonicalCategoryClaim(lemma);
  const alone = detectCategoryResult(head);
  const root =
    claim?.kind === "unique" ? claim.categoryId : alone.score > 0 ? alone.categoryId : null;
  if (!root || root === detected.categoryId || root === "services") return null;
  return root;
}

/**
 * Aynı soru, kart alanları için: sözlüğün bu öbekte bulduğu kök niteleyenden
 * geliyor ve baş isim başka bir kökü gösteriyorsa o kök; değilse null. Kişi
 * kökü elle seçmiş olsa da cevap değişmez, çünkü yalnız yazılana bakar.
 */
export function readCompoundHeadElsewhere(rawInput: string): string | null {
  return compoundHeadRoot(rawInput, detectCategoryResult(rawInput));
}
