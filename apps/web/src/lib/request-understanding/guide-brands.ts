/**
 * YAZILAN MARKAYI TANIMA: ÜRÜN REHBERİNİN MARKALARI (kurucu, 2026-12-03).
 *
 * Kurucu: "İnsan oraya yazdığı zaman marka olarak bilelim, yazmadıkları
 * zaman da marka sorduğumuzda orada gözüksün." İkinci yarı ürün rehberiyle
 * geldi (product-guide.ts). Bu modül birinci yarıdır: ölçüldü, yapay zekânın
 * 159 üründe saydığı 477 markanın 358'i katalogda yoktu ve "omron tansiyon
 * aleti", "vaillant kombi", "medela göğüs pompası" yazınca marka tanınmıyordu.
 *
 * Katalog marka listeleri kategori kararına da girer (marka adı kök
 * işaretidir); binlerce yeni adı oraya eklemek yönlendirmeyi bozar. Bu liste
 * bu yüzden AYRI ve daha düşük yetkilidir:
 *   - Kategori kararına hiç girmez. Marka yalnız kök belli olduktan sonra ve
 *     katalog bir marka bulamadıysa aranır.
 *   - Marka yalnız yapay zekânın o markayı saydığı kökte tanınır: "logo"
 *     muhasebe programında markadır, "logo tasarımı" hizmetinde değildir.
 *   - Günlük sözcük olan adlar (aşağıdaki liste ve ürün ağacındaki sözcükler)
 *     hiç tanınmaz; seçenek olarak görünmeye devam ederler.
 *   - Ad bütün sözcük olarak eşleşir; kesme işaretiyle ek alabilir.
 *
 * Liste boşsa motor bugünkü gibi çalışır (doğrulayıcılar boş listeyle koşar).
 * Kaynak pazar verisi değildir: yapay zekânın ürün rehberidir.
 */
import { foldLabel } from "@/lib/knowledge/slug";
import { ensureTaxonomyLoaded, listAllTaxonomyNodes } from "@/lib/taxonomy/registry";

export type GuideBrand = { name: string; roots: string[] };

const REGISTRY_KEY = "__talepoGuideBrands";

type Compiled = { name: string; key: string; roots: ReadonlySet<string>; words: number };
type Registry = { byFirstWord: Map<string, Compiled[]>; size: number };

/** Karşılaştırma biçimi: kesme işareti ve nokta düşer ("Dr. Brown's" → "dr browns"). */
export function guideBrandKey(value: string): string {
  return foldLabel(String(value ?? ""))
    .replace(/['’`.]/gu, "")
    .replace(/[^a-z0-9+&]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * CÜMLEDE MARKA DİYE OKUNMAYAN ADLAR. Elle seçilmiş listedir, pazar verisi
 * değildir. Kaynak: 2026-12-03 taraması (ürün ağacındaki 951 ürün için yapay
 * zekânın saydığı 1.595 marka adı tek tek okundu). Buradaki ad marka sorusunda
 * seçenek olarak görünmeye devam eder; yalnız yazılan cümlede marka sayılmaz,
 * çünkü cümlede başka anlamı vardır ("kare masa", "mobil vinç", "ünlü marka",
 * "50 mikron", "zoom lens", "seni").
 */
const EVERYDAY_WORDS: ReadonlySet<string> = new Set([
  /* Taramada marka olarak gelen, cümlede başka anlamı da olan adlar. */
  "jumbo", "dolu", "borcam", "nehir", "hisar", "jack", "crown", "optimum", "medi", "koleksiyon", "dogrular", "kraft", "lav", "bambi",
  "celik", "cilek", "dark", "dede", "dizayn", "elma", "flex", "flow", "form", "imaj", "kafa", "kama", "kare", "karma", "kiwi", "kurt",
  "lava", "micro", "mikron", "minder", "mobil", "next", "papatya", "pilot", "quick", "rakle", "solo", "unlu", "universal", "wellness",
  "zoom", "item", "seni", "kum", "kas", "ona", "ufo", "sma", "merinos", "okuma", "bahcivan", "mechanic", "ugur", "saray", "hero",
  /* Taramada marka diye gelen ama marka olmayan sözler (seçenekten de düşer: product-guide.ts NOT_A_BRAND). */
  "ithalatci", "mobiliya", "vantilator", "kaymaz", "alti",
  /* Taramada görülmedi; bilinen iki anlamlı yerli marka adları. */
  "logo", "mikro",
  /* Çok sözcüklü adlarda ayırt edici sayılmayan genel sözcükler ("Baby Plus", "Garden Life", "Çelik Halat"). */
  "comfort", "plus", "home", "baby", "life", "star", "smart", "pro", "max", "mini", "ideal", "master", "standart", "class", "elit",
  "elite", "royal", "premium", "modern", "klasik", "makina", "makine", "mobilya", "medikal", "ofis", "tarim", "yatak", "hali", "porselen",
  "teknik", "electric", "elektrik", "group", "grup", "technology", "solutions", "equipment", "dental", "medical", "healthcare",
  "trafo", "kablo", "civata", "enerji", "energy", "solar", "gunes", "plastik", "banyo", "mutfak", "kaynak", "design", "toys", "garden",
  "safety", "traktor", "boya", "kilit", "raf", "tekstil", "yalitim", "aluminyum", "halat", "metal", "work", "open", "data", "trading",
]);

/**
 * Ürün ağacının sözcükleri: marka adı bunlardan biriyse yazılan cümlede marka
 * diye okunmaz ("Borcam" ağaçta "Fırın kabı / borcam" olarak geçer). İlk
 * kullanımda ağaçtan kurulur; tarayıcıda ve sunucuda aynıdır.
 */
let vocabularyCache: Set<string> | null = null;

function vocabulary(): ReadonlySet<string> {
  if (vocabularyCache) return vocabularyCache;
  const set = new Set<string>();
  try {
    ensureTaxonomyLoaded();
    for (const node of listAllTaxonomyNodes()) {
      for (const part of guideBrandKey(node.canonicalName).split(" ")) if (part.length >= 2) set.add(part);
    }
  } catch {
    /* Ağaç yüklenemezse yalnız seçilmiş liste uygulanır. */
  }
  vocabularyCache = set;
  return set;
}

/**
 * Bir ad yazılan cümlede marka diye okunabilir mi. Tek sözcüklü ad en az üç
 * harf taşır, günlük sözcük değildir ve ürün ağacında sözcük olarak geçmez.
 * Çok sözcüklü adın en az bir sözcüğü ayırt edici olmalıdır.
 */
export function isRecognizableGuideBrand(name: string): boolean {
  const key = guideBrandKey(name);
  if (!key || key.length > 40) return false;
  const words = key.split(" ");
  const known = vocabulary();
  const plain = (word: string) => EVERYDAY_WORDS.has(word) || known.has(word);
  if (words.length === 1) {
    const word = words[0]!;
    return word.replace(/[^a-z]/gu, "").length >= 3 && !plain(word);
  }
  return words.some((word) => word.length >= 3 && !plain(word));
}

export function setGuideBrands(brands: readonly GuideBrand[]): void {
  const byFirstWord = new Map<string, Compiled[]>();
  let size = 0;
  for (const brand of brands) {
    if (!brand?.name || !Array.isArray(brand.roots) || brand.roots.length === 0) continue;
    if (!isRecognizableGuideBrand(brand.name)) continue;
    const key = guideBrandKey(brand.name);
    const first = key.split(" ")[0]!;
    const list = byFirstWord.get(first) ?? [];
    if (list.some((item) => item.key === key)) continue;
    list.push({ name: brand.name, key, roots: new Set(brand.roots), words: key.split(" ").length });
    list.sort((a, b) => b.words - a.words || b.key.length - a.key.length);
    byFirstWord.set(first, list);
    size += 1;
  }
  (globalThis as Record<string, unknown>)[REGISTRY_KEY] = { byFirstWord, size } satisfies Registry;
}

export function guideBrandCount(): number {
  return ((globalThis as Record<string, unknown>)[REGISTRY_KEY] as Registry | undefined)?.size ?? 0;
}

/**
 * Cümlede, verilen kökte tanınan TEK bir rehber markası geçiyorsa onu döner.
 * Aynı yerde en uzun ad kazanır. Kişi iki ayrı marka saydıysa ("wee baby veya
 * tommee tippee") tek markaya indirilmez; katalog markalarındaki kuralın aynısı.
 */
export function matchGuideBrand(text: string, categoryId: string | null | undefined): string | null {
  const registry = (globalThis as Record<string, unknown>)[REGISTRY_KEY] as Registry | undefined;
  if (!registry || registry.size === 0 || !categoryId) return null;
  const raw = String(text ?? "");
  /* İki okuma: kesme işaretli ek düşer ("omron'un", "bosch'tan") ya da kesme işareti adın parçasıdır ("dr brown's"). */
  const readings = [
    guideBrandKey(raw.replace(/['’`]\p{L}{1,5}(?![\p{L}\p{N}])/gu, "")),
    guideBrandKey(raw),
  ];
  const found = new Set<string>();
  for (const reading of readings) {
    const words = reading.split(" ");
    for (let index = 0; index < words.length; index += 1) {
      const candidates = registry.byFirstWord.get(words[index]!);
      if (!candidates) continue;
      for (const candidate of candidates) {
        if (!candidate.roots.has(categoryId)) continue;
        if (words.slice(index, index + candidate.words).join(" ") !== candidate.key) continue;
        found.add(candidate.name);
        index += candidate.words - 1;
        break;
      }
    }
  }
  return found.size === 1 ? [...found][0]! : null;
}

export const GUIDE_BRAND_EVIDENCE = "guide-brand";
