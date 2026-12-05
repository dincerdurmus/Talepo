/**
 * TALEP KAPAĞI: GERÇEK YERİNDE GECE GÖRÜNÜMÜ (kurucu, 2026-12-05).
 *
 * Kategori fotoğrafı talebin kapağı olmaz; her mobilya talebine aynı koltuğu
 * göstermek bilgi taşımıyordu. Kapak, talebin konumundan seçilir:
 *
 *   tek ilçe          → o ilçenin kapağı; sinyal ilçe merkezinde
 *   il (ilçesiz)      → ilin kapağı; ilin bütün ilçe merkezleri küçük ışık
 *   birden çok il     → Türkiye kapağı; yalnız seçilen illerin merkezi
 *   Türkiye geneli    → Türkiye kapağı; 81 il merkezi
 *   konum yok/uzaktan → Türkiye kapağı; işaret yok
 *
 * Görseller önceden üretilmiş sabit resimlerdir (scripts/covers); sayfada
 * canlı çizim yoktur. Konum UYDURULMAZ: çözülemeyen il ya da ilçe için işaret
 * konmaz, kapak bir üst düzeye (il, sonra Türkiye) düşer.
 *
 * İstemci paketine girer; bu yüzden ağır il/ilçe kaydını değil, yalnız kapak
 * listesini okur (adlar oradan Türkçe harf katlamasıyla eşlenir).
 */
import {
  PLANET_COVER_SIZE,
  PLANET_IL,
  PLANET_ILCE,
  PLANET_TR,
} from "@/lib/visuals/planet-cover-manifest";

export type PlanetCoverPoint = { x: number; y: number; label?: string };

export type PlanetCover = {
  kind: "ilce" | "il" | "iller" | "turkiye";
  src: string;
  width: number;
  height: number;
  /** Küçük boyda kırpmanın odaklanacağı nokta (0..1). */
  focus: { x: number; y: number };
  /** Ana sinyal; yalnız tek ilçede vardır. */
  signal: PlanetCoverPoint | null;
  /** İkincil ışıklar (ilçeler ya da iller). */
  points: PlanetCoverPoint[];
  /** Kapak üstündeki yer etiketi, örn. "KADIKÖY" ya da "3 İL". */
  placeLabel: string;
  /** Tek ilçede gerçek koordinat, örn. "40.99°K 29.04°D". */
  coordLabel: string | null;
};

const NATIONWIDE = new Set(["türkiye geneli", "tüm türkiye", "turkiye geneli", "nationwide"]);
const NO_PLACE = new Set(["konum fark etmez", "uzaktan", "henüz bilmiyorum", "bilmiyorum"]);

const fold = (text: string) => text.trim().toLocaleLowerCase("tr-TR");
const upper = (text: string) => text.toLocaleUpperCase("tr-TR");

const SLUG_FOLD: Readonly<Record<string, string>> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

/** scripts/covers/render-planet-covers.py `slug` ile aynı kural. */
export function planetCoverSlug(text: string): string {
  const lowered = text.toLocaleLowerCase("tr-TR");
  let out = "";
  for (const ch of lowered) {
    const mapped = SLUG_FOLD[ch] ?? ch;
    out += /^[a-z0-9]$/.test(mapped) ? mapped : "-";
  }
  return out.replace(/^-+|-+$/g, "");
}

const IL_BY_FOLD = new Map(Object.keys(PLANET_IL).map((il) => [fold(il), il]));
const ILCE_BY_FOLD = new Map<string, Map<string, string>>();
for (const key of Object.keys(PLANET_ILCE)) {
  const [il, ilce] = key.split("|") as [string, string];
  let byIl = ILCE_BY_FOLD.get(il);
  if (!byIl) ILCE_BY_FOLD.set(il, (byIl = new Map()));
  byIl.set(fold(ilce), ilce);
}

function canonicalIl(text: string): string | null {
  return IL_BY_FOLD.get(fold(text)) ?? null;
}

function canonicalIlce(il: string, text: string): string | null {
  return ILCE_BY_FOLD.get(il)?.get(fold(text)) ?? null;
}

function turkeyCover(ils: string[] | "all" | null): PlanetCover {
  const entries = Object.entries(PLANET_TR);
  const chosen = ils === "all" ? entries : ils ? entries.filter(([name]) => ils.includes(name)) : [];
  const labelled = chosen.length > 0 && chosen.length <= 4;
  const points = chosen.map(([name, [x, y]]) => ({ x, y, label: labelled ? upper(name) : undefined }));
  const focus = points.length
    ? {
        x: points.reduce((s, p) => s + p.x, 0) / points.length,
        y: points.reduce((s, p) => s + p.y, 0) / points.length,
      }
    : { x: 0.5, y: 0.55 };
  return {
    kind: ils === "all" || !ils || chosen.length === 0 ? "turkiye" : "iller",
    src: "/covers/turkiye.webp",
    ...PLANET_COVER_SIZE,
    focus,
    signal: null,
    points,
    placeLabel:
      ils === "all"
        ? "TÜM TÜRKİYE"
        : chosen.length > 1
          ? `${chosen.length} İL`
          : chosen.length === 1
            ? upper(chosen[0]![0])
            : "TÜRKİYE",
    coordLabel: null,
  };
}

function ilCover(il: string): PlanetCover {
  const row = PLANET_IL[il]!;
  const points: PlanetCoverPoint[] = [];
  for (let i = 2; i + 1 < row.length; i += 2) points.push({ x: row[i]!, y: row[i + 1]! });
  const count = ILCE_BY_FOLD.get(il)?.size ?? 0;
  return {
    kind: "il",
    src: `/covers/il/${planetCoverSlug(il)}.webp`,
    ...PLANET_COVER_SIZE,
    focus: { x: row[0]!, y: row[1]! },
    signal: null,
    points,
    placeLabel: count > 1 ? `${upper(il)} · ${count} İLÇE` : upper(il),
    coordLabel: null,
  };
}

function ilceCover(il: string, ilce: string): PlanetCover {
  const [x, y, lat, lon] = PLANET_ILCE[`${il}|${ilce}`]!;
  const signal = { x, y };
  return {
    kind: "ilce",
    src: `/covers/ilce/${planetCoverSlug(il)}-${planetCoverSlug(ilce)}.webp`,
    ...PLANET_COVER_SIZE,
    focus: signal,
    signal,
    points: [],
    placeLabel: upper(ilce === "Merkez" ? il : ilce),
    coordLabel: `${lat.toFixed(2)}°K ${lon.toFixed(2)}°D`,
  };
}

/**
 * Talebin konum alanlarından kapak seçer. `city` "İstanbul", "İstanbul / Kadıköy",
 * "İstanbul, Ankara" ya da "Türkiye geneli" biçiminde gelebilir.
 */
export function resolvePlanetCover(input: { city?: string | null; district?: string | null }): PlanetCover {
  const raw = (input.city ?? "").trim();
  if (!raw || NO_PLACE.has(fold(raw))) return turkeyCover(null);
  if (NATIONWIDE.has(fold(raw))) return turkeyCover("all");

  if (raw.includes(",")) {
    const ils = [...new Set(raw.split(",").map(canonicalIl).filter((il): il is string => Boolean(il)))];
    if (ils.length === 1) return ilCover(ils[0]!);
    return turkeyCover(ils.length ? ils : null);
  }

  const [ilPart, ilcePart = ""] = raw.includes("/") ? raw.split("/").map((part) => part.trim()) : [raw];
  const il = canonicalIl(ilPart ?? "");
  if (!il) return turkeyCover(null);
  const districtRaw = (input.district ?? "").trim() || ilcePart;
  const ilce = districtRaw ? canonicalIlce(il, districtRaw) : null;
  return ilce ? ilceCover(il, ilce) : ilCover(il);
}

/** Kategori rengi; yalnız sinyalde ve etikette kullanılır. */
const CATEGORY_ACCENT: Readonly<Record<string, string>> = {
  "real-estate": "#f5b971",
  automotive: "#7cc4ff",
  technology: "#b9a2ff",
  printing: "#ff9f6e",
  furniture: "#5eead4",
  appliances: "#8fd8ff",
  machinery: "#ffd166",
  health: "#7ee0a8",
  baby: "#ff9ec4",
  "home-kitchen": "#ffc48a",
  services: "#e7a8ff",
};

export function planetCoverAccent(categorySlug?: string | null): string {
  return (categorySlug && CATEGORY_ACCENT[categorySlug]) || "#5eead4";
}
