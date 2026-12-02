/**
 * YAPAY ZEKÂ İLE TALEP ÖZETİ (kurucu, 2026-12-03).
 *
 * Kurucu kararları: özet firmaya alıcının ne istediğini, talepte ne bilindiğini
 * ve teklif vermeden önce neyin sorulması gerektiğini söyler. Talep başına bir
 * kez yazılır ve saklanır; bütün Pro firmalar aynı özeti görür; firmanın aylık
 * hakkından düşmez. Talep düzenlenirse özet yeniden yazılır. Pro dışı firmaya
 * kilitli tanıtım görünür; alıcı bu kutuyu görmez. Eski "AI özeti" kutusundaki
 * teknik satırlar (AI güveni yüzdesi, tahmini firma sayısı) kaldırıldı.
 *
 * Model bütçeyi ve iletişim bilgisini GÖRMEZ (bkz. request-facts.ts). Model
 * yine de tutar, fiyat ya da iletişim bilgisi yazarsa o satır özete girmez.
 */
import { createHash } from "node:crypto";

import { describeContactInfo } from "@/lib/membership/contact-filter";

import { MONEY, PRICE_TALK } from "./offer-draft-core";
import { callOpenAiJson, type OpenAiJsonConfig } from "./openai-json-core";

/** Kural ya da girdi biçimi değişince artırılır; saklanan özetler yeniden yazılır. */
export const REQUEST_BRIEF_VERSION = 1;

export type RequestBriefFacts = {
  title: string;
  buyerSentence: string;
  description: string;
  categoryName: string;
  place: string | null;
  quantity: string | null;
  expectations: string | null;
  fields: Array<{ label: string; value: string }>;
};

export type RequestBrief = {
  wanted: string;
  known: string[];
  toAsk: string[];
};

const SYSTEM = [
  "Sen Talepo'da teklif vermeyi düşünen bir firmaya alıcının talebini özetliyorsun. Talep kullanıcı mesajında JSON olarak verilir.",
  "Kısa ve sade yaz; Türkçe yaz.",
  "KURALLAR:",
  "1. istenen: alıcının ne istediğini tek cümleyle yaz (ürün ya da hizmet, adet, yer).",
  "2. bilinenler: talepte açıkça verilen bilgileri kısa ifadelerle yaz, en fazla beş. Talepte olmayanı yazma.",
  "3. sorulacaklar: teklif vermeden önce alıcıya sorulması gereken eksik temel bilgileri kısa ifadelerle yaz, en fazla üç (kapasite, ölçü, malzeme, model, kullanım yeri gibi). Talep bu bilgileri veriyorsa boş bırak.",
  "4. Fiyat, tutar, bütçe ve iletişim bilgisi yazma.",
  "5. Uzun ve kısa tire işareti kullanma.",
  "ÇIKTI: istenen (bir cümle), bilinenler (kısa ifadeler), sorulacaklar (kısa ifadeler).",
].join("\n");

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["istenen", "bilinenler", "sorulacaklar"],
  properties: {
    istenen: { type: "string" },
    bilinenler: { type: "array", items: { type: "string" } },
    sorulacaklar: { type: "array", items: { type: "string" } },
  },
};

const tidy = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\s*[—–]\s*/gu, ", ").replace(/\s+/gu, " ").trim().slice(0, max)
    : "";

/** Tutar, fiyat konuşması ya da iletişim bilgisi taşıyan satır özete girmez. */
const unsafe = (line: string) => MONEY.test(line) || PRICE_TALK.test(line) || describeContactInfo(line).length > 0;

export function cleanRequestBrief(raw: Record<string, unknown>): RequestBrief | null {
  const wanted = tidy(raw.istenen, 240);
  if (!wanted || unsafe(wanted)) return null;
  const list = (value: unknown, max: number) => {
    const seen = new Set<string>();
    return (Array.isArray(value) ? value : [])
      .map((item) => tidy(item, 120))
      .filter((item) => {
        const key = item.toLocaleLowerCase("tr");
        if (!item || unsafe(item) || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, max);
  };
  return { wanted, known: list(raw.bilinenler, 5), toAsk: list(raw.sorulacaklar, 3) };
}

/** Talep düzenlenince değişir; saklanan özet bu imzayla eşleşmiyorsa yeniden yazılır. */
export function requestBriefFactsHash(facts: RequestBriefFacts): string {
  return createHash("sha256").update(JSON.stringify([REQUEST_BRIEF_VERSION, facts])).digest("hex");
}

export function serializeRequestBrief(brief: RequestBrief): string {
  return JSON.stringify({ v: REQUEST_BRIEF_VERSION, ...brief });
}

export function parseRequestBrief(text: string | null | undefined): RequestBrief | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<RequestBrief>;
    if (typeof value.wanted !== "string" || !value.wanted) return null;
    const strings = (list: unknown) => (Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);
    return { wanted: value.wanted, known: strings(value.known), toAsk: strings(value.toAsk) };
  } catch {
    return null;
  }
}

export async function writeRequestBriefWith(
  config: OpenAiJsonConfig,
  facts: RequestBriefFacts,
  fetcher: typeof fetch = fetch,
): Promise<RequestBrief> {
  const user = JSON.stringify({
    talep_basligi: facts.title.slice(0, 200),
    alicinin_cumlesi: facts.buyerSentence.slice(0, 1_500),
    talep_aciklamasi: facts.description.slice(0, 1_500),
    kategori: facts.categoryName,
    yer: facts.place,
    adet: facts.quantity,
    teklifte_beklenenler: facts.expectations?.slice(0, 600) ?? null,
    ayrintilar: facts.fields.slice(0, 20).map((field) => ({ alan: field.label, deger: field.value })),
  });
  const raw = await callOpenAiJson(config, { name: "talepo_request_brief", system: SYSTEM, user, schema: SCHEMA, maxTokens: 800 }, fetcher);
  const brief = cleanRequestBrief(raw);
  if (!brief) throw new Error("empty_brief");
  return brief;
}
