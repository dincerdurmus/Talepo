/**
 * SORU BEKÇİSİ — yapay zekânın ürettiği soru kullanıcıya gösterilmeden önce
 * buradan geçer (kurucu, 2026-12-13: "abuk subuk soru sormasın yapay zekâ;
 * kategori içi kategori dışı tüm şeylere bak").
 *
 * NEDEN VAR. Asistanın soru kuralları yalnız istem metninde yazılıydı
 * (`engine/prompts.json`): bütçe, konum ve adet sorma; alıcının yazdığını
 * yeniden sorma; istenmemiş hizmet varsayma; genel soru sorma. Modelin
 * cevabı ise yalnız ŞEMA denetiminden geçiyordu. Model kuralı çiğnediğinde
 * soru olduğu gibi ekrana çıkıyordu ve bunu yakalayan hiçbir test yoktu.
 *
 * NE YAPAR. İstemdeki kuralların ölçülebilir olanlarını kodda bir kez daha
 * uygular. Kural çiğneniyorsa soru GÖSTERİLMEZ; asistan o adımda soru
 * sormamış sayılır. Yanlış bir soru sormaktansa hiç sormamak tercih edilir:
 * yayın için gereken bilgiler (bütçe, konum, adet) zaten formdadır.
 *
 * NE YAPMAZ. Sorunun ürüne uygun olup olmadığına karar vermez; o yargı
 * modelindir ve gerçek model cevaplarıyla ayrıca ölçülmelidir. Burada yalnız
 * metinden kesin görülebilen ihlaller yakalanır. Kategori bilgisi kullanmaz:
 * aynı kurallar kategorisi belli olan talepte de, olmayan talepte de geçerlidir.
 *
 * SAF MODÜL: ağ yok, veritabanı yok, yan etki yok.
 */

export type AssistantQuestionDraft = {
  key?: unknown;
  text?: unknown;
  reason?: unknown;
  example?: unknown;
  options?: unknown;
};

export type QuestionGuardRule =
  | "repeated_question"
  | "empty"
  | "not_single_question"
  | "app_owned_budget"
  | "app_owned_location"
  | "app_owned_quantity"
  | "contact"
  | "generic"
  | "seller_side"
  | "unrequested_service"
  | "already_stated";

export type QuestionGuardVerdict =
  | { ok: true; options: string[] | undefined }
  | { ok: false; rule: QuestionGuardRule; detail: string };

/** Asistanın soru üretmediği durumda kullandığı cümleyle aynı söz. */
export const QUESTION_GUARD_MESSAGE = "Bu adımda yararlı bir eksik ürün konusu seçilemedi.";

const QUESTION_MAX_LENGTH = 200;
const OPTION_MAX_LENGTH = 40;
const OPTION_LIMIT = 5;

function norm(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Kök eşleşmesi. Türkçede ek sözcüğün SONUNA gelir; bu yüzden yalnız sözcük
 * BAŞI sınırı aranır ("bütçe" kökü "bütçeniz"i de yakalar, "kombütçe"yi değil).
 */
function hasStem(haystack: string, stems: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${stems})`, "u").test(haystack);
}

/** Uygulamanın kendi formunda sorduğu alanlar; asistan bunları sormaz. */
const KEY_RULES: [RegExp, QuestionGuardRule][] = [
  [/^(?:budget|butce|bütçe|price|fiyat|payment|odeme|ödeme)$/u, "app_owned_budget"],
  [/^(?:location|konum|city|sehir|şehir|il|ilce|ilçe|delivery location|teslimat konumu|address|adres)$/u, "app_owned_location"],
  [/^(?:quantity|adet|miktar|purchase quantity|satin alma miktari|satın alma miktarı)$/u, "app_owned_quantity"],
  [/^(?:phone|telefon|email|e mail|eposta|e posta|contact|iletisim|iletişim)$/u, "contact"],
];

const TEXT_RULES: [string, QuestionGuardRule][] = [
  ["bütçe|fiyat aral|ne kadar öde|kaç tl|kaç lira|ödeme şekl|ödeme yöntem|ödeme tercih|taksit", "app_owned_budget"],
  [
    "hangi il(?![\\p{L}])|hangi ilde|hangi ilçe|hangi şehir|hangi bölgede|nerede arıyor|nereye teslim|teslimat adres|teslimat yer|teslimat konum|konumunuz|konumun(?![\\p{L}])|adresiniz",
    "app_owned_location",
  ],
  /*
    Yalnız SATIN ALMA miktarı. "Takımda kaç adet tabak olsun" bir paket
    içeriği sorusudur ve serbesttir; "kaç adet almak istiyorsunuz" formun işidir.
  */
  [
    "kaç adet al|kaç adet ist|kaç adet lazım|kaç adet arıyor|kaç adet sipariş|kaç tane al|kaç tane ist|kaç tane lazım|kaç tane arıyor|toplam kaç adet|toplam kaç tane|adet sayı|sipariş miktar|toplam miktar",
    "app_owned_quantity",
  ],
  /* "telefon" tek başına bir ÜRÜN olabilir; yalnız iletişim isteyen kalıplar tutulur. */
  ["telefon numara|cep numara|numaranız|e posta|eposta|mail adres|ad soyad|adınız|soyadınız|tc kimlik|iletişim bilgi|whatsapp", "contact"],
  [
    "başka bir şey|başka bir istek|başka bir talep|başka bir not|başka bir detay|eklemek istediğiniz başka|eklemek istediğiniz bir şey|belirtmek istediğiniz başka|başka sorunuz",
    "generic",
  ],
  ["stok|stoğ|kaç adet sat|üretim kapasite|satış yapıyor|satıyor musunuz", "seller_side"],
];

/**
 * İSTENMEMİŞ HİZMET. Soru bu köklerden birini taşıyorsa ve alıcının cümlesi
 * aynı kökü taşımıyorsa, asistan alıcının istemediği bir hizmeti varsayıyor
 * demektir (biberon arayana montaj sormak gibi). Alıcı kendisi yazdıysa soru
 * serbesttir.
 */
const SERVICE_STEMS = [
  "montaj",
  "kurulum",
  "nakliye",
  "kargo",
  "garanti",
  "sigorta",
  "fatura",
  "servis hizmet",
  "servis desteğ",
  "servis anlaşma",
  "bakım hizmet",
  "bakım anlaşma",
];

/** Seçenek olarak gelse bile düğmeye dönmeyen kaçış sözleri; arayüz kendi kaçışını ekler. */
const ESCAPE_OPTIONS = new Set(["fark etmez", "farketmez", "diğer", "bilmiyorum", "geç", "emin değilim", "hiçbiri"]);

function cleanOptions(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const label = item.trim();
    const key = norm(label);
    if (!key || label.length > OPTION_MAX_LENGTH || ESCAPE_OPTIONS.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length === OPTION_LIMIT) break;
  }
  return out.length >= 2 ? out : undefined;
}

/**
 * ALICI ZATEN YAZMIŞ MI. Seçeneklerden biri alıcının cümlesinde geçiyorsa
 * sorulan konunun cevabı cümlededir ("otomatik SUV arıyorum" yazana kasa
 * tipi sormak gibi). Yalnız harf taşıyan seçenekler sayılır; alıcının
 * sözcüğü seçenek sözcüğüyle BAŞLIYORSA eşleşmiş kabul edilir (ekler için).
 */
function statedOption(options: string[], buyerText: string): string | null {
  const words = norm(buyerText).split(" ").filter(Boolean);
  for (const option of options) {
    const tokens = norm(option).split(" ").filter(Boolean);
    if (tokens.length === 0 || !tokens.some((token) => /\p{L}{3,}/u.test(token))) continue;
    const allPresent = tokens.every((token) =>
      words.some((word) => (token.length >= 4 ? word.startsWith(token) : word === token)),
    );
    if (allPresent) return option;
  }
  return null;
}

export function reviewAssistantQuestion(input: {
  question: AssistantQuestionDraft | null | undefined;
  buyerText: string;
  closedKeys?: readonly string[];
  previousQuestions?: readonly string[];
}): QuestionGuardVerdict {
  const question = input.question;
  const rawText = typeof question?.text === "string" ? question.text.trim() : "";
  if (!question || rawText.length < 5 || rawText.length > QUESTION_MAX_LENGTH) {
    return { ok: false, rule: "empty", detail: "soru metni yok ya da sınır dışı" };
  }
  if ((rawText.match(/\?/g) ?? []).length > 1) {
    return { ok: false, rule: "not_single_question", detail: "birden fazla soru" };
  }

  const key = typeof question.key === "string" ? norm(question.key.replace(/_/g, " ")) : "";
  // Only closed turns count. Keep numbers, units and symbols inside the question.
  const sameTopic = key && input.closedKeys?.some(previous => norm(previous) === key);
  const comparable = (value: string) => value.normalize("NFC").toLocaleLowerCase("tr-TR")
    .trim().replace(/[?!.…]+$/u, "").trim().replace(/\s+/gu, " ");
  if (sameTopic || input.previousQuestions?.some(previous => comparable(previous) === comparable(rawText))) {
    return { ok: false, rule: "repeated_question", detail: "kapanmış konu" };
  }
  for (const [pattern, rule] of KEY_RULES) {
    if (key && pattern.test(key)) return { ok: false, rule, detail: `anahtar: ${key}` };
  }

  const text = norm(rawText);
  for (const [stems, rule] of TEXT_RULES) {
    if (hasStem(text, stems)) return { ok: false, rule, detail: rawText };
  }

  const buyer = norm(input.buyerText);
  for (const stem of SERVICE_STEMS) {
    if (hasStem(text, stem) && !hasStem(buyer, stem)) {
      return { ok: false, rule: "unrequested_service", detail: stem };
    }
  }

  const options = cleanOptions(question.options);
  const stated = options ? statedOption(options, input.buyerText) : null;
  if (stated) return { ok: false, rule: "already_stated", detail: stated };

  return { ok: true, options };
}
