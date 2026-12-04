import { formatTrNumber, parseTrNumber } from "@/lib/format/tr-number";

export type DetectedBudget = {
  /** Canonical amount for scoring / offer helpers (range → max). */
  amount: number;
  min?: number;
  max?: number;
  /** Form / AI panel display, e.g. "50.000 TL" or "10.000 – 50.000 TL". */
  display: string;
};

const QUANTITY_UNIT_RE =
  /^(?:adet|tane|kutu|masa|sandalye|parça|parca|kişi|kisi|paket|koli|metre|mt|m2|m²|cm|mm|kg|gr|gram|litre|lt|gün|gun|hafta|ay)\b/i;

const NON_MONEY_CONTEXT_RE =
  /^(?:model|yıl|yil|yaş|yas|kat|km)\b/i;

/** Bunun altındaki sayı bütçe sayılmaz ("3 kişilik", "10 TL pul"). */
export const MIN_BUDGET_AMOUNT = 50;

/**
 * SAYININ ARDINDAN ÖLÇÜ YA DA SAYIM SÖZÜ GELİYORSA SAYI PARA DEĞİLDİR
 * (2026-12-04, ölçüldü). Tavan sözü ("max", "en fazla") ve para sözü ("fiyat")
 * sayıyı tek başına bütçe yapıyordu: "en fazla 55 inç televizyon" kartta
 * bütçe 55 TL, "max 120 m2 daire" 120 TL, "max 100 bin km araba" 100.000 TL,
 * "en fazla 2015 model araba" 2.015 TL gösteriyordu ve bütçe sorulmuyordu.
 * İki okuyucu da (buradaki anahtar sözcük kalıbı ve `constraint-semantics`
 * içindeki tavan kalıbı) aynı soruyu buraya sorar.
 *
 * Liste dardır ve tam sözcük arar: "güneş paneli" gün değildir, "katalog" kat
 * değildir. Para birimi yazıldıysa bu soru sorulmaz ("en fazla 5000 tl").
 */
const NOT_MONEY_AHEAD_RE =
  /^\s*(?:\+\s*\d|x\s*\d|["”″]|(?:adet|tane|kutu|koli|paket|parça|parca|çift|cift|kişi|kisi|kişilik|kisilik|metre|metrelik|mt|m2|m²|metrekare|cm|mm|kg|kilo|kiloluk|kilogram|gr|gram|litre|litrelik|lt|gün|gun|günlük|gunluk|hafta|haftalık|haftalik|ay|aylık|aylik|yıl|yil|yıllık|yillik|yaş|yas|yaşında|yasinda|model|km|inç|inc|inch|gb|tb|mb|hp|kw|watt|volt|btu|beygir|oda|odalı|odali|kat|katlı|katli|numara|beden|derece|ton|tonluk|mah|lümen|lumen|devir|rpm|dpi|w|v|m)(?![\p{L}\p{N}]))/iu;

export function isNotMoneyAhead(after: string): boolean {
  return NOT_MONEY_AHEAD_RE.test(after);
}

function normalizeMoneyMultiplier(
  raw: string | undefined,
): "bin" | "milyon" | undefined {
  if (!raw) return undefined;
  const key = raw.toLocaleLowerCase("tr-TR");
  if (key.startsWith("bin")) return "bin";
  if (key.startsWith("milyon")) return "milyon";
  return undefined;
}

function applyMoneyMultiplier(
  base: number,
  multiplier: string | undefined,
): number {
  const key = normalizeMoneyMultiplier(multiplier);
  if (key === "bin") return base * 1_000;
  if (key === "milyon") return base * 1_000_000;
  return base;
}

/**
 * YIL GİBİ GÖRÜNEN TUTAR (2026-12-04). 1900 ile 2100 arasındaki yalın sayı
 * takvim yılı sayılır ve bütçe olmaz ("2015 model", "2020 yılı"). Kural her
 * bağlamda uygulanıyordu ve para olduğu açıkça yazılan tutarı da siliyordu:
 * canlıda "tansiyon aleti istanbul 2000 tl" yazan kişiye bütçe yeniden
 * soruldu; ölçümde "2000 tl", "2010 tl", "2024 tl", "bütçem 2000 tl" ve
 * "2.000 TL" hiçbir kategoride okunmuyordu, "1500 tl" ve "2500 tl" okunuyordu.
 *
 * Sayının para olduğu açıksa yıl sayılmaz: yanında para birimi yazıyorsa
 * ("2000 tl", "tl 2000", "1500-2000 tl"), bir para sözünden sonra geliyorsa
 * ("bütçem 2000", "fiyat 2000") ya da binlik ayraçla yazıldıysa ("2.000").
 * Tavan sözleri ("max", "en fazla") ve "kadar" para olduğunu söylemez ("en
 * fazla 2015 model", "2020'ye kadar"); orada yıl kuralı durur.
 */
const THOUSANDS_GROUPED_RE = /^\d{1,3}(?:\.\d{3})+$/;
const MONEY_NOUN_RE = /^(?:bütçe|butce|fiyat|bedel|ücret|ucret|tutar|maliyet)/;

function parseMoneyToken(
  raw: string,
  multiplier?: string,
  explicitMoney = false,
): number | undefined {
  /* Çarpanın önündeki kısa noktalı sayı ondalıktır: "1.5 milyon" bir buçuk milyondur.
     Nokta binlik ayraç sayıldığı için 15 milyon okunuyordu (ölçüldü: "araba 1.5 milyon tl"
     kartta 15.000.000 TL). Binlik yazım üç hanelidir ("1.500 bin" değişmez). */
  const decimalBeforeMultiplier = multiplier && /^\d+\.\d{1,2}$/.test(raw.trim());
  const base = decimalBeforeMultiplier ? Number(raw.trim()) : parseTrNumber(raw);
  if (!Number.isFinite(base) || base <= 0) return undefined;

  const amount = applyMoneyMultiplier(base, multiplier);
  if (!Number.isFinite(amount) || amount <= 0) return undefined;
  // Calendar years are not budgets, unless the text says the number is money.
  const statedAsMoney = explicitMoney || THOUSANDS_GROUPED_RE.test(raw.trim());
  if (!multiplier && !statedAsMoney && amount >= 1900 && amount <= 2100) return undefined;
  return Math.round(amount);
}

function looksLikeQuantityContext(after: string): boolean {
  const trimmed = after.trimStart();
  return QUANTITY_UNIT_RE.test(trimmed) || NON_MONEY_CONTEXT_RE.test(trimmed) || isNotMoneyAhead(trimmed);
}

function formatBudgetDisplay(min: number, max?: number): string {
  if (max != null && max !== min) {
    return `${formatTrNumber(min)} – ${formatTrNumber(max)} TL`;
  }
  return `${formatTrNumber(min)} TL`;
}

function buildDetectedBudget(min: number, max?: number): DetectedBudget {
  const lo = max != null ? Math.min(min, max) : min;
  const hi = max != null ? Math.max(min, max) : min;
  return {
    amount: hi,
    min: max != null ? lo : undefined,
    max: max != null ? hi : undefined,
    display: formatBudgetDisplay(lo, max != null ? hi : undefined),
  };
}

type BudgetCandidate = {
  amount: number;
  min?: number;
  max?: number;
  score: number;
};

/**
 * Extract a stated budget/price from Turkish free text.
 * Prefers currency / "bin" / budget keywords; avoids bare quantity numbers.
 */
export function extractBudgetFromText(text: string): DetectedBudget | undefined {
  /**
   * 98+ Faz I (2026-09-01): B\u00dcY\u00dcK HARF T\u00fcrk\u00e7e yaz\u0131m ("B\u00dcT\u00c7EM 2 M\u0130LYON TL")
   * /i bayra\u011f\u0131yla e\u015fle\u015fmiyordu \u2014 \u0130 ASCII i'ye katlanmaz. Kaynak tek yerde
   * tr-katlan\u0131r; desenler zaten k\u00fc\u00e7\u00fck harf arar.
   */
  const source = text.replace(/\u00a0/g, " ").toLocaleLowerCase("tr-TR");
  const candidates: BudgetCandidate[] = [];

  const afterOf = (match: RegExpMatchArray) =>
    source.slice((match.index ?? 0) + match[0].length);

  const pushSingle = (
    amount: number | undefined,
    score: number,
    after: string,
  ) => {
    if (amount == null || amount < MIN_BUDGET_AMOUNT) return;
    // Quantity units win over weak money guesses; currency/keyword hits stay.
    if (looksLikeQuantityContext(after) && score < 80) return;
    candidates.push({ amount, score });
  };

  const pushRange = (
    left: number | undefined,
    right: number | undefined,
    score: number,
    after: string,
  ) => {
    if (left == null || right == null) return;
    if (looksLikeQuantityContext(after) && score < 80) return;
    const lo = Math.min(left, right);
    const hi = Math.max(left, right);
    /* Sol sayı sağdakinin yüzde biri bile değilse tutarın ucu değildir ("iphone 15 ile
       60000 tl": 15 model adıdır). Başlık kuralıyla aynı ölçü; yalnız sağdaki tutar okunur. */
    if (lo * 100 < hi) {
      candidates.push({ amount: hi, score });
      return;
    }
    candidates.push({ amount: hi, min: lo, max: hi, score });
  };

  // Shared trailing multiplier: "10-50 bin", "20 – 40 bin TL"
  for (const match of source.matchAll(
    /(\d[\d.,]*)\s*(?:[-–—]|ile)\s*(\d[\d.,]*)\s*(bin|milyon)(?:e|a)?\s*(?:tl|₺|try|lira)?\b/gi,
  )) {
    pushRange(
      parseMoneyToken(match[1], match[3]),
      parseMoneyToken(match[2], match[3]),
      110,
      afterOf(match),
    );
  }

  // Per-side / plain ranges: "10.000 – 50.000 TL", "20 bin - 40 bin"
  for (const match of source.matchAll(
    /(\d[\d.,]*)\s*(bin|milyon)?(?:e|a)?\s*(tl|₺|try|lira)?\s*(?:[-–—]|ile)\s*(\d[\d.,]*)\s*(bin|milyon)?(?:e|a)?\s*(tl|₺|try|lira)?\b/gi,
  )) {
    const leftMult = match[2];
    const rightMult = match[5];
    // Already covered by shared-multiplier pattern above.
    if (!leftMult && rightMult) continue;
    /* Aralığın bir ucunda para birimi yazıyorsa iki uç da paradır ("1500-2000 tl"). */
    const stated = Boolean(match[3] || match[6]);
    pushRange(
      parseMoneyToken(match[1], leftMult, stated),
      parseMoneyToken(match[4], rightMult, stated),
      105,
      afterOf(match),
    );
  }

  // Amount + optional multiplier + currency
  for (const match of source.matchAll(
    /(\d[\d.,]*)\s*(bin|milyon)?(?:e|a)?\s*(tl|₺|try|lira)\b/gi,
  )) {
    pushSingle(parseMoneyToken(match[1], match[2], true), 100, afterOf(match));
  }

  // Currency first: "₺50.000", "TL 40 bin"
  for (const match of source.matchAll(
    /(?:tl|₺|try|lira)\s*(\d[\d.,]*)\s*(bin|milyon)?(?:e|a)?\b/gi,
  )) {
    pushSingle(parseMoneyToken(match[1], match[2], true), 95, afterOf(match));
  }

  // Budget / ceiling keywords
  for (const match of source.matchAll(
    /(?:bütçe(?:m|si)?|butce(?:m|si)?|fiyat(?:ı|i)?|bedel(?:i)?|ücret(?:i)?|ucret(?:i)?|tutar(?:ı|i)?|maliyet(?:i)?|max|maks|maksimum|en\s+fazla|en\s+çok|en\s+cok)\s*(?:olarak|yaklaşık|yaklasik|:)?\s*(\d[\d.,]*)\s*(bin|milyon)?(?:e|a)?\b/gi,
  )) {
    /* Para sözü ("bütçem", "fiyat") sayının para olduğunu söyler; tavan sözü ("max", "en fazla") söylemez. */
    const after = afterOf(match);
    /* Ardından ölçü geliyorsa sayı para değildir ("en fazla 55 inç", "fiyat 120 m2"). */
    if (isNotMoneyAhead(after)) continue;
    const stated = MONEY_NOUN_RE.test(match[0]) && !looksLikeQuantityContext(after);
    pushSingle(parseMoneyToken(match[1], match[2], stated), 90, after);
  }

  // "40 bine kadar", "25.000'e kadar"
  for (const match of source.matchAll(
    /(\d[\d.,]*)\s*(bin|milyon)?(?:e|a|'e|'a|’e|’a)?\s*kadar\b/gi,
  )) {
    pushSingle(parseMoneyToken(match[1], match[2]), 88, afterOf(match));
  }

  // "50 bin" / "2 milyon" without TL
  for (const match of source.matchAll(
    /(\d[\d.,]*)\s*(bin|milyon)(?:e|a)?\b/gi,
  )) {
    pushSingle(parseMoneyToken(match[1], match[2]), 75, afterOf(match));
  }

  // Thousand-separated amounts without unit: "40.000", "1.250.000"
  for (const match of source.matchAll(/\b(\d{1,3}(?:\.\d{3})+)\b/g)) {
    pushSingle(parseMoneyToken(match[1]), 60, afterOf(match));
  }

  if (!candidates.length) return undefined;

  candidates.sort((a, b) => b.score - a.score || b.amount - a.amount);
  const best = candidates[0];
  return buildDetectedBudget(best.min ?? best.amount, best.max);
}

export function detectBudget(text: string): number | undefined {
  return extractBudgetFromText(text)?.amount;
}
