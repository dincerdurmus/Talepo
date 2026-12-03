/**
 * ÜRÜN REHBERİ (kurucu, 2026-12-03).
 *
 * Kurucunun cümlesi: "Biberon arayan kişiye montaj/kurulum gibi abuk subuk
 * seçenekler mi göstereceğiz? İnsanlara aradıkları şeyde hangi özelliklere
 * bakmaları gerektiğini bizim karşılarına çıkarmamız gerekiyor."
 *
 * Ölçüldü (438 cümle, 2026-12-03): "Satın almak mı, montaj mı, servis mi,
 * kiralama mı?" sorusu 105 cümlede çıkıyordu (biberon, emzik, mama, tencere,
 * bardak, kilim, oyuncak ayı...). Ürün olarak anlaşılan 304 talebin 154'ünde
 * ürüne özgü tek soru yoktu; yalnız marka ve durum soruluyordu.
 *
 * Bu modül iki şeyi tek yerde taşır:
 *   1. Ürünle satın almadan başka ne yapılabilir (kurulum, servis, kiralama).
 *      Hiçbiri yoksa "Talep türü" sorusu hiç sorulmaz; varsa yalnız ürüne uyan
 *      seçenekler gösterilir.
 *   2. Hazır soru listesi olmayan ürünlerde ürünün kendi özellik soruları.
 *
 * Kaynak sırası: yapay zekânın ürün için bir kez yazdığı rehber (sunucuda
 * saklanır, sayfa yükler); yoksa aşağıdaki küratörlü liste. Küratörlü liste
 * pazar verisi DEĞİLDİR; rehber gelmeden önceki ve sunucudaki varsayılandır.
 * Hazır (küratörlü) ürün soruları rehberden önce gelir; rehber onları ezmez.
 */
import { foldLabel } from "@/lib/knowledge/slug";

/**
 * Kural ya da süzgeç değişince artırılır; saklanan rehberler yeniden yazılır.
 * 2: aralık seçenekleri ("1–50") virgüle dönüşüyordu ("1, 50") ve uzun seçenek
 * sözcük ortasında kesiliyordu (canlı ölçüm, 2026-12-03, 159 ürün).
 * 3: rehber ürünü satan markaları da söyler (kurucu, 2026-12-03: "yapay
 * zekâ söylediği her markayı göstersin").
 * 4: ürünün kendi adı marka listesinden atılır (canlı ölçüm, 159 ürün).
 */
export const PRODUCT_GUIDE_VERSION = 4;

/**
 * Sayfanın rehberi yüklemesi. Önce kapalı yayınlandı; canlıda 159 ürünle
 * ölçüldü, kurucu sonucu görüp açtı (2026-12-03).
 */
export const PRODUCT_GUIDE_PAGE_ENABLED = true;

export type PurchaseIntent = "installation" | "service" | "rental";

export type ProductGuideFeature = {
  key: string;
  label: string;
  prompt: string;
  choices: string[];
};

export type ProductGuide = {
  intents: PurchaseIntent[];
  features: ProductGuideFeature[];
  /** Ürünü Türkiye'de satan markalar, bilinirlik sırasıyla (en çok sekiz). */
  brands: string[];
};

/** Rehberin ve talep türü süzgecinin geçerli olduğu ürün kökleri. */
export const PRODUCT_GUIDE_CATEGORIES: ReadonlySet<string> = new Set([
  "appliances",
  "furniture",
  "home-kitchen",
  "baby",
  "technology",
  "health",
  "machinery",
]);

/** "Satın almak mı, montaj mı..." sorusunun soruldu­ğu kökler (question-profiles). */
const INTENT_QUESTION_CATEGORIES: ReadonlySet<string> = new Set([
  "appliances",
  "furniture",
  "home-kitchen",
  "baby",
  "technology",
]);

export const FEATURE_KEY_PREFIX = "pg_";

export function productGuideKey(product: string | null | undefined): string {
  return foldLabel(String(product ?? ""))
    .replace(/[^a-z0-9 ]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 60);
}

/**
 * KÜRATÖRLÜ YEDEK (kurucu, 2026-12-03). Baş isim sonda aranır ("masa örtüsü"
 * masa değildir, "dosya dolabı" dolaptır): ürün adı listedeki sözle biter ya
 * da sözün ardından en çok dört harflik ek gelir. Kurulumu, servisi ya da
 * kiralaması gerçekten olan ürünler yazılıdır; yazılı olmayan ürünün çıplak
 * adı satın alma sayılır ve "Talep türü" sorulmaz. "Biberon tamiri" gibi
 * cümlenin kendisi söylediğinde talep türü yine cümleden okunur.
 */
const INSTALL_SERVICE: PurchaseIntent[] = ["installation", "service"];
const CURATED: Record<string, Array<[string, PurchaseIntent[]]>> = {
  appliances: [
    ...["klima", "kombi", "sofben", "termosifon", "isi pompasi", "buzdolab", "camasir makine", "bulasik makine", "kurutma makine",
      "derin dondurucu", "firin", "ocak", "davlumbaz", "aspirator", "ankastre", "ankastre set"].map((signal) => [signal, INSTALL_SERVICE] as [string, PurchaseIntent[]]),
    ["su sebili", ["installation", "service", "rental"]],
    ["su aritma", ["installation", "service", "rental"]],
    ["dikis makine", ["service"]],
  ],
  furniture: [
    ...["gardirop", "dolap", "dolab", "yatak odasi", "yemek odasi", "genc odasi", "cocuk odasi", "tv unitesi", "kitaplik", "ranza",
      "baza", "karyola", "masa", "vestiyer", "yatak odasi takim", "yemek odasi takim", "genc odasi takim", "cocuk odasi takim"].map((signal) => [signal, ["installation"]] as [string, PurchaseIntent[]]),
    ...["koltuk", "koltug", "koltuk takim", "kose takim", "kanepe", "cekyat", "berjer"].map((signal) => [signal, ["service"]] as [string, PurchaseIntent[]]),
  ],
  "home-kitchen": ["batarya", "evye", "avize", "perde", "lavabo"].map((signal) => [signal, ["installation"]] as [string, PurchaseIntent[]]),
  technology: ["televizyon", "tv", "laptop", "dizustu", "bilgisayar", "telefon", "tablet", "yazici", "projeksiyon", "guvenlik kamera",
    "kamera sistemi", "sunucu"].map((signal) => [signal, ["service"]] as [string, PurchaseIntent[]]),
};

function endsWithHead(product: string, signal: string): boolean {
  if (!product || !signal) return false;
  const escaped = signal.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(`(?:^|\\s)${escaped}[a-z]{0,4}$`, "u").test(product);
}

export function curatedPurchaseIntents(categoryId: string, product: string | null | undefined): PurchaseIntent[] {
  const key = productGuideKey(product);
  const found = new Set<PurchaseIntent>();
  for (const [signal, intents] of CURATED[categoryId] ?? []) {
    if (endsWithHead(key, signal)) for (const intent of intents) found.add(intent);
  }
  return [...found];
}

/* --------------------------- kayıt defteri --------------------------- */

type GuideStore = Map<string, ProductGuide>;

function store(): GuideStore {
  const holder = globalThis as unknown as { __talepoProductGuides?: GuideStore };
  holder.__talepoProductGuides ??= new Map();
  return holder.__talepoProductGuides;
}

const storeKey = (categoryId: string, product: string | null | undefined) => `${categoryId}|${productGuideKey(product)}`;

export function setProductGuide(categoryId: string, product: string, guide: ProductGuide | null): void {
  const key = storeKey(categoryId, product);
  if (!productGuideKey(product)) return;
  if (guide) store().set(key, guide);
  else store().delete(key);
}

export function getProductGuide(categoryId: string, product: string | null | undefined): ProductGuide | null {
  if (!productGuideKey(product)) return null;
  return store().get(storeKey(categoryId, product)) ?? null;
}

export function clearProductGuides(): void {
  store().clear();
}

/* ------------------------------ kararlar ------------------------------ */

/**
 * Ürünle satın almadan başka ne yapılabilir. Küratörlü liste ile yapay
 * zekânın rehberi birleşir: rehber yeni bir iş EKLEYEBİLİR, listedekini
 * SİLEMEZ. Canlı ölçüm (2026-12-03, 159 ürün): rehber biberon, emzik, mama,
 * tencere, bardak, kilim, oyuncak ayıda hiçbir iş söylemedi (doğru), ama
 * buzdolabı ve çamaşır makinesinde de söylemedi; kurucunun bu ürünlerde
 * sorulsun kararı (K21) rehberle kaybolmasın diye silme yetkisi yoktur.
 * Teknolojide rehber okunmaz: orada talep türü yazılım, donanım ve destek
 * ayrımıdır ve rehber "e-ticaret sitesi"ne kurulum ve servis yazıyordu.
 */
export function purchaseIntentsFor(categoryId: string, product: string | null | undefined): PurchaseIntent[] {
  const curated = curatedPurchaseIntents(categoryId, product);
  /* Teknolojide talep türünün kurulum değeri yoktur; kurulum orada bakım ve destek olarak sorulur. */
  if (categoryId === "technology") return curated.length ? ["service"] : [];
  const guide = getProductGuide(categoryId, product);
  const order: PurchaseIntent[] = ["installation", "service", "rental"];
  const found = new Set<PurchaseIntent>([...curated, ...(guide?.intents ?? [])]);
  return order.filter((intent) => found.has(intent));
}

/**
 * "Satın almak mı, yoksa montaj, servis ya da kiralama mı?" (ve teknolojideki
 * karşılığı) yalnız ürünle satın almadan başka bir şey yapılabiliyorsa sorulur.
 * Öteki köklerin talep türü sorusu (otomotiv, makine) bu karardan etkilenmez.
 */
export function intentQuestionApplies(categoryId: string, product: string | null | undefined): boolean {
  if (!INTENT_QUESTION_CATEGORIES.has(categoryId)) return true;
  return purchaseIntentsFor(categoryId, product).length > 0;
}

/**
 * Soruda gösterilecek talep türü değerleri; `null` süzgeç yok demektir.
 * Satın alma her zaman durur; yedek parça yalnız kurulumu ya da servisi olan
 * dayanıklı üründe; teknolojide yazılım seçeneği yalnız ürünün kendisi bir
 * yazılım değilken düşer (yazılım talebi cümleden zaten okunur).
 */
export function allowedNeedTypeValues(categoryId: string, product: string | null | undefined): string[] | null {
  if (!INTENT_QUESTION_CATEGORIES.has(categoryId)) return null;
  const intents = purchaseIntentsFor(categoryId, product);
  if (categoryId === "technology") return ["hardware", ...(intents.length ? ["service"] : [])];
  const allowed = ["product", ...intents];
  if (intents.includes("installation") || intents.includes("service")) allowed.push("part");
  return allowed;
}

/* --------------------------- rehber temizliği --------------------------- */

const BANNED_FEATURE = /marka|model|durum|sifir|ikinci el|adet|miktar|butce|fiyat|ucret|konum|sehir|ilce|teslim|kargo|odeme|taksit|garanti/u;
const PRICE = /\d[\d.\s]*\s*(?:tl|try|₺|lira|usd|\$|eur|€)/iu;

function tidy(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const text = value
    /* Aralık işareti kısa çizgi olur ("1–50" → "1-50"); öteki uzun ve kısa tire virgül olur. */
    .replace(/(\d)\s*[—–]\s*(\d)/gu, "$1-$2")
    .replace(/\s*[—–]\s*/gu, ", ")
    .replace(/\s+/gu, " ")
    .trim();
  /* Sınırı aşan metin kesilmez, atılır: sözcük ortasında kesilmiş seçenek yanlış bir seçenektir. */
  return text.length <= max ? text : "";
}

export function featureKeyFor(label: string): string {
  return `${FEATURE_KEY_PREFIX}${foldLabel(label).replace(/[^a-z0-9]+/gu, "_").replace(/^_+|_+$/gu, "").slice(0, 32)}`;
}

/**
 * Modelin cevabını süzer: marka, durum, adet, bütçe, yer ve teslim zaten
 * ortak sorulardır, rehbere girmez. Fiyat taşıyan seçenek atılır. Soru başına
 * iki ile beş seçenek, rehber başına en çok üç özellik.
 */
/**
 * MARKA SÜZGECİ (kurucu, 2026-12-03: "yapay zekâ söylediği her markayı
 * göstersin"). Kurucu katalog dışı markanın onaysız gösterilmesini seçti;
 * süzgeç yalnız biçimi denetler: mağaza ve pazar yeri adı, "diğer" ya da
 * "yerli üretim" gibi marka olmayan sözler ve sayı atılır, yazım katalogda
 * varsa kataloğunki kullanılır, en çok sekiz marka kalır.
 * 2026-12-03 taramasında (951 ürün, 1.595 ad) marka diye gelen "İthalatçı",
 * "Mobiliya", "Vantilatör", "Kaymaz Halı Altı" ve iki site adı eklendi.
 * Kayıtlı rehberler okunurken de bu süzgeçten geçer.
 */
const NOT_A_BRAND = /^(diger|muadil|yerli|yerli uretim|ithal|markasiz|fark etmez|trendyol|hepsiburada|n11|amazon|mediamarkt|media markt|teknosa|vatan|vatan bilgisayar|ciceksepeti|e-bebek|ebebek|koctas|bauhaus|a101|bim|sok|migros|carrefour|carrefoursa|ithalatci|ithalat|uretici|toptanci|mobilya|mobiliya|vantilator|kaymaz hali alti)$/u;
/* İnternet adresi mağazadır, marka değildir: taramada "Masajkoltuklari.com" ve "Supplementler.com" geldi (2026-12-03). */
const LOOKS_LIKE_SITE = /\.(com|net|org|com\.tr)$/iu;

export function cleanBrandList(raw: unknown, spell?: (name: string) => string | null, product?: string | null): string[] {
  /* Ürünün kendi adı marka değildir: canlıda "süt sağım makinesi" markası olarak "Süt sağım makinesi" geldi. */
  const productKey = productGuideKey(product);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const name = tidy(item, 30).replace(/[.,;:!?]+$/u, "");
    const folded = foldLabel(name);
    if (name.length < 2 || !/\p{L}/u.test(name) || NOT_A_BRAND.test(folded) || LOOKS_LIKE_SITE.test(name) || seen.has(folded)) continue;
    if (productKey && productGuideKey(name) === productKey) continue;
    seen.add(folded);
    out.push(spell?.(name) ?? name);
    if (out.length >= 8) break;
  }
  return out;
}

export function cleanProductGuide(raw: unknown, spell?: (name: string) => string | null, product?: string | null): ProductGuide | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { intents?: unknown; features?: unknown; brands?: unknown };
  const intents = (Array.isArray(value.intents) ? value.intents : []).filter(
    (item): item is PurchaseIntent => item === "installation" || item === "service" || item === "rental",
  );
  const seenKeys = new Set<string>();
  const features: ProductGuideFeature[] = [];
  for (const item of Array.isArray(value.features) ? value.features : []) {
    if (!item || typeof item !== "object") continue;
    const feature = item as { label?: unknown; prompt?: unknown; choices?: unknown };
    const label = tidy(feature.label, 28);
    let prompt = tidy(feature.prompt, 90);
    if (label.length < 2 || BANNED_FEATURE.test(foldLabel(label))) continue;
    if (prompt.length < 5) prompt = `${label} tercihiniz nedir?`;
    if (!prompt.endsWith("?")) prompt = `${prompt.replace(/[.!]+$/u, "")}?`;
    const seenChoices = new Set<string>();
    const choices = (Array.isArray(feature.choices) ? feature.choices : [])
      .map((choice) => tidy(choice, 48))
      .filter((choice) => {
        const folded = foldLabel(choice);
        if (!choice || PRICE.test(choice) || seenChoices.has(folded) || /^(fark etmez|bilmiyorum|diger)$/u.test(folded)) return false;
        seenChoices.add(folded);
        return true;
      })
      .slice(0, 5);
    if (choices.length < 2) continue;
    const key = featureKeyFor(label);
    if (key.length <= FEATURE_KEY_PREFIX.length || seenKeys.has(key)) continue;
    seenKeys.add(key);
    features.push({ key, label, prompt, choices });
    if (features.length >= 3) break;
  }
  return { intents: [...new Set(intents)], features, brands: cleanBrandList(value.brands, spell, product) };
}

export function serializeProductGuide(guide: ProductGuide): string {
  return JSON.stringify({ v: PRODUCT_GUIDE_VERSION, ...guide });
}

export function parseProductGuide(text: string | null | undefined): ProductGuide | null {
  if (!text) return null;
  try {
    return cleanProductGuide(JSON.parse(text));
  } catch {
    return null;
  }
}
