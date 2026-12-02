/**
 * YAPAY ZEKÂ İLE FİRMA KURULUMU (kurucu, 2026-12-03).
 *
 * Kurucu kararları: kurulum yalnız firmanın kendi yazdığı tanıtımı okur;
 * hizmet kategorilerini ve uyarılar için takip kelimelerini önerir; öneriler
 * firma kaydet'e basınca geçerli olur; yalnız Pro firmaya açıktır ve aylık 300
 * haktan düşer, Pro olmayan firma kilitli tanıtım görür.
 *
 * Model yalnız listedeki kategorilerden seçebilir; listede olmayan bir ad
 * öneriye girmez. Takip kelimeleri talep metninde "içerir" diye arandığı için
 * çok kısa ya da çok genel kelime (ürün, hizmet, satış) öneriye girmez: her
 * talebe eşleşip firmaya gereksiz bildirim gönderirdi.
 */
import { describeContactInfo } from "@/lib/membership/contact-filter";

import { MONEY, PRICE_TALK } from "./offer-draft-core";
import { callOpenAiJson, type OpenAiJsonConfig } from "./openai-json-core";

export type CompanySetupFacts = {
  companyName: string;
  description: string;
  categories: Array<{ slug: string; name: string; description: string | null }>;
};

export type CompanySetupSuggestion = {
  categorySlugs: string[];
  keywords: string[];
};

/** Tanıtım bundan kısaysa öneri yazılmaz; firma önce tanıtımını yazar. */
export const COMPANY_SETUP_MIN_DESCRIPTION = 20;
export const COMPANY_SETUP_MAX_CATEGORIES = 4;
export const COMPANY_SETUP_MAX_KEYWORDS = 8;

const SYSTEM = [
  "Sen Talepo'da bir firmanın hesabını kuruyorsun. Talepo'da alıcılar ihtiyacını yazar, firmalar teklif verir. Firmanın adı, kendi yazdığı tanıtımı ve Talepo'nun kategori listesi kullanıcı mesajında JSON olarak verilir.",
  "KURALLAR:",
  "1. kategoriler: firmanın tanıtımına göre hangi kategorilerden talep alması gerektiğini seç. Yalnız listedeki slug değerlerini yaz; en fazla dört; tanıtımda karşılığı olmayan kategoriyi seçme.",
  "2. kelimeler: alıcıların talep yazarken kullanacağı kısa ürün ya da hizmet adlarını yaz (bir ya da iki kelime, en fazla sekiz). Örnek: kartvizit, broşür, karton çanta, forklift kiralama.",
  "3. Çok genel kelime yazma (ürün, hizmet, satış, toptan, kaliteli, uygun fiyat). Marka ya da firma adı yazma.",
  "4. Tanıtımda olmayan bir işi uydurma. Fiyat ve iletişim bilgisi yazma.",
  "ÇIKTI: kategoriler (slug listesi), kelimeler (kısa ifadeler).",
].join("\n");

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kategoriler", "kelimeler"],
  properties: {
    kategoriler: { type: "array", items: { type: "string" } },
    kelimeler: { type: "array", items: { type: "string" } },
  },
};

/** Her talebe eşleşecek kadar genel sözcükler: takip kelimesi olamaz. */
const GENERIC_WORDS = new Set([
  "ürün", "ürünler", "hizmet", "hizmetler", "satış", "toptan", "perakende", "kaliteli", "uygun", "uygun fiyat",
  "imalat", "üretim", "tedarik", "ticaret", "malzeme", "ekipman", "sistem", "çözüm", "proje", "her türlü",
]);

const tidyKeyword = (value: unknown) =>
  typeof value === "string"
    ? value.replace(/[—–]/gu, " ").replace(/[,;|]/gu, " ").replace(/\s+/gu, " ").trim().toLocaleLowerCase("tr")
    : "";

export function cleanCompanySetup(raw: Record<string, unknown>, allowedSlugs: readonly string[]): CompanySetupSuggestion {
  const allowed = new Set(allowedSlugs);
  const categorySlugs = [
    ...new Set((Array.isArray(raw.kategoriler) ? raw.kategoriler : []).filter((slug): slug is string => typeof slug === "string" && allowed.has(slug))),
  ].slice(0, COMPANY_SETUP_MAX_CATEGORIES);

  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const item of Array.isArray(raw.kelimeler) ? raw.kelimeler : []) {
    const keyword = tidyKeyword(item);
    const letters = keyword.replace(/[^\p{L}]/gu, "");
    if (
      letters.length < 3 || keyword.length > 40 || keyword.split(" ").length > 3 || GENERIC_WORDS.has(keyword) ||
      MONEY.test(keyword) || PRICE_TALK.test(keyword) || describeContactInfo(keyword).length > 0 || seen.has(keyword)
    ) {
      continue;
    }
    seen.add(keyword);
    keywords.push(keyword);
  }
  return { categorySlugs, keywords: keywords.slice(0, COMPANY_SETUP_MAX_KEYWORDS) };
}

export async function writeCompanySetupWith(
  config: OpenAiJsonConfig,
  facts: CompanySetupFacts,
  fetcher: typeof fetch = fetch,
): Promise<CompanySetupSuggestion> {
  const user = JSON.stringify({
    firma_adi: facts.companyName.slice(0, 120),
    tanitim: facts.description.slice(0, 2_000),
    kategori_listesi: facts.categories.map((category) => ({
      slug: category.slug,
      ad: category.name,
      aciklama: category.description?.slice(0, 160) ?? null,
    })),
  });
  const raw = await callOpenAiJson(config, { name: "talepo_company_setup", system: SYSTEM, user, schema: SCHEMA, maxTokens: 600 }, fetcher);
  const suggestion = cleanCompanySetup(raw, facts.categories.map((category) => category.slug));
  if (suggestion.categorySlugs.length === 0 && suggestion.keywords.length === 0) throw new Error("empty_setup");
  return suggestion;
}
