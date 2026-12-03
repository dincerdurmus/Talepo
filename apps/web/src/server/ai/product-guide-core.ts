/**
 * YAPAY ZEKÂ İLE ÜRÜN REHBERİ (kurucu, 2026-12-03).
 *
 * Kurucu: "İnsanlara aradıkları şeyde hangi özelliklere bakmaları gerektiğini
 * bizim karşılarına çıkarmamız gerekiyor; gerekiyorsa yapay zekâya bağla."
 *
 * Model yalnız ürün adını ve kategori adını görür; kişinin cümlesi, bütçesi,
 * yeri ve iletişim bilgisi modele gitmez. Bu yüzden rehber ürün başına bir kez
 * yazılır ve herkes için saklanır. Model iki şey söyler: ürünle satın almadan
 * başka ne yapılabilir (kurulum, servis, kiralama) ve teklif verecek firmanın
 * bilmesi gereken en fazla üç özellik, her biri için iki ile beş seçenek.
 * Süzgeç (product-guide.ts) marka, durum, adet, bütçe, yer ve fiyatı özellik
 * sorusu olarak rehbere sokmaz; ortak sorular zaten onları sorar. Markalar
 * ayrı listede gelir ve marka sorusunun seçenekleri olur (2026-12-03).
 */
import { catalogBrandSpelling } from "@/lib/knowledge/product-brands";
import { cleanProductGuide, productGuideKey, type ProductGuide } from "@/lib/request-composer/v2/product-guide";

import { callOpenAiJson, type OpenAiJsonConfig } from "./openai-json-core";

const SYSTEM = [
  "Sen Talepo'nun ürün rehberisin. Talepo'da alıcı ihtiyacını yazar, firmalar teklif verir.",
  "Sana bir ürün adı ve kategorisi verilir. Alıcının doğru teklif alması için o üründe hangi özellikleri belirtmesi gerektiğini söyle.",
  "KURALLAR:",
  "1. ozellikler: firmanın doğru fiyat verebilmesi için bilmesi gereken en önemli özellikler, en fazla üç, önem sırasıyla (ölçü, kapasite, hacim, malzeme, güç, tip, kullanım yeri, yaş aralığı gibi).",
  "2. Her özellik için kısa bir ad (bir iki sözcük), alıcıya sorulacak kısa bir soru ve o üründe gerçekten satılan iki ile beş seçenek yaz. Seçenekler kısa olsun.",
  "3. Marka, model, sıfır mı ikinci el mi, adet, bütçe, fiyat, konum, teslimat ve garanti sorma; onları sistem ayrıca soruyor.",
  "4. diger_isler: bu ürünle satın almadan başka ne yaygın olarak istenir? Yalnız gerçekten yaygınsa yaz: installation (kurulum, montaj), service (bakım, servis, tamir, döşeme), rental (kiralama). Biberon, tencere, bardak, kıyafet, mama gibi ürünlerde boş bırak.",
  "5. markalar: bu ürünü Türkiye'de gerçekten üreten ya da satan bilinen markalar, en bilinenden başlayarak, en fazla sekiz. Yalnız bu ürünü yapan markaları yaz; aynı kategoride olup bu ürünü yapmayanları yazma (biberon için mama markası, bıçak için kahve makinesi markası yazma). Mağaza ve pazar yeri adı yazma. Emin olmadığın markayı yazma; emin değilsen az yaz ya da boş bırak.",
  "6. Ürün adı anlamsızsa ya da bir ürün değilse bütün listeleri boş bırak. Ürün bir hizmetse markaları boş bırak.",
  "7. Türkçe yaz. Uzun ve kısa tire işareti kullanma.",
].join("\n");

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["diger_isler", "ozellikler", "markalar"],
  properties: {
    markalar: { type: "array", items: { type: "string" } },
    diger_isler: { type: "array", items: { type: "string", enum: ["installation", "service", "rental"] } },
    ozellikler: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ad", "soru", "secenekler"],
        properties: {
          ad: { type: "string" },
          soru: { type: "string" },
          secenekler: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

export function productGuideRequest(categoryName: string, product: string): string {
  return JSON.stringify({ urun: product.trim().slice(0, 60), kategori: categoryName.slice(0, 60) });
}

export function readProductGuideResponse(raw: Record<string, unknown>, product?: string): ProductGuide | null {
  const features = (Array.isArray(raw.ozellikler) ? raw.ozellikler : []).map((item) => {
    const feature = (item ?? {}) as Record<string, unknown>;
    return { label: feature.ad, prompt: feature.soru, choices: feature.secenekler };
  });
  return cleanProductGuide({ intents: raw.diger_isler, features, brands: raw.markalar }, catalogBrandSpelling, product);
}

/** Ürün adı rehbere uygun mu: harf taşımalı, en çok beş sözcük ve altmış harf. */
export function isGuideableProduct(product: string): boolean {
  const key = productGuideKey(product);
  return key.replace(/[^a-z]/gu, "").length >= 3 && key.split(" ").length <= 5 && product.trim().length <= 60;
}

export async function writeProductGuideWith(
  config: OpenAiJsonConfig,
  input: { categoryName: string; product: string },
  fetcher: typeof fetch = fetch,
): Promise<ProductGuide> {
  const raw = await callOpenAiJson(
    config,
    { name: "talepo_product_guide", system: SYSTEM, user: productGuideRequest(input.categoryName, input.product), schema: SCHEMA, maxTokens: 700 },
    fetcher,
  );
  const guide = readProductGuideResponse(raw, input.product);
  if (!guide) throw new Error("empty_guide");
  return guide;
}
