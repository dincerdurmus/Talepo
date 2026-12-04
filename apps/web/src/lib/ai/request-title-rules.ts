/**
 * KURUCUNUN BAŞLIK KURALLARI (kurucu, 2026-12-02; yirmi soruluk karar turu).
 *
 * Başlığı kuran yer burası DEĞİLDİR: özne `resolveSuggestedRequestTitle`
 * içinde bulunur. Burası bulunan özneyi kurucunun kararlarına göre son
 * biçimine getirir. Kararlar ve ölçümleri `verify-founder-request-rules-v1`
 * içindedir; buradaki sıra o kararların sırasıdır:
 *
 *   biçim   [durum] [adet] [ürün] [özellik], [yer]
 *           "İkinci el 5000 adet karton çanta 30x40, İstanbul"
 *
 *   K1  adet yazıldıysa başlıkta görünür
 *   K2  yer adı sonda, virgülle durur
 *   K3  sıfır, ikinci el, kiralık, satılık yazıldıysa görünür
 *   K4  ürünü belirleyen özellik (kapasite, ölçü, oda, motor hacmi) görünür
 *   K5  fiil ve yakınma başlıkta kalmaz
 *   K6  onaysız marka ve kişinin yazmadığı araç kuşağı başlığa girmez
 *   K14 tanınan sözcüğün yazımı düzeltilir
 *   K15 başlık uzarsa önce özellik, sonra yer atılır; ürün, adet, durum kalır
 *   K19 kişinin yazmadığı sözcük eklenmez
 *   K20 "A ve B" yazıldıysa başlık ikisini de taşır
 *
 * Hiçbir adım yeni bir şey ANLAMAZ: yalnız kişinin yazdığına ve zaten
 * anlaşılmış alanlara bakar. Bir adım başlığı anlamsız bırakacaksa o adım
 * uygulanmaz; boş başlık, kusurlu başlıktan kötüdür.
 */

/** Uzunluk sınırı kurucudan gelmedi; liste satırına sığan değer varsayıldı. */
export const REQUEST_TITLE_MAX_LENGTH = 70;

export type TitleRuleContext = {
  rawText: string;
  /** Anlaşılmış yer ("İstanbul / Kadıköy"); son parçası başlığa girer. */
  place?: string | null;
  /** Kişinin kendi cümlesi; konum, fiil ve dolgu düşülmüş hâli. */
  ownWords?: string | null;
  quantity?: string | null;
  brand?: string | null;
  model?: string | null;
  brandEvidence?: string | null;
  generation?: string | null;
  /** Kişinin sorulara verdiği cevaplar (renk, kasa, yakıt…); cümlede yazmasa da onun sözüdür. */
  answered?: readonly string[];
  /** Katalogun bulduğu yazım düzeltmeleri: [yazılan, doğrusu]. Başka sözcük değişmez. */
  spellings?: readonly (readonly [string, string])[];
};

import { isNotMoneyAhead, MIN_BUDGET_AMOUNT } from "@/lib/ai/parser/budget";
import { TURKEY_PROVINCES } from "@/lib/geo/turkey-districts";

const lower = (value: string) => value.toLocaleLowerCase("tr-TR");
const fold = (value: string) =>
  lower(value).replace(/ç/gu, "c").replace(/ğ/gu, "g").replace(/ı/gu, "i").replace(/ö/gu, "o").replace(/ş/gu, "s").replace(/ü/gu, "u");
const squash = (value: string) => lower(value).replace(/[\s.]/gu, "");
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const tidy = (value: string) =>
  value.replace(/\s+/gu, " ").replace(/\s+,/gu, ",").replace(/(?:\s*[/,]|\s+(?:için|ve|ile))+\s*$/iu, "").replace(/^\s*(?:[/,]|(?:için|ve|ile)\s)+/iu, "").trim();
const namingWords = (value: string) => fold(value).split(/[^a-z0-9]+/u).filter((word) => word.length >= 3 && !/^\d/u.test(word));
/** "Ev" de bir addır: iki harfli sözcük başlığı tek başına taşıyabilir. */
const names = (value: string) => /[\p{L}]{2,}/u.test(value.replace(/(?<![\p{L}])(?:için|ve|ile|adet|tane)(?![\p{L}])/giu, " "));

const STATE = /(?<![\p{L}\p{N}])(ikinci el|2\.? ?el|sıfır|kiralık|satılık)(?![\p{L}\p{N}])/iu;
const SPEC =
  /\d+\s*\+\s*\d+|\d+(?:[.,]\d+)?\s*(?:tb|gb|cc|btu|kw|hp|inç|inc|litre|lt|kg|m2|metrekare)(?![\p{L}\p{N}])|\d+\s*x\s*\d+(?:\s*x\s*\d+)?/giu;
/** Başlıkta kalmayan fiil ve yakınma sözcükleri. "kiralamak" ada çevrilir. */
const TALK =
  /(?<![\p{L}\p{N}])(?:satın\s+almak|alabilir\s+m[iı]y[iı]m|arıyorum|ariyorum|istiyorum|lazım|bakıyorum|yaptıracağım|yaptırmak|almak|soğutmuyor|çalışmıyor|bozuldu|değişecek|acil)(?![\p{L}\p{N}])/giu;
/** Eklenmiş sayılmayan sözcükler: biçimin kendi sözcükleri ("2019 model", "5000 adet"). */
const ALLOWED = new Set(["icin", "adet", "ikinci", "sifir", "kiralik", "satilik", "tane", "model", "uzeri", "arasi", "oncesi", "sonrasi"]);
/**
 * Bütçe cümlesi ("60 bin TL'ye kadar", "bütçem 700 bin") başlığa girmez.
 *
 * KURAL HER YOLDA UYGULANIR (2026-12-04). Kalıp yalnız başlık kişinin
 * cümlesinden yeniden kurulurken çalışıyordu; başlık süzgecin kendisinden
 * geçen öbekten geldiğinde tutar başlıkta kalıyordu. Ölçüldü: "laptop 45000
 * tl" başlığı "Laptop 45.000 TL", "steril eldiven 100 kutu 5000 tl" başlığı
 * "100 kutu steril eldiven 5.000 TL". Kalıp aralığın yalnız sağ ucunu da
 * tanıyordu: "mikrodalga 1500-2000 tl arası" başlığı "Mikrodalga 1500- arası",
 * "max 10000 tl televizyon" başlığı "Max televizyon" oluyordu. Artık aralığın
 * iki ucu, öndeki tavan sözü ("max", "en fazla", "yaklaşık") ve arkadaki
 * "arası", "civarı", "kadar" tutarla birlikte düşer ve süzgeç
 * (`toRequestTitle`) aynı kalıbı her öbekte uygular.
 *
 * Aralık sayılması için sol sayı sağdakinin yüzde biri kadar olmalıdır:
 * "iphone 15 ile 60000 tl" cümlesinde 15 model adıdır, tutarın ucu değil.
 */
const BUDGET_LEAD = String.raw`(?:(?:en\s+fazla|en\s+çok|en\s+cok|en\s+az|maksimum|maks|max|yaklaşık|yaklasik|ortalama)\s+)?`;
const BUDGET_AMOUNT = String.raw`\d[\d.,]*\s*(?:bin|milyon)?`;
/* "2 TL'lik etiket" bir tutar değil, ürünün adıdır: ek alan para birimi sayılmaz. */
const BUDGET_CURRENCY = String.raw`(?:tl|lira|₺|try)(?![\p{L}]|['’]?l[ıiuü]k)`;
const BUDGET_RANGE_LEFT = String.raw`(?:(\d[\d.,]*)(\s*(?:bin|milyon)?(?:\s*${BUDGET_CURRENCY})?\s*(?:[-–—]|ile|ila)\s*))?`;
const BUDGET_TAIL = String.raw`(?:['’\s]?(?:ye|ya|e|a)(?![\p{L}]))?(?:\s+(?:kadar|arası|arasi|arasında|arasinda|civarı|civari|civarında|civarinda|altı|alti|altında|altinda|üstü|ustu)(?![\p{L}]))?`;
const BUDGET = new RegExp(
  String.raw`(?<![\p{L}\p{N}.,])(?:bütçe\p{L}*\s+(?:aylık\s+)?)?${BUDGET_LEAD}${BUDGET_RANGE_LEFT}(${BUDGET_AMOUNT})\s*${BUDGET_CURRENCY}${BUDGET_TAIL}` +
    String.raw`|(?<![\p{L}\p{N}])bütçe\p{L}*\s+(?:aylık\s+)?${BUDGET_LEAD}${BUDGET_AMOUNT}(?:\s*(?:[-–—]|ile|ila)\s*${BUDGET_AMOUNT})?` +
    /* Tavan sözü ve sayı ("en fazla 30 bin", "max 5000"): ardından ölçü gelmiyorsa bütçedir. */
    String.raw`|(?<![\p{L}\p{N}])(?:en\s+fazla|en\s+çok|en\s+cok|maksimum|maks|max)\s+(\d[\d.,]*(?:\s*(?:bin|milyon))?)(?![\p{L}\p{N}.,])` +
    /* Yalın "N bin" başlıkta durmaz: ya bütçedir ("telefon 20 bin") ya da adettir ve adet
       başlığın başına kendi biçimiyle yazılır ("5000 adet broşür"). Ardından ölçü ya da
       sayım sözü geliyorsa yerinde kalır ("100 bin km", "30 bin adet"). */
    String.raw`|(?<![\p{L}\p{N}.,])(\d[\d.,]*\s*(?:bin|milyon))(?:['’]?[ea])?(?![\p{L}\p{N}])${BUDGET_TAIL}`,
  "giu",
);
const moneyNumber = (value: string) => Number(value.replace(/\./gu, "").replace(",", ".")) || 0;
const moneyMultiplier = (value: string) => (/milyon/iu.test(value) ? 1_000_000 : /bin/iu.test(value) ? 1_000 : 1);

function replaceBudgetPhrase(text: string, fill: (dropped: string) => string): string {
  const scaled = (digits: string, multiplier: number) => moneyNumber(digits) * multiplier;
  const amountOf = (value: string) => scaled(value.replace(/\s*(?:bin|milyon)/iu, ""), moneyMultiplier(value));
  return text.replace(BUDGET, (match: string, left: string | undefined, joint: string | undefined, right: string | undefined, ceiling: string | undefined, bare: string | undefined, offset: number, whole: string) => {
    if (bare) return isNotMoneyAhead(whole.slice(offset + bare.length)) ? match : fill(match);
    if (ceiling) return amountOf(ceiling) >= MIN_BUDGET_AMOUNT && !isNotMoneyAhead(whole.slice(offset + match.length)) ? fill(match) : match;
    if (!right) return fill(match);
    const high = amountOf(right);
    /* Bütçe okuyucusunun tabanının altı bütçe sayılmaz ("10 TL pul" ürünün adıdır). */
    if (high < MIN_BUDGET_AMOUNT) return match;
    if (!left) return fill(match);
    /* Çarpan yalnız sağda yazıldıysa iki ucun ortağıdır ("10-50 bin TL", "1.2 - 1.5 milyon TL"). */
    const ownMultiplier = moneyMultiplier(joint ?? "");
    const low = scaled(left, ownMultiplier > 1 ? ownMultiplier : moneyMultiplier(right));
    if (low > 0 && low * 100 >= high) return fill(match);
    /* Sol sayı tutarın ucu değilse yerinde kalır; yalnız sağdaki tutar düşer. */
    const kept = match.slice(0, match.indexOf(left) + left.length);
    return `${kept}${fill(match.slice(kept.length))}`;
  });
}

/** Bütçe cümlesini öbekten düşürür; başka sözcüğe dokunmaz. */
export function withoutBudgetPhrase(text: string): string {
  return replaceBudgetPhrase(text, () => " ");
}

/** Aynı kural, uzunluğu koruyarak: bütçe cümlesi boşlukla örtülür, konumlar kaymaz. */
export function maskBudgetPhrase(text: string): string {
  return replaceBudgetPhrase(text, (dropped) => " ".repeat(dropped.length));
}

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

/** K6: kişinin yazmadığı araç kuşağı başlıkta durmaz; yazdıysa yazdığı gibi durur. */
function dropUnwrittenGeneration(title: string, ctx: TitleRuleContext): string {
  const generation = (ctx.generation ?? "").trim();
  if (!generation || !lower(title).includes(lower(generation))) return title;
  const raw = lower(ctx.rawText);
  if (raw.includes(lower(generation))) return title;
  const swap = (replacement: string) => tidy(title.replace(new RegExp(escape(generation), "iu"), replacement));
  const piece = generation.split("/").map((part) => part.trim()).find((part) => part && raw.includes(lower(part)));
  if (piece) return swap(piece);
  const model = (ctx.model ?? "").trim();
  if (model && lower(generation).startsWith(lower(model))) {
    /* Roma rakamı Türkçe küçültülmez: "VII" tr-TR ile "vıı" olur. */
    const number = ROMAN[generation.slice(model.length).trim().toLowerCase()];
    const wrote = number && new RegExp(`${escape(lower(model))}\\s*${number}(?!\\d)`, "u").test(raw);
    return swap(wrote ? `${model} ${number}` : model);
  }
  return swap("");
}

/** K6: kişinin yazmadığı ve katalogda doğrulanmamış marka başlıkta durmaz. */
function dropUnconfirmedBrand(title: string, ctx: TitleRuleContext): string {
  const brand = (ctx.brand ?? "").trim();
  if (!brand || !lower(title).includes(lower(brand)) || ctx.brandEvidence === "VERIFIED_CATALOG") return title;
  const raw = lower(ctx.rawText);
  const word = escape(lower(brand));
  const mentions = raw.match(new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, "gu"))?.length ?? 0;
  /* "2 hp" bir birimdir, marka değil. */
  const asUnit = raw.match(new RegExp(`\\d\\s*${word}(?![\\p{L}\\p{N}])`, "gu"))?.length ?? 0;
  if (mentions > asUnit) return title;
  const without = tidy(title.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(brand)}(?![\\p{L}\\p{N}])(?:\\s+için)?`, "iu"), " "));
  return names(without) ? without : title;
}

/** K19: kişinin yazmadığı sözcük. Kesin marka, model ve yer bunun dışındadır. */
function inventedWords(title: string, ctx: TitleRuleContext): Set<string> {
  const said = `${ctx.rawText} ${(ctx.answered ?? []).join(" ")}`;
  const written = new Set(namingWords(said).map((word) => word.slice(0, 4)));
  const free = new Set(
    namingWords(`${ctx.place ?? ""} ${ctx.brandEvidence === "VERIFIED_CATALOG" ? `${ctx.brand ?? ""} ${ctx.model ?? ""}` : ""}`).map((word) => word.slice(0, 4)),
  );
  /* Yazım düzeltmesi eklenmiş sözcük değildir: yazılana bir harf uzaklıktaki sözcük sayılmaz. */
  const writtenWords = namingWords(said);
  return new Set(
    namingWords(title).filter(
      (word) =>
        !ALLOWED.has(word) && !written.has(word.slice(0, 4)) && !free.has(word.slice(0, 4)) &&
        !writtenWords.some((other) => Math.abs(other.length - word.length) <= 1 && editDistance(other, word) <= 1) &&
        /* Aynı sözcüğün çekimi de eklenmiş değildir ("kışlık" yazıldı, başlıkta "kış"). */
        !writtenWords.some((other) => other.startsWith(word) || word.startsWith(other)),
    ),
  );
}

function dropInventedWords(title: string, ctx: TitleRuleContext): string {
  const invented = inventedWords(title, ctx);
  if (!invented.size) return title;
  const tokens = title.split(/\s+/u);
  const isInvented = (token: string) => namingWords(token).some((word) => invented.has(word));
  const isGlue = (token: string) => /^(?:\/|için|ve|ile)$/iu.test(token);
  /* Sondaki ek ("hizmeti", "cep telefonu", "/ antrepo") atılır. Ortadaki
     sözcük bir yer değiştirmedir ("su pompası" yerine "devirdaim pompası",
     "inç" yerine "ekran"): orada kişinin kendi sözü geri gelir. */
  let end = tokens.length;
  while (end > 0 && (isInvented(tokens[end - 1]!) || isGlue(tokens[end - 1]!))) end -= 1;
  const onlyTrailing = !tokens.slice(0, end).some(isInvented);
  /* Kişinin öbeği verilmediyse cümlenin kendisinden kurulur: fiil ve yer düşer
     ("Ev arıyorum" → "Ev", "öğrenci evi 2+1 konya selçuklu" → "öğrenci evi 2+1"). */
  const placeWords = new Set(namingWords(ctx.place ?? ""));
  const spoken = tidy(
    withoutBudgetPhrase(ctx.rawText).replace(TALK, " ").split(/\s+/u).filter((word) => !namingWords(word).some((part) => [...placeWords].some((place) => part.startsWith(place)))).join(" "),
  );

  /* Kişinin öbeği de çevrilmiş olabilir ("wheelchair" → "tekerlekli sandalye"); o zaman cümlenin kendisi kullanılır. */
  const withoutPlace = (value: string) =>
    tidy(value.split(/\s+/u).filter((word) => !namingWords(word).some((part) => [...placeWords].some((place) => part.startsWith(place)))).join(" "));
  const own = [withoutPlace(withoutBudgetPhrase(ctx.ownWords ?? "").trim()), spoken].find((candidate) => candidate && inventedWords(candidate, ctx).size === 0) ?? "";
  const trimmed = tidy(tokens.filter((token) => !isInvented(token)).join(" "));
  /* Ad sayılmayanlar: durum, özellik, birim ve niteleme ("eşyasız", "bahçeli", "uygun"). */
  const bare = (value: string) =>
    value.replace(STATE, " ").replace(SPEC, " ")
      .replace(/(?<![\p{L}])(?:adet|tane|metrekare|litre|kadar|uygun|temiz|olsun|olmasın)(?![\p{L}])/giu, " ")
      .replace(/(?<![\p{L}])[\p{L}]+(?:l[ıiuü]|s[ıiuü]z)(?![\p{L}])/giu, " ");
  const hasNoun = (value: string) => names(bare(value));
  /* Ek atılınca kişinin baş ismi de gidiyorsa ("Akülü wheelchair" için "Akülü
     tekerlekli sandalye": geriye "Akülü" kalır) ek değil çeviridir; kişinin
     sözü geri gelir. */
  const ownHead = namingWords(bare(own)).pop()?.slice(0, 4) ?? "";
  const keepsHead = !ownHead || namingWords(trimmed).some((word) => word.slice(0, 4) === ownHead);
  if (onlyTrailing && hasNoun(trimmed) && keepsHead) return trimmed;
  if (own && hasNoun(own)) return own;
  /*
    Kişi hiç ad yazmadıysa ("kiralık 3+1, eşyasız") başlık motorun koyduğu
    genel adı taşır: "Kiralık 3+1 konut". Kurucunun emlak başlığı kararı budur
    (2026-09, video) ve "eklenmesin" kararı yazılmış bir adın yanına tür
    eklenmesini yasaklar; adı olmayan talebi adsız bırakmaz.
  */
  return title;
}

/** K20: "A ve B" yazıldıysa ve başlık birini taşımıyorsa kişinin öbeği başlık olur. */
function keepBothProducts(title: string, ctx: TitleRuleContext): string {
  const own = (ctx.ownWords ?? "").trim();
  const sides = own.split(/\s+ve\s+/iu);
  /* "2022 ve üzeri" iki ürün değildir: rakam taşıyan ya da ölçü sözüyle başlayan yan ürün sayılmaz. */
  if (/\d/u.test(own) || sides.some((side) => /^(?:üzeri|üstü|altı|sonrası|öncesi|daha|benzeri)(?![\p{L}])/iu.test(side.trim()))) return title;
  if (sides.length !== 2 || !sides.every(names)) return title;
  const inTitle = new Set(namingWords(title).map((word) => word.slice(0, 4)));
  const carried = (side: string) => namingWords(side).some((word) => inTitle.has(word.slice(0, 4)));
  return carried(sides[0]!) && carried(sides[1]!) ? title : own;
}

/** K5: fiil ve yakınma başlıkta kalmaz. */
function dropTalk(title: string): string {
  const without = tidy(title.replace(/(?<![\p{L}\p{N}])kiralamak(?![\p{L}\p{N}])/giu, "kiralama").replace(TALK, " "));
  return names(without) ? without : title;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length]!;
}

/**
 * K14: tanınan sözcüğün yazımı düzeltilir. Hangi sözcüğün neye düzeleceğini
 * katalog söyler (`spellings`); burada yalnız yerine konur.
 */
function fixSpelling(title: string, ctx: TitleRuleContext): string {
  const fixes = new Map((ctx.spellings ?? []).map(([typed, correct]) => [lower(typed), lower(correct)] as const));
  if (!fixes.size) return title;
  return title
    .split(/(\s+)/u)
    .map((token) => {
      const fixed = fixes.get(lower(token));
      return fixed && fixed !== lower(token) ? fixed : token;
    })
    .join("");
}

function formatSpec(token: string): string {
  return token
    .replace(/\s+/gu, " ")
    .replace(/(\d)\s*(tb|gb|hp)$/iu, (_match, digit: string, unit: string) => `${digit} ${unit.toLocaleUpperCase("en-US")}`)
    .replace(/(\d)\s*(cc|btu|kw|inç|inc|litre|lt|kg|m2|metrekare)$/iu, (_match, digit: string, unit: string) => `${digit} ${lower(unit)}`)
    .replace(/\s*\+\s*/gu, "+")
    .replace(/\s*x\s*/giu, "x");
}

const capitalize = (value: string) => (value ? value.charAt(0).toLocaleUpperCase("tr-TR") + value.slice(1) : value);

/** Başına durum ya da adet gelen ürün adı küçük harfle sürer; özel ad dokunulmaz kalır. */
function lowerLead(core: string, ctx: TitleRuleContext): string {
  const first = core.split(/\s+/u)[0] ?? "";
  const proper = [ctx.brand, ctx.model].some((value) => value && lower(value).split(/\s+/u)[0] === lower(first));
  if (proper || /\d/u.test(first) || /[\p{Lu}]/u.test(first.slice(1))) return core;
  return core.charAt(0).toLocaleLowerCase("tr-TR") + core.slice(1);
}

/**
 * NEREDEN NEREYE (canlı kart, 2026-12-02): "evden eve nakliye 3+1 kadıköyden
 * ataşehire" başlığı "Evden eve nakliye 3+1 ataşehire, Kadıköy" çıkıyordu;
 * ikinci yer başlığın ortasında, küçük harfle ve ekiyle kalıyordu. Cümlede
 * çıkma eki taşıyan bir yer adının ardından yönelme eki taşıyan bir yer adı
 * geliyorsa ikisi başlığın sonuna yol olarak yazılır: "Kadıköy'den Ataşehir'e".
 *
 * Yanlış okumaya karşı iki şart vardır: uçlardan biri konum okuyucusunun
 * bulduğu yerdir (ilin ya da ilçenin kendisi) ve öbür uç gündelik sözcük
 * olan ilçe adlarından biri değildir ("pazara", "merkeze", "araca").
 */
const ROUTE_COMMON_WORDS = new Set(["merkez", "pazar", "araç", "bahçe", "çiftlik", "saray", "kale", "konak", "yayla", "ova", "köprü", "liman", "sahil", "ada"]);
let routePlaceIndex: Map<string, string> | null = null;
function routePlaces(): Map<string, string> {
  if (routePlaceIndex) return routePlaceIndex;
  routePlaceIndex = new Map();
  for (const province of TURKEY_PROVINCES) {
    routePlaceIndex.set(lower(province.il), province.il);
    for (const ilce of province.ilceler) if (!/\s/u.test(ilce)) routePlaceIndex.set(lower(ilce), ilce);
  }
  return routePlaceIndex;
}

function readRoute(rawText: string, place: string): { phrase: string; words: string[]; parts: [string, string][] } | null {
  const tokens = rawText.split(/\s+/u).filter(Boolean);
  const known = new Set(place.split(/[/,]/u).map((part) => lower(part.trim())).filter(Boolean));
  const end = (token: string, pattern: RegExp) => {
    const match = lower(token).replace(/[.,;!?]+$/u, "").match(pattern);
    if (!match) return null;
    const name = routePlaces().get(match[1]!);
    return name && !ROUTE_COMMON_WORDS.has(lower(name)) ? { name, suffix: match[2]!, token } : null;
  };
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const from = end(tokens[i]!, /^(\p{L}+?)(?:'|’)?(dan|den|tan|ten)$/u);
    if (!from) continue;
    for (let j = i + 1; j < Math.min(tokens.length, i + 3); j += 1) {
      const to = end(tokens[j]!, /^(\p{L}+?)(?:'|’)?(ya|ye|a|e)$/u);
      if (!to || to.name === from.name) continue;
      if (!known.has(lower(from.name)) && !known.has(lower(to.name))) continue;
      return {
        phrase: `${from.name}'${from.suffix} ${to.name}'${to.suffix}`,
        words: [from.token, to.token],
        parts: [[lower(from.name), from.suffix], [lower(to.name), to.suffix]],
      };
    }
  }
  return null;
}

export function applyFounderTitleRules(base: string, ctx: TitleRuleContext): string {
  const start = base.trim();
  if (!start) return start;
  let core = dropUnwrittenGeneration(start, ctx);
  core = dropUnconfirmedBrand(core, ctx);
  core = dropInventedWords(core, ctx);
  core = keepBothProducts(core, ctx);
  core = dropTalk(core);
  core = fixSpelling(core, ctx);
  if (!names(core)) core = start;

  const raw = lower(ctx.rawText);
  const lead: string[] = [];
  const state = lower(raw.match(STATE)?.[1] ?? "").replace(/^2\.? ?el$/u, "ikinci el");
  if (state && !lower(core).includes(state)) lead.push(state);
  const quantity = (ctx.quantity ?? "").trim();
  const amount = (quantity.match(/^\d[\d.]*/u)?.[0] ?? "").replace(/\./gu, "");
  if (amount && !squash(core).includes(amount)) lead.push(quantity);

  const specs = [...new Set((raw.match(SPEC) ?? []).map(formatSpec))].filter((spec) => !squash(core).includes(squash(spec)) && !squash(quantity).includes(squash(spec)));
  /* Yer "İl / İlçe" biçimindedir ve başlığa en dar ad girer. Emlakta ilçe birden çok
     ("Kadıköy, Üsküdar") ya da il geneli ("Tümü") olabilir (kurucu, 2026-12-02): iki ilçe
     yazılır; "Tümü" ve ikiden çok ilçe ilin adıyla söylenir ("Kiralık 3+1 daire, İstanbul"). */
  const placeParts = (ctx.place ?? "").split("/").map((part) => part.trim()).filter(Boolean);
  const narrowest = placeParts.pop() ?? "";
  const placeName =
    placeParts.length > 0 && (narrowest === "Tümü" || narrowest.split(",").filter((part) => part.trim()).length > 2)
      ? placeParts[placeParts.length - 1]!
      : narrowest;
  const route = readRoute(ctx.rawText ?? "", ctx.place ?? "");
  if (route) {
    /* Yol sözcükleri başlıktan çıkar; yazılış ne olursa olsun: "kadıköyden",
       "Kadıköy'den" ya da kesme işaretinin boşluğa çevrildiği "Kadıköy den". */
    const words = core.split(/\s+/u).filter(Boolean);
    const keep: string[] = [];
    for (let i = 0; i < words.length; i += 1) {
      const token = lower(words[i]!).replace(/[.,;!?]+$/u, "").replace(/['’]/gu, "");
      const next = lower(words[i + 1] ?? "").replace(/[.,;!?]+$/u, "");
      const hit = route.parts.find(([name, suffix]) => token === `${name}${suffix}` || (token === name && next === suffix));
      if (!hit) { keep.push(words[i]!); continue; }
      if (token === hit[0]) i += 1;
    }
    const without = tidy(keep.join(" "));
    if (names(without)) core = without;
  }
  const place = route
    ? route.phrase
    : placeName && !/^(?:uzaktan|türkiye geneli)/iu.test(placeName) && !lower(core).endsWith(`, ${lower(placeName)}`) ? placeName : "";

  const headOf = (name: string) => capitalize([...lead, lead.length ? lowerLead(name, ctx) : name].join(" "));
  /* Özellik adın içinde de yazılmış olabilir ("tezgahı 200x80x90"); o da atılabilir. */
  const plain = tidy(core.replace(SPEC, " "));
  const short = names(plain.replace(STATE, " ")) ? plain : core;
  const build = (name: string, withSpecs: boolean, withPlace: boolean) =>
    `${[headOf(name), ...(withSpecs ? specs : [])].join(" ")}${withPlace && place ? `, ${place}` : ""}`;
  /* K15: önce özellik, sonra yer atılır; ürün adı, adet ve durum hep kalır. */
  const candidates = [build(core, true, true), build(core, false, true), build(short, false, true), build(short, false, false)];
  return candidates.find((title) => title.length <= REQUEST_TITLE_MAX_LENGTH) ?? candidates[candidates.length - 1]!;
}
