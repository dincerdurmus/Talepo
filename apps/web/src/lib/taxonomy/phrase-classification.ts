/**
 * Kanonik taksonomiden türetilen İFADE SINIFLANDIRMASI (KB-12 / 1B).
 *
 * Bu modül yeni bir ürün sözlüğü KURMAZ. `data/taxonomy` altındaki 2151
 * düğümlük kanonik ağaç tek yetkilidir; buradaki işlevler yalnız o ağacı
 * `resolveTaxonomyAlias` üzerinden sorgular. Böylece taksonomiye eklenen her
 * yeni ürün, hiçbir liste güncellemesi gerekmeden bu katmanda da tanınır.
 *
 * Neden ayrı bir modül: aynı soruyu iki farklı katman soruyor —
 * `product-identity/identity-candidates.ts` ("bu ifade bir model mi, yoksa
 * ürün TÜRÜ mü?") ve `request-understanding/semantic-subject.ts` ("bağlacın
 * solunda gerçek bir üst ürün var mı?"). Kural iki yere kopyalanmasın diye
 * tek tanım burada durur ve türetildiği yetkinin (taxonomy) yanında yaşar.
 */
import { listTaxonomyAliasCandidates, resolveTaxonomyAlias } from "./registry";
import { findProvinceAndDistrictInText } from "@/lib/geo/turkey-districts";
import { APPLIANCE_BRANDS, HOME_KITCHEN_BRANDS, TECHNOLOGY_BRANDS } from "@/lib/ai/parser/brand-catalog";
import { maskBudgetPhrase } from "@/lib/ai/request-title-rules";
import type { TaxonomyNode, TaxonomyNodeType } from "./types";

/** Kanonik yetkinlik adları — bkz. KnowledgeCapability ve
 *  data/taxonomy-sources/part-bearing-capability.json. */
const PART_BEARING = "PART_BEARING";
const NOT_PART_BEARING = "NOT_PART_BEARING";

/**
 * ÜÇ DURUM — "kayıt yok" bir RET DEĞİLDİR (1D).
 *
 * `BEARING`  kanonik olarak bildirildi: parça taşır.
 * `EXCLUDED` kanonik olarak bildirilmiş RET (emlak varlığı, hizmet).
 * `UNKNOWN`  henüz kürasyon yapılmadı ya da adaylar çelişiyor. Talep bu
 *            durumda kesinleştirilmez ama REDDEDİLMEZ de; belirsizlik
 *            korunur ve gerekçesi kaydedilir.
 */
export type PartBearingVerdict = "BEARING" | "EXCLUDED" | "UNKNOWN";

/**
 * BÜTÜN ürün adlandıran düğüm türleri. Bir parça talebinin HEDEFİ bunlardan
 * biri olamaz: "televizyon" bir parça değil, ürünün kendisidir.
 */
const WHOLE_PRODUCT_TYPES: ReadonlySet<TaxonomyNodeType> = new Set([
  "CATEGORY",
  "SUBCATEGORY",
  "GROUP",
  "PRODUCT_TYPE",
  "COMMODITY_TYPE",
]);

/** Kelime sayısı — n-gram taraması için. */
function words(phrase: string): string[] {
  return phrase.trim().split(/\s+/).filter(Boolean);
}

/** İfadenin TAMAMI taksonomide hangi düğüm türüne çözülüyor? */
export function classifyTaxonomyPhrase(phrase: string): TaxonomyNode | null {
  const t = phrase?.trim();
  if (!t) return null;
  return resolveTaxonomyAlias(t)?.node ?? null;
}

/** İfadenin TAMAMI kanonik bir ürün TÜRÜ mü? ("fırın", "ankastre fırın") */
export function isCanonicalProductTypePhrase(phrase: string): boolean {
  return classifyTaxonomyPhrase(phrase)?.nodeType === "PRODUCT_TYPE";
}

/**
 * İfadenin TAMAMI bütün bir ürünü mü adlandırıyor?
 * PART_TYPE / SERVICE_TYPE / TECHNICAL_TYPE bilerek dışarıdadır: parça ve
 * hizmet adları burada "bütün ürün" sayılmaz.
 */
export function isCanonicalWholeProductPhrase(phrase: string): boolean {
  /**
   * BÜTÜN ADAYLAR DEĞERLENDİRİLİR — "en derin düğüm kazanır" YETMEZ (1G).
   *
   * `resolveTaxonomyAlias` tek kazanan seçer ve derinliğe göre sıralar. Aynı
   * ifade bir kategoride bütün ürün, başka kategoride parça olabilir:
   * "koltuk" mobilyada PRODUCT_TYPE (depth 3), otomotivde PART_TYPE (depth 5).
   * Derin olan kazandığı için koltuk "bütün ürün değil" sayılıyor ve
   * "Salon için koltuk arıyorum" parça talebine dönüşüyordu (ölçüldü).
   *
   * Herhangi bir kategoride güvenilir bir bütün ürün adayı varsa ifade bütün
   * ürün sayılır. Kural yön olarak KORUYUCUDUR: belirsizlik parça lehine
   * değil, bütün ürün lehine çözülür.
   */
  const { nodes } = listTaxonomyAliasCandidates(phrase);
  return nodes.some((n) => WHOLE_PRODUCT_TYPES.has(n.nodeType));
}

/**
 * İfadenin BÜTÜN kanonik adaylarının düğüm türleri — ham taksonomi olgusu.
 *
 * Burada rol YARGISI yoktur; yargıyı tek yetkili rol sınıflandırıcısı verir
 * (`request-understanding/requested-item-role.ts`). Bu ayrım bilerek yapıldı:
 * olgu taksonominin yanında, yargı istenen şeyin rolünü tanımlayan tek
 * modülde yaşar; ikisi ayrı yerde durunca ikinci bir rol otoritesi doğmaz.
 */
export function listCanonicalPhraseNodeTypes(
  phrase: string,
): TaxonomyNodeType[] {
  return listTaxonomyAliasCandidates(phrase).nodes.map((n) => n.nodeType);
}

/**
 * TEK BİR İFADE parça taşıyabilen bir ürünü mü adlandırıyor?
 *
 * Karar kanonik veriden okunur (`PART_BEARING`), koddaki bir kategori
 * listesinden değil. Belirsizlik yok sayılmaz; üç kademede çözülür:
 *
 *   1) Kanonik ad eşleşmesi varsa YALNIZ o adaylar dikkate alınır. Kanonik
 *      etiket ("Klima") bir kısaltmadan ("EV") güçlü kanıttır.
 *   2) Yalnız PRODUCT_TYPE adaylar sayılır: bütün bir ürünü adlandıran tek
 *      düğüm türü odur. Otomotiv "Klima" GRUBU bir parça grubudur, ürün değil.
 *   3) Kalan adaylar parça taşıyıcılığı konusunda ÇELİŞİYORSA karar
 *      verilmez. "ev" hem emlak "Daire"nin hem otomotiv "Elektrikli
 *      araç"ın alias'ıdır — biri taşır, diğeri taşımaz; bu ifade yüksek
 *      güvenli üst ürün kanıtı üretemez.
 *
 * Kısa alias'lar KÖRLEMESİNE yasaklanmaz: "TV" tek bir PRODUCT_TYPE'a
 * çözülür, çelişki yoktur ve çalışmaya devam eder.
 */
function partBearingVerdict(
  phrase: string,
): { verdict: PartBearingVerdict; node: TaxonomyNode | null } {
  const { nodes, canonical } = listTaxonomyAliasCandidates(phrase);
  if (!nodes.length) return { verdict: "UNKNOWN", node: null };
  const scoped = canonical
    ? nodes.filter((n) => foldSameCanonical(n, phrase))
    : nodes;
  const products = scoped.filter((n) => n.nodeType === "PRODUCT_TYPE");
  if (!products.length) return { verdict: "UNKNOWN", node: null };
  const bearing = products.filter((n) =>
    n.applicableCapabilities.includes(PART_BEARING),
  );
  if (bearing.length === products.length) {
    return { verdict: "BEARING", node: bearing[0] ?? null };
  }
  const excluded = products.filter((n) =>
    n.applicableCapabilities.includes(NOT_PART_BEARING),
  );
  if (excluded.length === products.length) {
    return { verdict: "EXCLUDED", node: excluded[0] ?? null };
  }
  // Adaylar çelişiyor ("ev" → emlak Daire ile otomotiv Elektrikli araç) ya da
  // hiç kürasyon yok. İkisi de KARAR DEĞİL, belirsizliktir.
  return { verdict: "UNKNOWN", node: null };
}

function foldSameCanonical(node: TaxonomyNode, phrase: string): boolean {
  return (
    node.canonicalName.trim().toLocaleLowerCase("tr-TR") ===
    phrase.trim().toLocaleLowerCase("tr-TR")
  );
}

/**
 * İFADENİN İÇİNDE parça taşıyabilen bir üst ürün geçiyor mu?
 *
 * En uzun n-gram önce denenir ki "bulaşık makinesi" bulunsun, "bulaşık"
 * değil. Marka adları taksonomide düğüm DEĞİLDİR; yalın bir marka ("Bosch")
 * ya da marka + rastgele kelime ("Bosch kampanya") burada kanıt üretemez.
 */
export function findPartBearingParentSpan(
  phrase: string,
): { node: TaxonomyNode; text: string } | null {
  const hit = readParentProductVerdict(phrase);
  return hit.verdict === "BEARING" && hit.node && hit.text
    ? { node: hit.node, text: hit.text }
    : null;
}

/**
 * İFADENİN İÇİNDEKİ üst ürün adayının ÜÇ DURUMLU okuması.
 *
 * En uzun n-gram önce denenir ki "bulaşık makinesi" bulunsun, "bulaşık"
 * değil. `BEARING` bulunursa hemen döner; yoksa bulunan en uzun `EXCLUDED`
 * span'i döner ("Ofis" → emlak varlığı, bildirilmiş ret). Hiçbiri yoksa
 * `UNKNOWN` — kürasyon yapılmamış demektir, "taşımaz" demek DEĞİLDİR.
 */
export function readParentProductVerdict(phrase: string): {
  verdict: PartBearingVerdict;
  node: TaxonomyNode | null;
  text: string | null;
} {
  const parts = words(phrase);
  if (!parts.length) return { verdict: "UNKNOWN", node: null, text: null };
  let excluded: { node: TaxonomyNode | null; text: string } | null = null;
  for (let size = parts.length; size >= 1; size--) {
    for (let start = 0; start + size <= parts.length; start++) {
      const text = parts.slice(start, start + size).join(" ");
      const hit = partBearingVerdict(text);
      if (hit.verdict === "BEARING") {
        return { verdict: "BEARING", node: hit.node, text };
      }
      if (hit.verdict === "EXCLUDED" && !excluded) {
        excluded = { node: hit.node, text };
      }
    }
  }
  return excluded
    ? { verdict: "EXCLUDED", node: excluded.node, text: excluded.text }
    : { verdict: "UNKNOWN", node: null, text: null };
}

/* ═══════════════════════════════════════════════════════════════════════
   KANONİK KATEGORİ İDDİASI — dedektör öncelik sözleşmesinin 1. basamağı
   (2026-08-30).

   Ölçülen hata sınıfı: tam katalog matrisinde 804 kanonik yaprak adının
   TAMAMI taksonomide çözülebildiği hâlde, token skorlayıcı içlerindeki tek
   bir genel kelimeye ("Klima gaz dolumu" → klima, "Buz Makinesi" → makine)
   yenilip talebi başka kategoriye taşıyordu.

   Sözleşme: kullanıcı metnindeki EN UZUN tam kanonik yaprak/alias eşleşmesi
   ve o eşleşmenin katalogdaki sahibi, token skorlamasından ÖNCE gelir.
   Birden fazla gerçek sahip varsa karar tipli belirsizlik politikasına
   (`routing-ambiguity-policy`) gider; politika yoksa iddia üretilmez ve
   çakışma zaten POLICY kapısında kırmızıdır. Token skorlaması yalnız hiçbir
   kanonik kanıt bulunamadığında çalışan fallback'tir.

   Bu bir ikinci dedektör DEĞİLDİR: sorgulanan tek veri kanonik taksonomi,
   tek karar tablosu mevcut politika modülüdür.
   ═══════════════════════════════════════════════════════════════════════ */
import {
  ambiguityRuleFor,
  foldAmbiguityPhrase,
} from "./routing-ambiguity-policy";

export type CanonicalCategoryClaim =
  | {
      kind: "unique";
      categoryId: string;
      node: TaxonomyNode;
      phrase: string;
      /** Eşleşen sözcük sayısı — kanıt gücü raporlaması için. */
      span: number;
      /**
       * İddia çekirdek metnin TAMAMI mı (kuyruk sözcükleri hariç)? Kısmi
       * iddia ("Klima dış ünite fan motoru" içinde "fan motoru") cümlenin
       * geri kalanının başka yeri işaret edebileceğini bilmelidir.
       */
      coversCore: boolean;
      /**
       * İddia baş addan mı çıkarıldı ("kırmızı klavye" içinde "klavye")? Önündeki
       * sözcük yansız görünür ama bilinmeyen bir sözcüktür; karar bu yüzden emin
       * değil, onaylıdır (bkz. `headClaim`).
       */
      headOnly?: boolean;
    }
  | {
      kind: "ambiguous";
      categoryIds: readonly string[];
      phrase: string;
      span: number;
      coversCore: boolean;
    };

/**
 * İstek kuyruğu — iddia taraması bu sözcükleri hiç değerlendirmez.
 *
 * DIŞA AÇIK: dayanak katmanı (`request-decisions/category-membership-proof`)
 * talebin ÇEKİRDEĞİNİ aynı kuyruk tanımıyla bulur. İkinci bir kuyruk listesi
 * yazılsaydı iki katman aynı cümlenin çekirdeğini farklı okur ve "dayanak baş
 * ada bağlı mı" sorusu iki farklı cevap verirdi.
 */
export const CLAIM_TAIL = new Set([
  "ariyorum",
  "arıyorum",
  "lazim",
  "lazım",
  "istiyorum",
  "gerekiyor",
  "gerek",
  "almak",
  "satin",
  "satın",
  "yaptirmak",
  "yaptırmak",
  "icin",
  "için",
]);

/**
 * YER VE BÜTÇE ÜRÜNÜN PARÇASI DEĞİLDİR (canlı sitede ölçüldü, 2026-12-02).
 *
 * "buzdolabı" tek başına Beyaz Eşya'ya emin gider; "buzdolabı istanbul 30000
 * tl" ise "Hangi alanda arayalım?" diye soruyordu. Sebep aşağıdaki kuraldır:
 * tek sözcüklük iddia yalnız çekirdek de tek sözcükse geçer, ve şehir ile
 * bütçe çekirdeği uzatıyordu. Kişi en çok bu iki bilgiyi ekler; ekledikçe
 * talep belirsizleşiyordu.
 *
 * Çekirdekten yalnız iki şey düşer, ikisi de dar tanımlıdır. Bütçe: para
 * birimiyle biten ya da "bütçe" ile başlayan sayı öbeği ("30000 tl",
 * "30.000 lira", "bütçem 5 bin"); tek başına sayı düşmez ("rulman 6205",
 * "iphone 15" değişmez). Yer: konum okuyucusunun bu metinde yer diye
 * bulduğu il ya da ilçe adı (ekiyle birlikte: "istanbulda"); kanıtı
 * olmayan ilçe adı ("araç kiralık") düşmez. Sözcükler sırayla aranır; adın
 * kendisi taksonomide olsa bile yer diye okunduysa düşer.
 */
const CURRENCY_TOKEN = /^(?:tl|try|lira|liralık|₺|usd|dolar|euro|eur)$/u;
const AMOUNT_TOKEN = /^\d[\d.,]*(?:k|bin)?(?:tl|₺)?$/u;
const AMOUNT_WORD = /^(?:bin|milyon)$/u;
const BUDGET_WORD = /^(?:bütçe|butce|bütçem|butcem|bütçemiz|butcemiz)$/u;
const PLACE_SUFFIX = /^(?:'|’)?(?:d[ae]|t[ae]|d[ae]n|t[ae]n|nd[ae]n?|y[ae]|[ae]|n[ae]|ya|ye)?$/u;
const placeCache = new Map<string, string[]>();

function placeNamesIn(text: string): string[] {
  const cached = placeCache.get(text);
  if (cached) return cached;
  const found = findProvinceAndDistrictInText(text);
  const names = [found?.il ?? "", found?.ilce ?? ""]
    .map((name) => name.toLocaleLowerCase("tr-TR"))
    .filter((name) => name && !name.includes(" "));
  if (placeCache.size > 500) placeCache.clear();
  placeCache.set(text, names);
  return names;
}

/**
 * YER SÖZCÜĞÜ ÜRÜNÜN ADI DA DEĞİLDİR (2026-12-05, ölçüldü). Çekirdek için verilen
 * karar ürün öbeğine uygulanmıyordu: kendi yaprağı olmayan ya da kişinin
 * sözcükleriyle okunan üründe öbek yeri de yutuyordu. "ütü istanbul" için ürün
 * "ütü istanbul", başlık "Ütü istanbul, İstanbul"; "yatak ankara çankaya" için
 * başlık "Yatak ankara çankaya, Çankaya" çıkıyordu. Konum okuyucusunun bu
 * metinde yer diye bulduğu il ve ilçe adı (ekiyle birlikte) boşlukla örtülür;
 * uzunluk korunur, konumlar kaymaz. Yer kanıtı olmayan sözcüğe dokunulmaz.
 */
export function maskPlaceWords(text: string): string {
  const places = placeNamesIn(text);
  if (!places.length) return text;
  return text.replace(/\S+/gu, (token) => {
    const word = token.toLocaleLowerCase("tr-TR").replace(/[.,;:!?]+$/u, "");
    return places.some((place) => word.startsWith(place) && PLACE_SUFFIX.test(word.slice(place.length))) ? " ".repeat(token.length) : token;
  });
}

export function withoutPlaceAndBudget(parts: readonly string[], text: string): string[] {
  const lower = parts.map((part) => part.toLocaleLowerCase("tr-TR").replace(/[.,;:!?]+$/u, ""));
  const drop = new Set<number>();
  for (let i = 0; i < lower.length; i += 1) {
    if (CURRENCY_TOKEN.test(lower[i]!) || /^\d[\d.,]*(?:tl|₺)$/u.test(lower[i]!)) {
      drop.add(i);
      let j = i - 1;
      while (j >= 0 && (AMOUNT_TOKEN.test(lower[j]!) || AMOUNT_WORD.test(lower[j]!))) drop.add(j--);
    }
    if (BUDGET_WORD.test(lower[i]!)) {
      drop.add(i);
      let j = i + 1;
      while (j < lower.length && (AMOUNT_TOKEN.test(lower[j]!) || AMOUNT_WORD.test(lower[j]!) || CURRENCY_TOKEN.test(lower[j]!))) drop.add(j++);
    }
  }
  /* Bütçe cümlesinin tek yetkilisi başlık kuralıdır (`maskBudgetPhrase`); buradaki dar belirteç
     okuması onun bildiği biçimleri bilmiyordu. Ölçüldü (2026-12-05): "klavye en fazla 7500 lira",
     "klavye 3000-5000 tl arası" ve "klavye 20 bin" cümlelerinde ürün kategorisiz kalıyordu, çünkü
     "en fazla", aralık ve yalın "N bin" çekirdekte kalıp tek sözcüklük iddiayı düşürüyordu. Maskenin
     tamamen örttüğü sözcük de çekirdekten düşer. */
  const masked = maskBudgetPhrase(text);
  if (masked !== text && masked.length === text.length) {
    let cursor = 0;
    parts.forEach((part, i) => {
      const at = text.indexOf(part, cursor);
      if (at < 0) return;
      cursor = at + part.length;
      if (masked.slice(at, at + part.length).trim() === "") drop.add(i);
    });
  }
  const places = placeNamesIn(text);
  if (places.length) {
    lower.forEach((token, i) => {
      if (places.some((place) => token.startsWith(place) && PLACE_SUFFIX.test(token.slice(place.length)))) drop.add(i);
    });
  }
  const kept = parts.filter((_, i) => !drop.has(i));
  return kept.length ? kept : [...parts];
}

/**
 * İLAN DURUMU ÜRÜNÜN ADI DEĞİLDİR (kurucu, 2026-12-02: "kiralık ev yazınca
 * emin olalım, mantıken emlak"). "kiralık ev" de "ev"dir, "satılık
 * buzdolabı" da "buzdolabı": durum sözcüğü tek sözcüklük iddianın çekirdeği
 * kaplamasını engellemez. Durumu kendi adında taşıyan kanonik ad ("satılık
 * daire", "satılık müstakil ev") önce metnin kendisinde bulunur ve aynen kalır.
 */
const LISTING_WORD = /^(?:kiral[ıi]k|sat[ıi]l[ıi]k|devren|sahibinden|s[ıi]f[ıi]r)$/u;

export function withoutListingWords(parts: readonly string[]): string[] {
  const lower = parts.map((part) => part.toLocaleLowerCase("tr-TR").replace(/[.,;:!?]+$/u, ""));
  const drop = new Set<number>();
  lower.forEach((word, i) => {
    if (LISTING_WORD.test(word)) drop.add(i);
    /* "ikinci el" ve "2. el" de bir durumdur, ürünün adı değil. */
    if (word === "el" && i > 0 && /^(?:ikinci|2\.?)$/u.test(lower[i - 1]!)) { drop.add(i); drop.add(i - 1); }
  });
  const kept = parts.filter((_, i) => !drop.has(i));
  return kept.length ? kept : [...parts];
}

/**
 * ÖLÇÜ VE ADET DE ÜRÜNÜN ADI DEĞİLDİR (aynı karar). "monitör 27 inç", "termos 1
 * litre", "magnet 1000 adet": ölçüyü yazmak, ürünü yalın
 * yazmaktan daha az emin bir karar doğurmaz. Birimi olmayan çıplak sayı
 * düşmez; o bir model adı olabilir ("rulman 6205").
 */
const MEASURE_UNIT =
  /^(?:mm|cm|m|mt|metre|km|lt|litre|ml|kg|gr|g|ton|kw|kva|hp|btu|inç|inc|tb|gb|mb|hz|w|watt|v|volt|amper|cc|m2|m²|metrekare|dönüm|adet|tane|kutu|paket|koli|rulo|parça|kişilik|kapaklı|katlı)$/u;
/* En x boy ölçüsü ("160x200") bilerek düşmez: "kilim 120x180" taze cümle tabanında kök dışı
   beklenir, taksonomi ise kilimi ev dekorasyonunda tutar; o karar kurucunundur. */
const MEASURE_TOKEN =
  /^\d+(?:[.,]\d+)?(?:mm|cm|m|mt|lt|ml|kg|gr|g|kw|kva|hp|btu|tb|gb|mb|hz|w|v|cc|m2|m²)$|^\d+\+\d+$/u;

export function withoutMeasures(parts: readonly string[]): string[] {
  const lower = parts.map((part) => part.toLocaleLowerCase("tr-TR").replace(/[,;:!?]+$/u, ""));
  const drop = new Set<number>();
  lower.forEach((word, i) => {
    if (MEASURE_TOKEN.test(word)) drop.add(i);
    if (MEASURE_UNIT.test(word) && i > 0 && /^\d+(?:[.,]\d+)?$/u.test(lower[i - 1]!)) { drop.add(i); drop.add(i - 1); }
  });
  const kept = parts.filter((_, i) => !drop.has(i));
  return kept.length ? kept : [...parts];
}

/**
 * MARKA DA ÜRÜNÜN ADI DEĞİLDİR (2026-12-04, ölçüldü). Tek sözcüklük iddia ancak
 * çekirdeğin tamamıysa geçerlidir; "samsung klavye" yazınca çekirdek iki sözcük
 * olduğu için "klavye" iddiası düşüyor, karar marka oylarına kalıyordu. Ölçüm
 * (on dört büyük marka, elli iki ürün adı, 616 cümle): 129 cümlede ürünün tek
 * başına gittiği kategori marka eklenince değişiyordu. "samsung klavye" beyaz
 * eşyaya, "philips kulaklık" ve "tefal ütü" ev ve mutfağa gidiyor, "lg
 * kulaklık" hiçbir kategoriye bağlanmıyordu.
 *
 * Yer, bütçe, ilan durumu ve ölçü için verilen kararın aynısıdır: markayı
 * yazmak, ürünü yalın yazmaktan daha az emin bir karar doğurmaz. Markayı kendi
 * adında taşıyan kanonik ad önce metnin kendisinde bulunur ve aynen kalır.
 *
 * Yalnız perakende markaları (beyaz eşya, ev ve mutfak, teknoloji katalogları)
 * çıkarılır; araç ve makine markaları aracın ya da makinenin kendisini
 * adlandırır ve bu kuralın dışındadır. İddianın gösterdiği kök sınırlanmaz
 * (ikinci ölçüm, 2026-12-04): ilk yazımda iddia yalnız perakende köklerinde
 * kullanılıyordu ve aynı markalar perakende dışı 32 ürün adıyla çaprazlanınca
 * 4.704 cümlenin 2.268'inde marka kategoriyi yine değiştiriyordu ("bosch akü"
 * otomotiv yerine beyaz eşyaya, "sony matkap" makine yerine teknolojiye). Sınır
 * kalkınca 8 cümle kaldı, kötüleşen cümle yok.
 */
const RETAIL_BRAND_ALIASES: readonly string[][] = [
  ...new Set(
    [...APPLIANCE_BRANDS, ...HOME_KITCHEN_BRANDS, ...TECHNOLOGY_BRANDS].flatMap((brand) =>
      brand.aliases.map((alias) => alias.toLocaleLowerCase("tr-TR").trim()),
    ),
  ),
]
  .filter(Boolean)
  .map((alias) => alias.split(/\s+/u))
  .sort((a, b) => b.length - a.length);

export function withoutRetailBrands(parts: readonly string[]): string[] {
  const lower = parts.map((part) => part.toLocaleLowerCase("tr-TR").replace(/[.,;:!?]+$/u, "").replace(/['’]\p{L}+$/u, ""));
  const drop = new Set<number>();
  for (let i = 0; i < lower.length; i += 1) {
    if (drop.has(i)) continue;
    const alias = RETAIL_BRAND_ALIASES.find((words) => words.every((word, offset) => lower[i + offset] === word));
    if (alias) alias.forEach((_, offset) => drop.add(i + offset));
  }
  const kept = parts.filter((_, i) => !drop.has(i));
  return kept.length ? kept : [...parts];
}

/**
 * Yer adı bir katalog adının içindeyse yer değildir ("Dilsiz Uşak" bir
 * mobilyadır, Uşak ili değil). Önce metnin kendisi taranır; bulunan iddia
 * düşürülecek bir sözcüğü taşıyorsa o iddia geçerlidir. Taşımıyorsa yer ve
 * bütçe çıkarılmış metin taranır.
 */
export function findCanonicalCategoryClaim(
  text: string,
): CanonicalCategoryClaim | null {
  const raw = String(text ?? "");
  const all = words(raw);
  const placed = withoutPlaceAndBudget(all, raw);
  const claim = claimWithout(all, placed);
  if (claim) {
    /* Çok sözcüklü iddia yalnız marka yüzünden "kısmi" kalıyorsa kısmi değildir: "sony kahve
       makinesi" cümlesinde ürünün adı "kahve makinesi"dir ve çekirdeği kaplar. */
    if (claim.kind === "unique" && !claim.coversCore) {
      const named = claimWithout(all, withoutRetailBrands(placed));
      if (named?.kind === "unique" && named.coversCore && named.node.id === claim.node.id) return named;
    }
    return claim;
  }
  /* Durum, ölçü ve adet çıkarılınca bulunan iddia yalnız TEK SAHİPLİYSE kullanılır;
     netleştirme gerektiren ad ("davlumbaz") eski yoldan, skorlayıcıyla okunur. */
  const plain = withoutMeasures(withoutListingWords(placed));
  if (plain.length !== placed.length) {
    const bare = claimWithout(all, plain);
    if (bare?.kind === "unique") return bare;
  }
  /* Marka çıkarılınca bulunan iddia da yalnız tek sahipliyse kullanılır. */
  const unbranded = withoutRetailBrands(plain);
  if (unbranded.length !== plain.length) {
    const named = claimWithout(all, unbranded);
    if (named?.kind === "unique") return named;
  }
  return headClaim(unbranded) ?? tailClaim(unbranded) ?? claim;
}

/**
 * BAŞ AD SONDADIR; ÖNÜNDEKİ YANSIZ SÖZCÜK ÜRÜNÜN ADINI DEĞİŞTİRMEZ (2026-12-05,
 * ölçüldü). Tek sözcüklük iddia ancak çekirdeğin tamamıysa geçerlidir; bu kural
 * niteleyicinin anlamı değiştirdiği adları korur ("tekerlekli sandalye",
 * "koltuk destek mekanizması"). Ama önüne HERHANGİ bir sözcük gelen her ad da
 * iddiasını kaybediyordu. Ölçüm: 251 gündelik ürün adı 18 niteleyiciyle
 * çaprazlandı (4.518 cümle); 561 cümlede (yüzde 12,4) ürün hiçbir kategoriye
 * bağlanmıyordu. "kırmızı klavye", "ucuz kulaklık", "kaliteli yatak", "varta
 * akü": 33 ad, önündeki sözcük ne olursa olsun kategorisiz kalıyordu.
 *
 * Kural: çekirdeğin SON sözcükleri tek sahipli bir yaprak adıysa ve önündeki
 * sözcükler YANSIZSA iddia geçerlidir. Yansız demek, sözcüğün kendisi hiçbir
 * kategoriye kanıt olmaması demektir: taksonomide adı ya da takma adı yoktur ve
 * alan belirten bir sözcük değildir ("oto klavye", "mikser klavye" yansız
 * değildir). Skorlayıcının oyu burada sorulmaz; kapı bu iddiayı zaten yalnız
 * skorlayıcı cümle için hiçbir kök göstermediğinde kullanır ("oyuncak araba",
 * "oto süpürge", "klima dış ünite fan motoru" eskisi gibi skorlayıcıya kalır).
 * Kendi yaprağı olan çok sözcüklü ad zaten önce bulunur ve bu kurala gelmez.
 *
 * KARAR EMİN DEĞİL, ONAYLIDIR. Yansız görünen sözcük, anlamı değiştiren bir
 * niteleyicinin yanlış yazımı olabilir. İlk yazımda iddia emin dönüyordu ve
 * adversarial korpus bunu yakaladı: "Tekerlekli sandalye" bir harfi düşünce
 * ("Tekrlekli sandalye") emin biçimde mobilyaya gidiyordu. İddia `headOnly`
 * işaretiyle döner; kapı onu TENTATIVE yapar ve kart kökü onaylatarak gösterir.
 */
const DOMAIN_MARKER = /^(?:oto|ara[çc]|araba|otomobil|end[üu]striyel|sanayi|medikal|t[ıi]bbi|oyuncak|[çc]ocuk|bebek|i[çc]in)$/u;
const HEAD_PREFIX_MAX = 3;

function isNeutralPrefix(prefix: readonly string[]): boolean {
  if (prefix.length === 0 || prefix.length > HEAD_PREFIX_MAX) return false;
  const lower = prefix.map((word) => word.toLocaleLowerCase("tr-TR").replace(/[.,;:!?]+$/u, ""));
  if (lower.some((word) => DOMAIN_MARKER.test(word))) return false;
  for (let size = 1; size <= lower.length; size += 1) {
    for (let start = 0; start + size <= lower.length; start += 1) {
      if (listTaxonomyAliasCandidates(lower.slice(start, start + size).join(" ")).nodes.length > 0) return false;
    }
  }
  return true;
}

function headClaim(parts: readonly string[]): CanonicalCategoryClaim | null {
  let end = parts.length;
  while (end > 0 && CLAIM_TAIL.has(foldAmbiguityPhrase(withoutTrailingPunctuation(parts[end - 1] ?? "")))) end -= 1;
  const core = parts.slice(0, end);
  for (let size = Math.min(core.length - 1, 4); size >= 1; size -= 1) {
    const head = scanCanonicalCategoryClaim(core.slice(core.length - size));
    if (head?.kind !== "unique" || !head.coversCore) continue;
    return isNeutralPrefix(core.slice(0, core.length - size)) ? { ...head, coversCore: false, headOnly: true } : null;
  }
  return null;
}

/**
 * ÜRÜNÜN ADI BAŞTA, ARKASINDA YANSIZ NİTELEYİCİ (kurucu, 2026-12-06, ölçüldü).
 *
 * `headClaim` niteleyicinin ÖNDE durduğu cümleyi okur ("kırmızı klavye"). Talep
 * yazan kişi ise niteleyiciyi çoğu zaman ARKAYA yazar: "jeneratör 100 kva
 * sessiz kabinli", "çekyat ikinci el olur", "ayakkabılık dar", "vazo
 * dekoratif". Taze 300 cümlelik sette (2026-12-06) 13 cümlede ürünün yaprağı
 * bulunuyor, besteci kökü biliyor, ama anlama "kategori yok" diyordu; "jeneratör
 * 100 kva" emin giderken arkasına "sessiz kabinli" gelince kök kayboluyordu.
 *
 * Kural `headClaim`in aynasıdır: çekirdeğin İLK sözcükleri tek sahipli bir
 * yaprak adıysa ve arkasındaki en çok üç sözcük YANSIZSA iddia geçerlidir.
 * Yansızlık aynı ölçüyle okunur (taksonomide adı yok, alan belirtmiyor) ve bir
 * şart daha eklenir: arkadaki sözcük bir TAMLAMANIN BAŞI olmamalıdır. Türkçede
 * baş ad sondadır; "televizyon ünitesi" televizyon değil mobilyadır, "fırın
 * tepsisi" fırın değildir, "çamaşır makinesi tamiri" bir hizmettir. İyelik
 * ekiyle biten sözcük (-ı, -i, -u, -ü; -sı, -si…) bu yüzden yansız sayılmaz.
 * "-lı/-li/-lu/-lü" sıfatları ("kabinli", "logolu") iyelik değildir ve yansızdır.
 *
 * Karar `headClaim` gibi EMİN DEĞİL, onaylıdır (`headOnly`): kapı onu
 * TENTATIVE yapar. Yapay zekâ aynı kökü söylerse sayfa onu emin sayar.
 */
const TAIL_SUFFIX_MAX = 3;

function isCompoundHead(word: string): boolean {
  const lower = word.toLocaleLowerCase("tr-TR");
  if (lower.length < 3) return false;
  if (/l[ıiuü]$/u.test(lower)) return false;
  return /[ıiuü]$/u.test(lower);
}

function isNeutralSuffix(suffix: readonly string[]): boolean {
  if (suffix.length === 0 || suffix.length > TAIL_SUFFIX_MAX) return false;
  const lower = suffix.map((word) => word.toLocaleLowerCase("tr-TR").replace(/[.,;:!?]+$/u, ""));
  if (lower.some((word) => DOMAIN_MARKER.test(word) || isCompoundHead(word))) return false;
  for (let size = 1; size <= lower.length; size += 1) {
    for (let start = 0; start + size <= lower.length; start += 1) {
      if (listTaxonomyAliasCandidates(lower.slice(start, start + size).join(" ")).nodes.length > 0) return false;
    }
  }
  return true;
}

function tailClaim(parts: readonly string[]): CanonicalCategoryClaim | null {
  let end = parts.length;
  while (end > 0 && CLAIM_TAIL.has(foldAmbiguityPhrase(withoutTrailingPunctuation(parts[end - 1] ?? "")))) end -= 1;
  const core = parts.slice(0, end).map((part, i) => (i === end - 1 ? withoutTrailingPunctuation(part) : part));
  for (let size = Math.min(core.length - 1, 4); size >= 1; size -= 1) {
    const lead = scanCanonicalCategoryClaim(core.slice(0, size));
    if (lead?.kind !== "unique" || !lead.coversCore) continue;
    return isNeutralSuffix(core.slice(size)) ? { ...lead, coversCore: false, headOnly: true } : null;
  }
  return null;
}

function withoutTrailingPunctuation(word: string): string {
  return word.replace(/[.,;:!?]+$/u, "");
}

function claimWithout(all: readonly string[], kept: readonly string[]): CanonicalCategoryClaim | null {
  if (kept.length === all.length) return scanCanonicalCategoryClaim(all);
  const keptSet = new Set(kept.map((word) => foldAmbiguityPhrase(word)));
  const dropped = all.map((word) => foldAmbiguityPhrase(word)).filter((word) => !keptSet.has(word));
  const whole = scanCanonicalCategoryClaim(all);
  if (whole && words(whole.phrase).some((word) => dropped.includes(foldAmbiguityPhrase(word)))) return whole;
  return scanCanonicalCategoryClaim(kept);
}

function scanCanonicalCategoryClaim(
  parts: readonly string[],
): CanonicalCategoryClaim | null {
  /* Kuyruk sözcükleri sondan atılır; ortadaki metin olduğu gibi kalır. Kuyruğa ve çekirdeğin son
     sözcüğüne yapışık noktalama sözcüğün parçası değildir ("klavye arıyorum, bursa" cümlesinde yer
     düşünce "arıyorum," kalıyor, kuyruk sayılmıyordu). */
  let end = parts.length;
  while (
    end > 0 &&
    CLAIM_TAIL.has(foldAmbiguityPhrase(withoutTrailingPunctuation(parts[end - 1] ?? "")))
  ) {
    end--;
  }
  const core = parts.slice(0, end).map((part, i) => (i === end - 1 ? withoutTrailingPunctuation(part) : part));
  if (!core.length) return null;

  const MAX_SPAN = Math.min(core.length, 7);
  for (let size = MAX_SPAN; size >= 1; size--) {
    for (let start = 0; start + size <= core.length; start++) {
      const phrase = core.slice(start, start + size).join(" ");
      const rule = ambiguityRuleFor(phrase);
      if (rule?.policy === "FORBIDDEN_ROUTE") continue;
      const { nodes: rawNodes } = listTaxonomyAliasCandidates(phrase);
      if (!rawNodes.length) continue;
      /**
       * KISALTMA KORUMASI: "EV" (elektrikli araç) gibi kısa, tamamı büyük
       * harf alias'lar yalnız kullanıcı da BÜYÜK harf yazdıysa kanıt
       * sayılır. Küçük harf "ev" sözcüğü bir kısaltma değil, Türkçe
       * "ev"dir; kısaltma alias'ı üzerinden otomotive taşınamaz (ölçüldü:
       * "Ev arıyorum" emlak yerine belirsizliğe düşüyordu). Kural ada özel
       * değildir: her ≤4 harfli tamamı-büyük alias için geçerlidir.
       */
      const phraseIsUpper = phrase === phrase.toLocaleUpperCase("tr-TR");
      /**
       * YALNIZ YAPRAK DÜĞÜMLER İDDİA ÜRETİR. "Danışmanlık", "Bakım" gibi
       * GROUP/SUBCATEGORY aile adları tek başına kategori kanıtı değildir:
       * ölçülen regresyon — "SAP danışmanlık arıyorum" platform alanı
       * (technology, TENTATIVE) yerine services SUBCATEGORY adına
       * kilitleniyor, onaysız platform sözleşmesi (I26e) çiğneniyordu.
       * Yaprak adı ("Detaylı ekspertiz", "Klima gaz dolumu") ise ürünün
       * kendisidir ve kategoriyi taşır.
       */
      const nodes = rawNodes.filter((n) => {
        if (
          n.nodeType === "CATEGORY" ||
          n.nodeType === "SUBCATEGORY" ||
          n.nodeType === "GROUP"
        ) {
          // Qualified, curated family aliases are intentional requests too
          // ("bebek oyuncağı"). Bare group labels still cannot claim a route.
          return n.nodeType === "GROUP" && size >= 2 &&
            n.aliases.some((alias) => foldAmbiguityPhrase(alias) === foldAmbiguityPhrase(phrase));
        }
        return true;
      }).filter((n) => {
        const foldedPhrase = foldAmbiguityPhrase(phrase);
        const nonAcronymMatch =
          foldAmbiguityPhrase(n.canonicalName) === foldedPhrase ||
          (n.searchTerms ?? []).some(
            (t) => foldAmbiguityPhrase(t) === foldedPhrase,
          ) ||
          (n.aliases ?? []).some(
            (al) =>
              foldAmbiguityPhrase(al) === foldedPhrase &&
              !(al.length <= 4 && al === al.toLocaleUpperCase("tr-TR")),
          );
        if (nonAcronymMatch) return true;
        const acronymMatch = (n.aliases ?? []).some(
          (al) =>
            foldAmbiguityPhrase(al) === foldedPhrase &&
            al.length <= 4 &&
            al === al.toLocaleUpperCase("tr-TR"),
        );
        return acronymMatch ? phraseIsUpper : true;
      });
      if (!nodes.length) continue;
      const cats = [...new Set(nodes.map((n) => n.categoryId))].sort();
      /**
       * TEK SÖZCÜKLÜK KANIT, ÇOK SÖZCÜKLÜ İFADEYİ TAŞIYAMAZ (2026-08-31).
       *
       * Ölçülen regresyonlar: "Tekerlekli sandalye" (sağlık) tek sözcüklük
       * "sandalye" kanıtıyla mobilyaya, "koltuk destek mekanizması" tek
       * sözcüklük "koltuk" belirsizliğiyle boşluğa düşüyordu. Türkçe ad
       * tamlamasında niteleyici anlamı değiştirir; iddia ya ÇOK sözcüklü
       * kanonik kanıt taşımalı ya da ifadenin TAMAMI olmalıdır. Tek
       * sözcüklük iddia yalnız çekirdek metin de tek sözcükse geçerlidir;
       * aksi hâlde karar skorlayıcıya kalır.
       */
      const claimCoversCore = size === core.length;
      if (size === 1 && !claimCoversCore) continue;
      /**
       * POLİTİKA, TAKSONOMİ KAPSAMINI YENER (2026-09-15).
       *
       * Ölçüldü: "Cam arıyorum" → machinery CONFIDENT, "Yedek parça
       * arıyorum" → appliances CONFIDENT, "Klima arıyorum" → appliances
       * CONFIDENT. Üçü de kurucunun belirsizlik tablosunda
       * ALLOWED_CLARIFICATION iken tek sahipli çıkıyordu, çünkü tek-sahip
       * denetimi politikadan ÖNCE koşuyordu ve taksonomide o sözcüğün
       * yalnız bir yaprağı olması "belirsiz değil" sayılıyordu. Taksonomi
       * kapsamı tesadüftür (otomotivde "cam" yaprağı yok diye cam
       * makine olmaz); tablo ise karardır. İfade çekirdeğin tamamıysa ve
       * tabloda netleştirme kararı varsa, sahip sayısına bakılmaksızın
       * belirsiz döner ve kart tablodaki kategorileri gösterir.
       */
      if (rule?.policy === "ALLOWED_CLARIFICATION" && claimCoversCore) {
        return {
          kind: "ambiguous",
          categoryIds: rule.categoryIds,
          phrase,
          span: size,
          coversCore: true,
        };
      }
      if (cats.length === 1) {
        const resolved = resolveTaxonomyAlias(phrase)?.node ?? null;
        const node =
          resolved && nodes.some((n) => n.id === resolved.id)
            ? resolved
            : nodes[0]!;
        return {
          kind: "unique",
          categoryId: cats[0]!,
          node,
          phrase,
          span: size,
          coversCore: claimCoversCore,
        };
      }
      /* Çok sahipli ve politikasız: bu ifade karar üretemez. Daha kısa bir
         alt ifade tek sahipli olabilir; tarama sürer. Çakışmanın kendisi
         POLICY kapısında zaten kırmızıdır. */
    }
  }
  return null;
}
