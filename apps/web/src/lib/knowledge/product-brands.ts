/**
 * Ürün tipine göre marka listesi (kurucu, 2026-08-23).
 *
 * Kaynak: MediaMarkt envanterinden türetilmiş gerçek dağılım —
 * data/taxonomy-sources/mediamarkt-product-brands.json (42.498 ürün tarandı;
 * üreteç script depoda DEĞİLDİR, dosya çıktı olarak commit edilir).
 *
 * Neden: "aile" bazlı marka listesi mikrofon, megafon ve ses aksesuarına
 * aynı kolonu veriyordu. Marka artık ürünün kendi pazarından gelir.
 */
import productBrands from "../../../../../data/taxonomy-sources/mediamarkt-product-brands.json";
import brandProductLines from "../../../../../data/taxonomy-sources/brand-product-lines.json";

import {
  APPLIANCE_BRANDS,
  AUTOMOTIVE_BRANDS,
  BABY_BRANDS,
  FURNITURE_BRANDS,
  HOME_KITCHEN_BRANDS,
  MACHINERY_BRANDS,
  TECHNOLOGY_BRANDS,
} from "@/lib/ai/parser/brand-catalog";

import { foldWords, isAccessoryLeaf, matchesHeadPhrase, nameFragments } from "./head-noun";

type ProductBrandFile = {
  source: string;
  productTypes: Record<string, { total: number; brands: string[] }>;
};

const DATA = productBrands as ProductBrandFile;

/**
 * Bu modülün ürettiği kolonun kaynağı GERÇEK PAZAR VERİSİ. Küratörlü
 * listelerle (harvest-brands.ts) aynı statüde durmaması için kolon bu değerle
 * işaretlenir — bkz. browse.ts / HybridComposerPanels.
 */
export const MARKET_BRAND_SOURCE = "mediamarkt" as const;

/**
 * Taksonomi yaprağının adı → MediaMarkt ürün tipi anahtarı.
 *
 * İki kural (kurucu denetimi, 2026-08-23):
 *  - Kelime sınırı zorunlu: "oluklu kutu" ÜTÜ değildir, "fırın kabı" FIRIN
 *    değildir. Alt-dize eşleşmesi saçma marka kolonları üretiyordu.
 *  - Kategori kapsamı: "monitör" yalnız teknolojide bilgisayar monitörüdür;
 *    sağlıktaki "hasta monitörü" bilgisayar markası almaz.
 */
type BrandRule = {
  /** Kelime dizisi kalıpları — tam kelime eşleşir, alt-dize eşleşmez. */
  words: string[];
  type: string;
  /** Yalnız bu kategorilerde geçerli (yoksa: her kategoride). */
  cats?: string[];
  /** Adda bu niteleyicilerden biri varsa kural uygulanmaz (ürün başka bir pazardır). */
  rejectQualifiers?: string[];
};

const TECH = ["technology"];
/**
 * `home-kitchen` bugün ÖLÜ bir kapsam girdisidir ve bilerek duruyor (kurucu,
 * 2026-08-23: "sil deme, neden ölü olduğunu yaz"). Ölçüm: aşağıdaki HOME
 * kurallarının hiçbiri tek bir ev & mutfak yaprağını tutmuyor — o kategorideki
 * yakın adlar aksesuar ("Buzdolabı Magnetleri") ya da kap ("Fırın kabı")
 * olduğu için baş isim kuralında zaten düşüyor. Girdi kaldırılırsa, ev & mutfak
 * ağacına ileride gerçek bir beyaz eşya yaprağı eklendiğinde (ankastre fırın,
 * ankastre ocak) kolon sessizce açılmaz ve bunu kimse fark etmez. Kapsam
 * durduğu sürece o gün kolon kendiliğinden doğru davranır.
 */
const HOME = ["appliances", "home-kitchen"];

const RULES: BrandRule[] = [
  // —— Ses / görüntü ——
  { words: ["soundbar"], type: "soundbar", cats: TECH },
  { words: ["kulaklik", "kulak ici kulaklik"], type: "kulaklik", cats: TECH },
  { words: ["megafon"], type: "megafon", cats: TECH },
  { words: ["mikrofon"], type: "mikrofon", cats: TECH },
  { words: ["hoparlor", "bluetooth hoparlor"], type: "hoparlor", cats: TECH },
  /**
   * Çıplak "tv" kalıbı KALDIRILDI (kurucu, 2026-08-23). Türkçe baş isim kuralı
   * adın sonunu tuttuğu için "Uydu ve Kablo TV" yaprağı bu kalıba düşüyor ve
   * televizyonun MediaMarkt listesini (Samsung, LG, TCL…) aynen alıyordu. Uydu
   * ve kablo TV bir abonelik alanıdır, televizyon değil — Samsung uydu
   * aboneliği satmaz. Ölçüm: "tv" kalıbı tüm ağaçta YALNIZ o yaprağı tutuyordu;
   * gerçek televizyon yaprağı "televizyon" kalıbıyla zaten eşleşiyor, yani
   * kaldırmanın hiçbir maliyeti yok.
   */
  { words: ["televizyon"], type: "televizyon", cats: TECH },
  { words: ["projeksiyon cihaz", "projeksiyon", "projektor"], type: "projeksiyon", cats: TECH },
  { words: ["monitor", "bilgisayar monitoru"], type: "monitor", cats: TECH },
  // —— Oyun ——
  { words: ["oyun konsol", "konsol"], type: "oyun-konsolu", cats: TECH },
  { words: ["gamepad", "oyun kol"], type: "gamepad", cats: TECH },
  // —— Kamera ——
  { words: ["drone", "dron"], type: "drone", cats: TECH },
  { words: ["objektif"], type: "objektif", cats: TECH },
  {
    words: ["fotograf makine", "aynasiz fotograf makine", "dslr fotograf makine", "kompakt fotograf makine"],
    type: "fotograf-makinesi",
    cats: TECH,
  },
  /* Güvenlik, IP ve araç kamerası fotoğraf makinesi pazarı değildir: "güvenlik
     kamerası"na Fujifilm, DJI, Zhiyun ve Canon çıkıyordu (2026-12-03). */
  { words: ["kamera", "aksiyon kamera", "video kamera"], type: "kamera", cats: TECH, rejectQualifiers: ["guvenlik", "ip", "cctv", "arac", "bebek", "dome", "web"] },
  // —— Giyilebilir / ağ / çevre ——
  { words: ["akilli saat", "smartwatch"], type: "akilli-saat", cats: TECH },
  { words: ["akilli bileklik", "bileklik"], type: "bileklik", cats: TECH },
  { words: ["modem", "router", "mesh wi fi sistem", "access point", "ag anahtar switch"], type: "modem", cats: TECH },
  { words: ["yazici"], type: "yazici", cats: TECH },
  { words: ["tarayici"], type: "tarayici", cats: TECH },
  { words: ["klavye"], type: "klavye", cats: TECH },
  { words: ["mouse", "fare"], type: "mouse", cats: TECH },
  { words: ["webcam"], type: "webcam", cats: TECH },
  // —— Bilgisayar / telefon ——
  {
    words: ["dizustu bilgisayar", "laptop", "notebook", "oyun bilgisayar"],
    type: "dizustu-bilgisayar",
    cats: TECH,
  },
  {
    words: ["masaustu bilgisayar", "masaustu", "all in one", "mini pc", "is istasyon"],
    type: "masaustu-bilgisayar",
    cats: TECH,
  },
  { words: ["tablet", "tablet bilgisayar"], type: "tablet", cats: TECH },
  { words: ["cep telefon", "akilli telefon", "telefon"], type: "cep-telefonu", cats: TECH },
  // —— Beyaz eşya / mutfak (yalnız o kategorilerde) ——
  { words: ["buzdolabi", "buzdolap", "mini buzdolabi"], type: "buzdolabi", cats: HOME },
  { words: ["camasir makine"], type: "camasir-makinesi", cats: HOME },
  { words: ["bulasik makine"], type: "bulasik-makinesi", cats: HOME },
  { words: ["firin", "ankastre firin", "set ustu ocak", "ankastre ocak"], type: "firin", cats: HOME },
  { words: ["klima"], type: "klima", cats: HOME },
  {
    words: ["supurge", "robot supurge", "dikey supurge", "elektrikli supurge", "islak kuru supurge"],
    type: "supurge",
    cats: HOME,
  },
  { words: ["kahve makine", "espresso makine"], type: "kahve-makinesi", cats: HOME },
  { words: ["utu", "utu istasyon"], type: "utu", cats: HOME },
  { words: ["sac kurutma makine", "fon makine"], type: "sac-kurutma", cats: HOME },
  { words: ["tiras makine"], type: "tiras-makinesi", cats: HOME },
];

/**
 * Ürün adı (ve kategorisi) için gerçek pazar markaları; eşleşme yoksa null.
 * Kategori verilmezse kapsam kontrolü yapılmaz (geriye dönük uyum).
 *
 * Baş isim kuralı, ünsüz yumuşaması ve aksesuar reddi head-noun.ts'te tek
 * yerde tanımlıdır; burada yalnız MediaMarkt tablosuna bakılır.
 */
export function brandsForProductName(
  name: string,
  categoryId?: string | null,
): string[] | null {
  const fragments = nameFragments(name);
  if (fragments.length === 0) return null;
  if (isAccessoryLeaf(name)) return null;
  const folded = fragments.flat();
  for (const rule of RULES) {
    if (rule.cats && categoryId && !rule.cats.includes(categoryId)) continue;
    if (rule.rejectQualifiers?.some((qualifier) => folded.includes(qualifier))) continue;
    const hit = rule.words.some((word) =>
      fragments.some((words) => matchesHeadPhrase(words, word)),
    );
    if (!hit) continue;
    const entry = DATA.productTypes[rule.type];
    if (entry && entry.brands.length >= 3) return spellLikeCatalog(entry.brands);
    return null;
  }
  return harvestBrandsForProductName(fragments, categoryId);
}

/**
 * ÜRÜN → MARKA, 2026-11-30 HASADINDAN (kurucu: "bildiğimiz tüm şeyleri
 * entegre ettiğimize emin ol").
 *
 * MediaMarkt ve Teknosa hasadı (brand-product-lines.json) yalnız marka →
 * ürün yönünde okunuyordu; ürün yazan kişinin marka listesi 2026-08-22'nin 35
 * ürün tipine bakıyordu. Yukarıdaki kurallar eşleşmezse aynı hasat ters
 * yönden okunur: ürün hattını satan markalar, ürün sayısı çarpı site sayısı
 * sırasıyla.
 *
 * Kapsam ve eşleşme bilerek dar:
 *  - Yalnız hasadın pazarı olan köklerde (beyaz eşya, teknoloji, ev ve
 *    mutfak). Sağlıktaki "hasta monitörü" ya da makinedeki bir yaprak bu
 *    perakendecilerin marka listesini almaz.
 *  - Hat adı ürün adının TAMAMIYLA eşleşir (çekim eki ve ünsüz yumuşaması
 *    serbest). Öndeki niteleyici ürünü değiştirebildiği için baş isim
 *    eşleşmesi burada yetmez: "Kesintisiz Güç Kaynağı" bir güç kaynağı
 *    (bilgisayar parçası) değildir ve ilk denemede o markaları alıyordu.
 *  - İsimler katalogdan gelir: hasat anahtarı katalogda yoksa marka listeye
 *    çıkmaz. En az üç marka yoksa liste açılmaz.
 *  - Tek ürünle görülen markalar, en az üç marka kalıyorsa gösterilmez; bu
 *    bir görünüm eşiğidir, ölçümden türemiş bir hedef değildir.
 */
const HARVEST_BRAND_ROOTS = new Set(["appliances", "technology", "home-kitchen"]);
const HARVEST_BRAND_LIMIT = 15;

let harvestIndex: {
  labels: Array<{ index: number; words: string[] }>;
  brandsByLabel: Map<number, Array<{ name: string; score: number; count: number }>>;
} | null = null;

let catalogSpelling: Map<string, string> | null = null;

/** Katlanmış ad → kataloğun yazdığı ad. Katalog tek marka otoritesidir. */
function catalogSpellings(): Map<string, string> {
  if (catalogSpelling) return catalogSpelling;
  const canonical = new Map<string, string>();
  for (const list of [APPLIANCE_BRANDS, TECHNOLOGY_BRANDS, HOME_KITCHEN_BRANDS, MACHINERY_BRANDS, BABY_BRANDS]) {
    for (const entry of list) {
      const key = foldBrand(entry.canonical);
      if (!canonical.has(key)) canonical.set(key, entry.canonical);
    }
  }
  catalogSpelling = canonical;
  return canonical;
}

/** Bir marka adının katalogdaki yazımı; katalogda yoksa null (ürün rehberi yazımı buradan düzeltir). */
let allSpellings: Map<string, string> | null = null;
export function catalogBrandSpelling(name: string): string | null {
  if (!allSpellings) {
    allSpellings = new Map(catalogSpellings());
    for (const list of [FURNITURE_BRANDS, AUTOMOTIVE_BRANDS]) {
      for (const entry of list) {
        const key = foldBrand(entry.canonical);
        if (!allSpellings.has(key)) allSpellings.set(key, entry.canonical);
      }
    }
  }
  return allSpellings.get(foldBrand(name)) ?? null;
}

/**
 * SİTE ADI → KATALOG MARKASI (seçilmiş liste, pazar verisi değil).
 *
 * "Black" 22 Ağustos dosyasında "+" işaretinde kesilmiş Black+Decker'dır:
 * 30 Kasım hasadında aynı sitede süpürge satan marka "Black+Decker" yazıyor.
 * Listeye yeni ad ancak böyle bir kanıtla girer.
 */
const SITE_NAME_TO_CATALOG: Record<string, string> = {
  black: "Black+Decker",
};

/** Sitenin yazdığı adın katalogdaki karşılığı; yoksa null. */
function catalogNameFor(name: string): string | null {
  const key = foldBrand(name);
  const canonical = catalogSpellings();
  const direct = canonical.get(key);
  if (direct) return direct;
  const mapped = SITE_NAME_TO_CATALOG[key];
  return mapped ? canonical.get(foldBrand(mapped)) ?? null : null;
}

/**
 * 2026-08-22 dosyası adları sitenin yazdığı gibi taşıyor: "İsy", "İnfinix",
 * "Karcher", "Hyperx". Aynı markayı katalog "ISY", "Infinix", "Kärcher",
 * "HyperX" yazıyor; kullanıcı listeden seçince alana katalogda olmayan bir
 * yazım düşüyordu. Katalog tek marka otoritesidir: listeye yalnız katalogda
 * karşılığı olan ad, kataloğun yazımıyla çıkar. 2026-12-01'de eksik beş ad
 * kataloğa bağlandı (Epson, Amazfit, Roborock, Bood eklendi; "Black"
 * Black+Decker'a çevrildi), o günden beri bu süzgeçten düşen ad yok.
 */
function spellLikeCatalog(names: string[]): string[] {
  return [...new Set(names.map(catalogNameFor).filter((name): name is string => name !== null))];
}

function buildHarvestIndex() {
  const brandsByLabel = new Map<number, Array<{ name: string; score: number; count: number }>>();
  for (const entry of Object.values(LINES.brands)) {
    const name = catalogNameFor(entry.n);
    if (!name) continue;
    for (const [labelIndex, sites, count] of entry.l) {
      const rows = brandsByLabel.get(labelIndex) ?? [];
      rows.push({ name, score: count * siteCount(sites), count });
      brandsByLabel.set(labelIndex, rows);
    }
  }
  const labels = LINES.labels
    .map((label, index) => ({ index, words: foldWords(label) }))
    .filter((row) => row.words.length > 0 && brandsByLabel.has(row.index));
  return { labels, brandsByLabel };
}

function harvestBrandsForProductName(
  fragments: string[][],
  categoryId?: string | null,
): string[] | null {
  if (!categoryId || !HARVEST_BRAND_ROOTS.has(categoryId)) return null;
  harvestIndex ??= buildHarvestIndex();
  const hit = harvestIndex.labels.find((label) =>
    fragments.some((words) =>
      words.length === label.words.length && matchesHeadPhrase(words, label.words.join(" ")),
    ),
  );
  if (!hit) return null;
  const rows = [...(harvestIndex.brandsByLabel.get(hit.index) ?? [])].sort(
    (a, b) => b.score - a.score || b.count - a.count || a.name.localeCompare(b.name, "tr-TR"),
  );
  const sturdy = rows.filter((row) => row.count >= 2);
  const picked = sturdy.length >= 3 ? sturdy : rows;
  const names = [...new Set(picked.map((row) => row.name))].slice(0, HARVEST_BRAND_LIMIT);
  return names.length >= 3 ? names : null;
}

/** Kaç ürün tipinin gerçek marka listesi var (doğrulayıcılar için). */
export function productBrandTypeCount(): number {
  return Object.keys(DATA.productTypes).length;
}

/**
 * MARKANIN PAZARDAKİ ÜRÜNLERİ (kurucu, 2026-11-30).
 *
 * "Dyson yazmışım ... dysonun neyini istediğimi yazmamışım ama yine de
 * talebi onaylıyorsun; süpürge mi hava temizleyici mi robot mu?" ve
 * "mediamarkt ya da teknosa ya da koçtaştan o ürün ve markaları tekrardan
 * eksiksiz çekmek lazım". Yalnız marka yazan kişiye hangi ürünü aradığı
 * sorulur; seçenekler UYDURULMAZ.
 *
 * Birincil kaynak: data/taxonomy-sources/brand-product-lines.json
 * (MediaMarkt tam kategori ağacı + Teknosa kısmi ağacı, marka süzgeçleri;
 * üreteç apps/web/scripts/harvest/). Sıra: ürün sayısı × hattın görüldüğü
 * site sayısı. Tek ürünlü hatlar, en az üç seçenek kalıyorsa
 * gösterilmez (Dyson'da "Temizleme Ürünü" gibi tekil vitrin kalıntıları);
 * bu bir görünüm eşiğidir, ölçümden türemiş bir hedef değildir.
 * Marka bu veride yoksa eski MediaMarkt ürün tipi verisine düşülür; orada
 * da yoksa liste boş döner ve soru yazmalı kalır.
 */
type BrandProductLinesFile = {
  labels: string[];
  brands: Record<string, { n: string; l: Array<[number, number, number, number[]?]> }>;
};
const LINES = brandProductLines as unknown as BrandProductLinesFile;

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  hoparlor: "Hoparlör",
  monitor: "Monitör",
  "dizustu-bilgisayar": "Dizüstü bilgisayar",
  "masaustu-bilgisayar": "Masaüstü bilgisayar",
  klavye: "Klavye",
  modem: "Modem",
  tablet: "Tablet",
  "fotograf-makinesi": "Fotoğraf makinesi",
  kamera: "Kamera",
  yazici: "Yazıcı",
  "camasir-makinesi": "Çamaşır makinesi",
  buzdolabi: "Buzdolabı",
  "bulasik-makinesi": "Bulaşık makinesi",
  firin: "Fırın",
  supurge: "Süpürge",
  "sac-kurutma": "Saç kurutma makinesi",
  televizyon: "Televizyon",
  klima: "Klima",
  "akilli-saat": "Akıllı saat",
  bileklik: "Akıllı bileklik",
  projeksiyon: "Projeksiyon cihazı",
  kulaklik: "Kulaklık",
  "cep-telefonu": "Cep telefonu",
  mouse: "Mouse",
  utu: "Ütü",
  "kahve-makinesi": "Kahve makinesi",
  "oyun-konsolu": "Oyun konsolu",
  mikrofon: "Mikrofon",
  webcam: "Web kamerası",
  "tiras-makinesi": "Tıraş makinesi",
  drone: "Drone",
  gamepad: "Oyun kolu",
  tarayici: "Tarayıcı",
  objektif: "Objektif",
  soundbar: "Soundbar",
};

function foldBrand(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function siteCount(mask: number): number {
  let c = 0;
  for (let m = mask; m; m >>= 1) c += m & 1;
  return c;
}

/** Etiket büyük harfle başlar, kalan sözcükler küçülür ("Saç Kurutma Makinesi" → "Saç kurutma makinesi"); kısaltmalar (TV, SSD) korunur. */
function sentenceCase(label: string): string {
  const words = label.split(" ");
  return words
    .map((w, i) => (i === 0 || /^[\p{Lu}\p{N}]{2,}$/u.test(w) || /\(.*\)/.test(w) ? w : w.toLocaleLowerCase("tr-TR")))
    .join(" ");
}

export function marketProductTypesForBrand(
  brand: string | null | undefined,
  limit = 8,
): Array<{ label: string; value: string }> {
  const want = foldBrand(String(brand ?? ""));
  if (!want) return [];
  const entry = LINES.brands[want];
  if (entry) {
    /* Puan: ürün sayısı × görüldüğü site sayısı; iki sitede görülen hat öne
       geçer ama tek sitedeki büyük hat (Bosch klima) da düşmez. */
    const score = (r: [number, number, number, number[]?]) => r[2] * siteCount(r[1]);
    const rows = [...entry.l].sort((a, b) => score(b) - score(a) || b[2] - a[2]);
    const sturdy = rows.filter((r) => r[2] >= 2);
    const picked = sturdy.length >= 3 ? sturdy : rows;
    const seen = new Set<string>();
    const out: Array<{ label: string; value: string }> = [];
    for (const [i] of picked) {
      const raw = LINES.labels[i];
      if (!raw) continue;
      const label = sentenceCase(raw);
      const value = label.toLocaleLowerCase("tr-TR");
      if (seen.has(value)) continue;
      seen.add(value);
      out.push({ label, value });
      if (out.length >= limit) break;
    }
    if (out.length) return out;
  }
  const hits: Array<{ type: string; rank: number; total: number }> = [];
  for (const [type, e] of Object.entries(DATA.productTypes)) {
    const rank = e.brands.findIndex((b) => foldBrand(b) === want);
    if (rank >= 0 && PRODUCT_TYPE_LABELS[type]) hits.push({ type, rank, total: e.total });
  }
  hits.sort((a, b) => a.rank - b.rank || b.total - a.total);
  /* Değer cümleye eklenir ("dyson" + "süpürge"); etiket büyük harfle görünür. */
  return hits.slice(0, limit).map((h) => ({
    label: PRODUCT_TYPE_LABELS[h.type]!,
    value: PRODUCT_TYPE_LABELS[h.type]!.toLocaleLowerCase("tr-TR"),
  }));
}
