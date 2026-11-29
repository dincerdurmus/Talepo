/** Application-owned fields. These are never optional model questions. */
export const APPLICATION_FIELD_KEYS = new Set(["budget", "city", "district", "quantity", "quantityUnit"]);
const QUANTITY_ROOTS = new Set(["appliances", "technology", "health", "furniture", "machinery", "home-kitchen", "printing", "baby"]);

export function requiresPurchaseQuantity(categoryId?: string | null, verifiedOutside = false): boolean {
  return verifiedOutside || QUANTITY_ROOTS.has(categoryId ?? "");
}

const AMOUNT = String.raw`(?:\d+(?:[.,]\d+)*|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yüz|bin)`;
const UNIT = String.raw`(?:adet|tane|kutu|paket|takım|takim|koli|çuval|cuval|düzine|duzine|rulo|torba|şişe|sise|tüp|tup|sandık|sandik|palet|bidon|metre|m²|m2|m³|m3|kg|kilogram|gram|ton|litre|lt|çift|cift|set|bobin|makara|levha|tabaka|kasa)`;
const QUANTITY = new RegExp(String.raw`(?<![\p{L}\d])(?:yaklaşık\s+|yaklasik\s+|ortalama\s+|en az\s+|en fazla\s+)?${AMOUNT}(?:\s*(?:[-–—]|ila|ile)\s*${AMOUNT})?\s*${UNIT}(?![\p{L}\d])(?:\s+(?:kadar|civarı|civari))?`, "giu");

export function splitPurchaseQuantity(value: string): { amount: string; unit: string } {
  const unit = value.trim().match(new RegExp(String.raw`\s*(${UNIT})(?:\s+(?:kadar|civarı|civari))?$`, "iu"));
  if (!unit) return { amount: value.trim(), unit: "" };
  // Keep qualifiers in the amount; joining the two fields preserves their meaning.
  const suffix = value.trim().slice((unit.index ?? 0) + unit[0].length - (unit[0].match(/\s+(?:kadar|civarı|civari)$/iu)?.[0].length ?? 0));
  return { amount: `${value.trim().slice(0, unit.index).trim()}${suffix ? ` ${suffix.trim()}` : ""}`, unit: unit[1] };
}

export function isPurchaseQuantityComplete(value?: string | null): boolean {
  if (!value) return false;
  const { amount, unit } = splitPurchaseQuantity(value);
  if (!unit || /^(?:unknown|bilmiyorum|belirtilmedi)$/iu.test(amount)) return false;
  const numbers = amount.match(/\d+(?:[.,]\d+)*/gu);
  return numbers ? numbers.every((n) => Number(n.replace(",", ".")) > 0) : new RegExp(AMOUNT, "iu").test(amount);
}

/** Only decorate an already extracted quantity, never turn product dimensions into an order. */
export function statedQuantityText(raw: string, quantity?: { value?: number; unit?: string }): string {
  if (!quantity || quantity.value == null) return "";
  const matches = [...raw.matchAll(QUANTITY)];
  const matching = matches.filter((m) => (m[0].match(/\d+(?:[.,]\d+)*/gu) ?? []).some((n) => Number(n.replace(",", ".")) === quantity.value) && (!quantity.unit || m[0].toLocaleLowerCase("tr-TR").includes(quantity.unit.toLocaleLowerCase("tr-TR"))));
  if (matching.length === 1) return matching[0][0];
  const words: Record<string, number> = { bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yüz: 100, bin: 1000 };
  const wordMatches = matches.filter((m) => Object.entries(words).some(([word, n]) => n === quantity.value && m[0].toLocaleLowerCase("tr-TR").split(/\s+/u).includes(word)));
  if (wordMatches.length === 1) return wordMatches[0][0];
  return `${quantity.value}${quantity.unit ? ` ${quantity.unit}` : ""}`;
}

/** Explicit total/purchase wording distinguishes order metres/kg from product dimensions. */
export function readExplicitPurchaseQuantity(raw: string): { value: number; unit: string } | null {
  const matches = [...raw.matchAll(QUANTITY)].filter((m) => {
    const before = raw.slice(Math.max(0, m.index! - 16), m.index);
    const after = raw.slice(m.index! + m[0].length, m.index! + m[0].length + 50);
    if (/^\s*(?:değil|degil|istemiyorum|olmasın|olmasin)/iu.test(after)) return false;
    return /toplam\s*$/iu.test(before) || /^\s*(?:satın al|satin al|alacağım|alacagim|almak istiyorum)/iu.test(after);
  });
  const last = matches.at(-1);
  if (!last) return null;
  const split = splitPurchaseQuantity(last[0]);
  const number = split.amount.match(/\d+(?:[.,]\d+)*/u)?.[0];
  if (!number) return null;
  const value = Number(number.replace(",", "."));
  return value > 0 ? { value, unit: split.unit } : null;
}

/** Preserve the user's money span instead of replacing an approximation with its numeric projection. */
export function statedBudgetText(raw: string): string {
  const money = new RegExp(String.raw`(?:yaklaşık\s+|yaklasik\s+|ortalama\s+|en az\s+|en fazla\s+)?\d[\d.,]*(?:\s*(?:bin|milyon))?(?:\s*(?:[-–—]|ila|ile)\s*\d[\d.,]*(?:\s*(?:bin|milyon))?)?\s*(?:TL|₺|lira|TRY|USD|EUR|dolar|euro)(?:\s+(?:kadar|civarı|civari))?`, "giu");
  const matches = [...raw.matchAll(money)];
  if (matches.length === 1) return matches[0][0];
  if (matches.length > 1) return "";
  const labelled = /(?:bütçem|butcem|bütçe|butce)\s*[:=]?\s*((?:yaklaşık\s+|yaklasik\s+|ortalama\s+|en az\s+|en fazla\s+)?\d[\d.,]*(?:\s*(?:bin|milyon))?(?:\s*(?:[-–—]|ila|ile)\s*\d[\d.,]*(?:\s*(?:bin|milyon))?)?(?:\s+(?:kadar|civarı|civari))?)/iu.exec(raw);
  return labelled?.[1] ?? "";
}
