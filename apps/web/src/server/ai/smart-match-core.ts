/**
 * YAPAY ZEKÂ İLE AKILLI EŞLEŞTİRME (kurucu, 2026-12-03).
 *
 * Kurucu kararları: akıllı eşleştirme yalnız SIRALAR, hiçbir talebi gizlemez;
 * önce Talepler sayfasındaki "Size uygun" sekmesinde çalışır; her firma ve
 * talep için uyum bir kez hesaplanıp saklanır, firmanın aylık hakkından düşmez,
 * firma tanıtımını değiştirirse yeniden hesaplanır; üstteki kartlarda uyumun
 * kısa nedeni yazar.
 *
 * Model firmanın tanıtımını, kategorilerini, takip kelimelerini ve şehrini;
 * talebin başlığını, cümlesini, kategorisini ve şehrini görür. Bütçe ve
 * iletişim bilgisi görmez. Talepler modele sıra numarasıyla gider; model
 * kimlik uyduramaz.
 */
import { createHash } from "node:crypto";

import { describeContactInfo } from "@/lib/membership/contact-filter";

import { MONEY, PRICE_TALK } from "./offer-draft-core";
import { callOpenAiJson, type OpenAiJsonConfig } from "./openai-json-core";

/** Kural ya da girdi değişince artırılır; saklanan uyumlar yeniden hesaplanır. */
export const SMART_MATCH_VERSION = 1;
/** Bir çağrıda okunan en çok talep. */
export const SMART_MATCH_BATCH = 20;
/** Kartta neden satırı bu puandan itibaren yazar. */
export const SMART_MATCH_REASON_FROM = 60;

export type FitProfile = {
  companyName: string;
  description: string;
  categoryNames: string[];
  keywords: string[];
  city: string | null;
};

export type FitRequest = {
  title: string;
  sentence: string;
  categoryName: string;
  city: string | null;
};

export type Fit = { score: number; reason: string };

const SYSTEM = [
  "Sen Talepo'da bir firmaya açık talepleri sıralıyorsun. Firmanın tanıtımı, kategorileri, takip kelimeleri ve şehri ile numaralı talepler kullanıcı mesajında JSON olarak verilir.",
  "KURALLAR:",
  "1. Her talep için firmanın bu talebe gerçekten teklif verebilme uyumunu 0 ile 100 arasında puanla. Tanıtımda karşılığı olan ürün ya da hizmet yüksek, yalnız kategori benzerliği orta, ilgisiz talep düşük puan alır.",
  "2. neden: firmaya hitap eden tek kısa cümle (örnek: \"Tanıtımınızdaki kartvizit baskısıyla örtüşüyor.\"). Tanıtımda olmayan bir şeyi uydurma.",
  "3. Fiyat, bütçe ve iletişim bilgisi yazma. Uzun ve kısa tire işareti kullanma.",
  "ÇIKTI: sonuclar listesi; her öğede no (talebin numarası), puan, neden.",
].join("\n");

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sonuclar"],
  properties: {
    sonuclar: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["no", "puan", "neden"],
        properties: { no: { type: "integer" }, puan: { type: "integer" }, neden: { type: "string" } },
      },
    },
  },
};

export function fitProfileHash(profile: FitProfile): string {
  return createHash("sha256").update(JSON.stringify([SMART_MATCH_VERSION, profile])).digest("hex");
}

/** Talep düzenlenince değişir (başlık ya da açıklama). */
export function fitRequestHash(request: { title: string; description: string }): string {
  return createHash("sha256").update(JSON.stringify([request.title, request.description])).digest("hex");
}

/** Tanıtım ya da takip kelimesi yoksa sıralama yapılmaz; kurallı sıra kalır. */
export function canRankWith(profile: FitProfile): boolean {
  return profile.description.trim().length >= 20 || profile.keywords.length > 0;
}

export function cleanFits(raw: Record<string, unknown>, count: number): Map<number, Fit> {
  const fits = new Map<number, Fit>();
  for (const item of Array.isArray(raw.sonuclar) ? raw.sonuclar : []) {
    if (!item || typeof item !== "object") continue;
    const { no, puan, neden } = item as { no?: unknown; puan?: unknown; neden?: unknown };
    if (typeof no !== "number" || !Number.isInteger(no) || no < 1 || no > count || fits.has(no)) continue;
    if (typeof puan !== "number" || !Number.isFinite(puan)) continue;
    let reason = typeof neden === "string" ? neden.replace(/\s*[—–]\s*/gu, ", ").replace(/\s+/gu, " ").trim().slice(0, 140) : "";
    if (MONEY.test(reason) || PRICE_TALK.test(reason) || describeContactInfo(reason).length > 0) reason = "";
    fits.set(no, { score: Math.max(0, Math.min(100, Math.round(puan))), reason });
  }
  return fits;
}

export async function writeFitsWith(
  config: OpenAiJsonConfig,
  profile: FitProfile,
  requests: FitRequest[],
  fetcher: typeof fetch = fetch,
): Promise<Map<number, Fit>> {
  const batch = requests.slice(0, SMART_MATCH_BATCH);
  const user = JSON.stringify({
    firma: {
      ad: profile.companyName.slice(0, 120),
      tanitim: profile.description.slice(0, 1_500),
      kategoriler: profile.categoryNames.slice(0, 12),
      takip_kelimeleri: profile.keywords.slice(0, 20),
      sehir: profile.city,
    },
    talepler: batch.map((request, index) => ({
      no: index + 1,
      baslik: request.title.slice(0, 160),
      cumle: request.sentence.slice(0, 300),
      kategori: request.categoryName,
      sehir: request.city,
    })),
  });
  const raw = await callOpenAiJson(config, { name: "talepo_smart_match", system: SYSTEM, user, schema: SCHEMA, maxTokens: 1_500 }, fetcher);
  return cleanFits(raw, batch.length);
}

/**
 * YALNIZ SIRALAR, GİZLEMEZ. Puanı olan talepler puana göre öne gelir; puanı
 * henüz olmayanlar eski sıralarıyla arkadan gelir. Hiçbir satır düşmez.
 */
export function orderBySmartFit<T extends { id: string }>(rows: readonly T[], fits: ReadonlyMap<string, Fit>): T[] {
  return rows
    .map((row, index) => ({ row, index, score: fits.get(row.id)?.score ?? -1 }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.row);
}
