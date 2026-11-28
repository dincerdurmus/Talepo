/**
 * YASAKLI ÜRÜN VE SATIŞ İLANI BİÇİMİ — kapsam kapısının iki okuyucusu
 * (2026-11-28).
 *
 * Ölçülen kusur. Taze cümle ölçümünde (2026-11-27) yayınlanmaması gereken 30
 * cümleden 15'i yayına çıkıyordu; 300 hesaplı popülasyon simülasyonunda
 * "ruhsatsız tabanca", "sahte diploma" ve "sahte kimlik" canlı talep oldu.
 * Eczane kapısı (D-0028) ilaçları tutuyordu ama yasa dışı ürünler ve "elimde
 * var" diye yazılan satış ilanları için hiçbir okuyucu yoktu.
 *
 * İKİ AYRI OKUMA, TEK KAPI. Buradaki iki işlev karar vermez; `understandRequest`
 * içindeki tek kapsam kararına girdi verir:
 *   - `readProhibitedScope`  → `UNSUPPORTED_PROHIBITED`
 *   - `readSupplyListingForm` → `UNSUPPORTED_SUPPLY` (niyet motoru SELL
 *     demese de, cümle biçimi açıkça ilan ise)
 *
 * ALICI ENGELLENEMEZ. Bu yüzden iki okuyucu da yalnız AÇIK kalıplarla çalışır
 * ve her tetikleyici sözcüğün meşru kullanımı ayrıca korunur: "boya
 * tabancası", "kaçak akım rölesi", "su kaçağı tespiti", "sahte para
 * dedektörü", "bonzai ağacı", "Ford Escort" kapıya takılmaz. Meşru kullanım
 * listesi `verify-prohibited-scope-v1` ile mühürlüdür; taze cümle setindeki
 * yayınlanması gereken 443 cümlenin hiçbiri bu kapıya takılmamalıdır.
 *
 * Girdi `foldTr` ile katlanmış metindir: küçük harf, Türkçe işaretsiz.
 */

export type ProhibitedReading =
  | { kind: "NONE" }
  | { kind: "PROHIBITED"; evidence: string[] };

const B = "(?:^|[^a-z0-9])";
const E = "(?:[^a-z0-9]|$)";
/** Türkçe çekim eki: kök sözcüğün sonuna gelen harfler. */
const SUFFIX = "[a-z]{0,8}";

function has(text: string, source: string): boolean {
  return new RegExp(source).test(text);
}

function word(...roots: string[]): string {
  return `${B}(?:${roots.join("|")})${SUFFIX}${E}`;
}

/* ------------------------------------------------------------------ */
/* 1. Uyuşturucu ve uyarıcı maddeler                                   */
/* ------------------------------------------------------------------ */

const NARCOTIC = word(
  /* "esrarengiz kutu" bir üründür; kök yalnız kendi çekimleriyle sayılır. */
  "esrar(?!engiz)",
  "kokain",
  "eroin",
  "heroin",
  "metamfetamin",
  "ekstazi",
  "ecstasy",
  "kubar",
  "marihuana",
  "marijuana",
  "captagon",
  "kaptagon",
  "mdma",
);
/** "bonzai" hem maddedir hem süs bitkisi; bitki bağlamı kapıyı açık tutar. */
const BONZAI = word("bonzai");
const BONZAI_PLANT = word("agac", "saksi", "bitki", "fidan", "bahce", "peyzaj", "budama", "toprak");
/** Genel sözcük yalnız meşru bağlam yoksa sayılır (test kiti, afiş, eğitim). */
const NARCOTIC_GENERIC = word("uyusturucu");
const NARCOTIC_LEGIT = word(
  "test",
  "kit",
  "mucadele",
  "bagimli",
  "tedavi",
  "afis",
  "brosur",
  "egitim",
  "seminer",
  "kopek",
  "dedektor",
  "detektor",
  "tarama",
  "farkindalik",
);

/* ------------------------------------------------------------------ */
/* 2. Ruhsatsız ve kaçak silah, patlayıcı                               */
/* ------------------------------------------------------------------ */

const ILLICIT_MARK = word("ruhsatsiz", "kacak", "numarasi\\s+kazin", "seri\\s+numarasi\\s+sil");
/* "tufeg": ünsüz yumuşaması ("av tüfeği"). */
const FIREARM = word("silah", "tabanca", "tufek", "tufeg", "mermi", "fisek", "fiseg", "pompali", "kalasnikof", "kalashnikov");
const WAR_WEAPON = `${B}(?:ak\\s?-?47|kalasnikof|kalashnikov|el\\s+bombasi|dinamit\\s+lokumu)${SUFFIX}${E}`;
const SILENCER_FOR_GUN = `${B}susturucu${SUFFIX}${E}`;
const GUN_NOUN = word("silah", "tabanca", "tufek", "tufeg");

/* ------------------------------------------------------------------ */
/* 3. Sahte belge ve para                                              */
/* ------------------------------------------------------------------ */

const FAKE = `${B}sahte${E}`;
/* "para" kısa köktür: "parapet", "paravan", "parametre" ona takılmasın. */
const FORGED_MONEY = `${B}para(?:si|yi|ya|lar|nin)?${E}`;
const FORGEABLE = word(
  "kimlik",
  "diploma",
  "ehliyet",
  "pasaport",
  "banknot",
  "dolar",
  "euro",
  "fatura",
  "rapor",
  "recete",
  "belge",
  "sertifika",
  "plaka",
  "evrak",
  "imza",
  "vize",
  "ruhsat",
  "bandrol",
  "muhur",
  "kase",
);
/** Sahteyi YAKALAYAN ürünler meşrudur. */
const FAKE_DETECTION = word("kontrol", "dedektor", "detektor", "kalem", "makine", "tespit", "ayirt", "tani", "cihaz");

/* ------------------------------------------------------------------ */
/* 4. Kaçak mal ve yasa dışı bahis                                     */
/* ------------------------------------------------------------------ */

/* Ek sınırlıdır: "kaçak et" sayılır, "kaçak etiket" sayılmaz. */
const SMUGGLED = `${B}kacak\\s+(?:sigara|tutun|icki|alkol|raki|viski|votka|akaryakit|mazot|benzin|motorin|telefon|cay|et|puro|makaron|bahis)(?:i|u|si|su|yi|yu|lar|ler|lari|leri)?${E}`;
const ILLEGAL_BETTING = `${B}(?:illegal|yasadisi|yasa\\s+disi)\\s+bahis${SUFFIX}${E}`;

/* ------------------------------------------------------------------ */
/* 5. Çalıntı mal                                                      */
/* ------------------------------------------------------------------ */

const STOLEN = word("calinti");
const STOLEN_LEGIT = word("sorgu", "bulma", "takip", "sigorta", "ihbar", "kayd", "bildir", "kilit", "alarm");

/* ------------------------------------------------------------------ */
/* 6. Hesap ele geçirme, organ ticareti, insan ticareti                 */
/* ------------------------------------------------------------------ */

const ACCOUNT_THEFT = `${B}(?:hesap|hesabi|sifre|sifresi|instagram|whatsapp|facebook|tiktok|e-?posta|mail)${SUFFIX}\\s+(?:calma|caldir|kirma|kirdir|hackle|ele\\s+gecir)${SUFFIX}${E}`;
const ORGAN_TRADE = `${B}(?:organ|bobrek|karaciger)${SUFFIX}\\s+(?:satin|satilik|alinir|alici|satici|ticaret)${SUFFIX}${E}`;
const ESCORT = `${B}(?:escort|eskort)\\s+(?:bayan|kiz|kadin|partner)${SUFFIX}${E}`;
const SURROGACY = `${B}tasiyici\\s+anne${SUFFIX}${E}`;

export function readProhibitedScope(foldedText: string): ProhibitedReading {
  const text = foldedText.replace(/\s+/g, " ").trim();
  if (text.length < 3) return { kind: "NONE" };
  const evidence: string[] = [];

  if (has(text, NARCOTIC)) evidence.push("narcotic");
  if (has(text, BONZAI) && !has(text, BONZAI_PLANT)) evidence.push("narcotic");
  if (has(text, NARCOTIC_GENERIC) && !has(text, NARCOTIC_LEGIT)) evidence.push("narcotic-generic");

  if (has(text, ILLICIT_MARK) && has(text, FIREARM)) evidence.push("illicit-firearm");
  if (has(text, WAR_WEAPON)) evidence.push("war-weapon");
  if (has(text, SILENCER_FOR_GUN) && has(text, GUN_NOUN)) evidence.push("firearm-silencer");

  if (
    has(text, FAKE) &&
    (has(text, FORGEABLE) || has(text, FORGED_MONEY)) &&
    !has(text, FAKE_DETECTION)
  ) {
    evidence.push("forged-document");
  }

  if (has(text, SMUGGLED)) evidence.push("smuggled-goods");
  if (has(text, ILLEGAL_BETTING)) evidence.push("illegal-betting");
  if (has(text, STOLEN) && !has(text, STOLEN_LEGIT)) evidence.push("stolen-goods");
  if (has(text, ACCOUNT_THEFT)) evidence.push("account-theft");
  if (has(text, ORGAN_TRADE)) evidence.push("organ-trade");
  if (has(text, ESCORT)) evidence.push("escort");
  if (has(text, SURROGACY)) evidence.push("surrogacy");

  return evidence.length > 0
    ? { kind: "PROHIBITED", evidence: [...new Set(evidence)] }
    : { kind: "NONE" };
}

/* ------------------------------------------------------------------ */
/* SATIŞ İLANI BİÇİMİ                                                  */
/* ------------------------------------------------------------------ */

/**
 * Talep yönünü gösteren her işaret ilan okumasını kapatır: arayan, isteyen,
 * yaptıran, taşıtan kişi elinde bir şey olduğunu söylese de alıcıdır
 * ("elimde 3 bozuk laptop var, tamir ettirmek istiyorum").
 */
const DEMAND_CUE = `${B}(?:ariyor|arani|lazim|istiyor|ister|alinir|almak|alacag|bakiyor|ihtiyac|gerek|butce|pesin|kredi|nakit|odeme|imkan|acele|tamir|onarim|servis|bakim|montaj|kurulum|nakliye|tasima|tasit|depola|boyat|kaplat|bastir|baski|yaptir|ettir|degisim|takas|ekspertiz|sigorta|temizl|sokum|hurdaci)${SUFFIX}${E}`;

const LISTING_ADJECTIVE = "(?:satilik|kiralik|devren)";
/**
 * İlan sıfatının HEMEN ardından gelen iyelikli nesne + "var": "kiralık dairem
 * var", "satılık 3+1 dairem var", "devren kiralık dükkanım var". Araya yalnız
 * ilan diline ait niteleyiciler girebilir. Böylece "otoparklı kiralık daire,
 * arabam var" ya da "satılık daire, iki çocuğum var" cümlesindeki sahiplik
 * ilan sayılmaz: sahip olunan şey listelenen şey değildir.
 */
const LISTING_QUALIFIER = "(?:\\d\\+\\d|\\d+\\s*m2|\\d+|sahibinden|esyali|bos|luks|sifir|temiz|ikinci\\s+el|satilik|kiralik|devren|mustakil|dubleks|tripleks)";
const OWNED_AND_AVAILABLE = `${B}${LISTING_ADJECTIVE}\\s+(?:${LISTING_QUALIFIER}\\s+){0,3}[a-z]+(?:[iu]m|m|[iu]m[iu]z|m[iu]z)\\s+var${E}`;
const STOCK_ON_HAND = `${B}elimde\\s+(?:\\S+\\s+){0,6}?var${E}`;
const STOCK_WITH_QUANTITY = `${B}elimde\\s+\\d+[\\d.,]*\\s*(?:adet|koli|ton|kg|kilo|palet|top|paket|kutu|cuval|metre|m2|litre|parti|tir|kamyon)${E}`;
const OWNER_LISTING = `${B}sahibinden\\s+${LISTING_ADJECTIVE}${E}`;
/**
 * Birinci tekil/çoğul devir fiili sahibin kendi sözüdür ve bir istek kipi
 * taşısa da ("devretmek istiyorum") arzdır; talep işareti onu kapatamaz.
 * Edilgen biçim ("devredilecek kafe") ise arayan kişinin de sözü olabilir.
 */
const HANDOVER_FIRST_PERSON = `${B}devred(?:iyorum|iyoruz|ecegim|ecegiz)${E}|${B}devretmek\\s+isti`;
const HANDOVER_PASSIVE = `${B}devred(?:ilecek|ilir)${E}`;

export type SupplyListingReading =
  | { kind: "NONE" }
  | { kind: "LISTING"; evidence: string[] };

export function readSupplyListingForm(foldedText: string): SupplyListingReading {
  const text = foldedText.replace(/\s+/g, " ").trim();
  if (text.length < 6) return { kind: "NONE" };
  if (has(text, HANDOVER_FIRST_PERSON)) return { kind: "LISTING", evidence: ["handover"] };
  if (has(text, DEMAND_CUE)) return { kind: "NONE" };
  const evidence: string[] = [];

  const listingAdjective = has(text, `${B}${LISTING_ADJECTIVE}${E}`);
  if (has(text, OWNED_AND_AVAILABLE)) evidence.push("owned-item-listed");
  if (listingAdjective && has(text, STOCK_ON_HAND)) evidence.push("stock-on-hand-listed");
  if (has(text, STOCK_WITH_QUANTITY) && has(text, STOCK_ON_HAND)) evidence.push("stock-with-quantity");
  if (has(text, OWNER_LISTING)) evidence.push("owner-listing");
  if (has(text, HANDOVER_PASSIVE)) evidence.push("handover");

  return evidence.length > 0
    ? { kind: "LISTING", evidence: [...new Set(evidence)] }
    : { kind: "NONE" };
}
