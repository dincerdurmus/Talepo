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

import { isAccessoryLeaf, matchesHeadPhrase, nameFragments } from "./head-noun";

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
  { words: ["kamera", "aksiyon kamera", "video kamera"], type: "kamera", cats: TECH },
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
  for (const rule of RULES) {
    if (rule.cats && categoryId && !rule.cats.includes(categoryId)) continue;
    const hit = rule.words.some((word) =>
      fragments.some((words) => matchesHeadPhrase(words, word)),
    );
    if (!hit) continue;
    const entry = DATA.productTypes[rule.type];
    if (entry && entry.brands.length >= 3) return entry.brands;
    return null;
  }
  return null;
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
