/**
 * YAPAY ZEKÂ İLE TEKLİF TASLAĞI (kurucu, 2026-12-03).
 *
 * Kurucu kararları: taslak talebe madde madde cevap verir ve talepte eksik
 * olanı alıcıya kibarca sorar; dil resmi ve kısadır; firma düğmeye basınca
 * yazılır; fiyat YAZILMAZ, fiyatı firma girer; Pro dışı üyeye kilitli
 * tanıtım görünür; deneme hakkı veya Maira kredisi kullanılır.
 *
 * Model alıcının bütçesini GÖRMEZ: taslak bir fiyat ima edemesin diye girdiye
 * hiç konmaz. Model yine de tutar yazarsa o satır taslağa girmez.
 */
import { callOpenAiJson, type OpenAiJsonConfig } from "./openai-json-core";

export type OfferDraftFacts = {
  title: string;
  text: string;
  categoryName: string;
  place?: string | null;
  quantity?: string | null;
  /** Talep açıklamasının sonundaki "teklifte beklenenler" cümlesi (varsa). */
  expectations?: string | null;
  fields: Array<{ label: string; value: string }>;
};

export type OfferDraftParts = {
  opening: string;
  points: string[];
  questions: string[];
  closing: string;
};

const SYSTEM = [
  "Sen Talepo'da teklif veren bir firmanın teklif metnini yazıyorsun. Alıcının talebi kullanıcı mesajında JSON olarak verilir.",
  "Resmi ve kısa yaz; \"siz\" dili kullan; Türkçe yaz.",
  "KURALLAR:",
  "1. Talepteki her isteğe (ne istendiği, adet, yer, durum, özellikler) ayrı bir maddede karşılık ver; firmanın bunu sunabileceğini sade bir cümleyle söyle.",
  "2. Fiyat, tutar, ücret, indirim, para birimi YAZMA; bütçe sorma. Fiyatı firma teklifin fiyat alanına kendisi girer.",
  "3. Talepte olmayan bir şeyi uydurma: stok, teslim süresi, garanti, marka, model, malzeme, sertifika gibi sözler verme.",
  "4. teklifte_beklenenler için madde yazma; o bilgileri sistem, firmanın dolduracağı satırlar olarak ekler.",
  "5. Ürün seçimini değiştiren temel bir bilgi (kapasite, ölçü, malzeme, model, kullanım yeri gibi) talepte yoksa onu soran en az bir, en fazla iki kibar soru sor. Talep bu bilgileri veriyorsa soru sorma.",
  "6. Uzun ve kısa tire işareti kullanma.",
  "ÇIKTI: opening (bir cümle), points (madde cümleleri), questions (en fazla iki soru), closing (bir cümle).",
].join("\n");

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["opening", "points", "questions", "closing"],
  properties: {
    opening: { type: "string" },
    points: { type: "array", items: { type: "string" } },
    questions: { type: "array", items: { type: "string" } },
    closing: { type: "string" },
  },
};

/** Tutar içeren cümle taslağa girmez (fiyatı firma girer). */
export const MONEY = /\d[\d.,]*\s*(?:tl|₺|lira|bin\s*tl|usd|dolar|\$|€|euro|eur)(?![\p{L}])/iu;
/** Fiyat ya da bütçe konuşan madde ve soru da taslağa girmez ("Birim fiyat: …", "Bütçeniz nedir?"). */
export const PRICE_TALK = /(?<![\p{L}])(?:fiyat|tutar|ücret|indirim|bütçe)/iu;
const tidy = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\s*[—–]\s*/gu, ", ").replace(/\s+/gu, " ").trim().slice(0, max)
    : "";

/**
 * "Teklifte birim fiyat, malzeme, teslim süresi ve varsa ambalaj koşulları ayrı
 * ayrı belirtilmelidir." cümlesinden firmanın dolduracağı başlıkları çıkarır.
 * Fiyat ve tutar başlıkları çıkmaz (fiyatı firma fiyat alanına girer). Model bu
 * maddeleri ilk canlı denemede yazmadı; bu yüzden kod ekler.
 */
export function expectationSlots(sentence: string | null | undefined): string[] {
  if (!sentence) return [];
  const body = sentence
    .trim()
    .replace(/^teklif(?:te|inizde)\s+/iu, "")
    .replace(/\s*ayrı ayrı belirtilmelidir\.?$/iu, "")
    .replace(/\.$/u, "");
  const seen = new Set<string>();
  const slots: string[] = [];
  for (const part of body.split(/\s*,\s*|\s+ve\s+/u)) {
    const item = part.replace(/^varsa\s+/iu, "").trim();
    if (!item || item.length > 60 || PRICE_TALK.test(item)) continue;
    const key = item.toLocaleLowerCase("tr");
    if (seen.has(key)) continue;
    seen.add(key);
    slots.push(item.charAt(0).toLocaleUpperCase("tr") + item.slice(1));
  }
  return slots.slice(0, 6);
}

/** Modelin maddelerine, henüz yazılmamış beklenen başlıkları "Başlık: …" olarak ekler. */
export function withExpectationSlots(parts: OfferDraftParts, slots: string[]): OfferDraftParts {
  const written = parts.points.map((point) => point.toLocaleLowerCase("tr"));
  const extra = slots
    .filter((slot) => !written.some((point) => point.startsWith(`${slot.toLocaleLowerCase("tr")}:`)))
    .map((slot) => `${slot}: …`);
  return { ...parts, points: [...parts.points, ...extra] };
}

export function cleanOfferDraftParts(raw: Record<string, unknown>): OfferDraftParts {
  const list = (value: unknown, max: number) =>
    (Array.isArray(value) ? value : [])
      .map((item) => tidy(item, 300))
      .filter((item) => item && !MONEY.test(item) && !PRICE_TALK.test(item))
      .slice(0, max);
  const opening = tidy(raw.opening, 300);
  const closing = tidy(raw.closing, 300);
  return {
    opening: MONEY.test(opening) ? "" : opening,
    points: list(raw.points, 8),
    questions: list(raw.questions, 2),
    closing: MONEY.test(closing) ? "" : closing,
  };
}

export function composeOfferDraft(parts: OfferDraftParts): string {
  const blocks: string[] = [];
  if (parts.opening) blocks.push(parts.opening);
  if (parts.points.length) blocks.push(parts.points.map((point) => `• ${point}`).join("\n"));
  if (parts.questions.length) {
    blocks.push(["Teklifimizi netleştirmek için:", ...parts.questions.map((question) => `• ${question}`)].join("\n"));
  }
  if (parts.closing) blocks.push(parts.closing);
  return blocks.join("\n\n").trim();
}

export async function writeOfferDraftWith(
  config: OpenAiJsonConfig,
  facts: OfferDraftFacts,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const user = JSON.stringify({
    talep_basligi: facts.title.slice(0, 200),
    alicinin_cumlesi: facts.text.slice(0, 1_500),
    kategori: facts.categoryName,
    yer: facts.place ?? null,
    adet: facts.quantity ?? null,
    teklifte_beklenenler: facts.expectations?.slice(0, 600) ?? null,
    ayrintilar: facts.fields.slice(0, 20).map((field) => ({ alan: field.label, deger: field.value })),
  });
  const raw = await callOpenAiJson(config, { name: "talepo_offer_draft", system: SYSTEM, user, schema: SCHEMA, maxTokens: 1_200 }, fetcher);
  const draft = composeOfferDraft(withExpectationSlots(cleanOfferDraftParts(raw), expectationSlots(facts.expectations)));
  if (!draft) throw new Error("empty_draft");
  return draft;
}
