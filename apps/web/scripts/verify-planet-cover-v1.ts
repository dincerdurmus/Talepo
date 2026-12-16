/**
 * Talep kapağı (gerçek yerinde gece görünümü) ve il/ilçe koordinat tablosu.
 *
 * Mühürlenenler:
 *  K  Koordinat tablosu ilçe kaydıyla birebir; Türkiye sınırında; ilçe kendi
 *     ilinin merkezine yakın; tekrar eden nokta yok; bilinen hatalar geri gelmez.
 *  M  Her ilçe, il ve Türkiye için kapak görseli ve işaret konumu var.
 *  R  Çözümleyici konumu uydurmaz: çözülemeyen ilçe için sinyal konmaz.
 *
 * Referans noktaları 2026-12-05'te Wikipedia ilçe kutularından okundu; 3 km
 * içinde olmaları beklenir (ilçe merkezinin tanımı kaynağa göre değişir).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { TURKEY_COORDINATES } from "@/lib/geo/district-coordinates";
import { TURKEY_PROVINCES } from "@/lib/geo/turkey-districts";
import { PLANET_IL, PLANET_ILCE, PLANET_TR } from "@/lib/visuals/planet-cover-manifest";
import { resolvePlanetCover } from "@/lib/visuals/planet-cover";

let passed = 0;
let failed = 0;
function check(id: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else {
    failed++;
    console.log(`  ✗ ${id} ${detail}`);
  }
}

function km(a: readonly [number, number], b: readonly [number, number]): number {
  const t = (v: number) => (v * Math.PI) / 180;
  const h =
    Math.sin(t(b[0] - a[0]) / 2) ** 2 +
    Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(t(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// K1 kayıtla birebir
const registryIl = TURKEY_PROVINCES.map((p) => p.il);
check("K1a il sayısı", Object.keys(TURKEY_COORDINATES).length === 81 && registryIl.every((il) => TURKEY_COORDINATES[il]));
let missing = 0;
let total = 0;
for (const p of TURKEY_PROVINCES) {
  for (const ilce of p.ilceler) {
    total++;
    if (!TURKEY_COORDINATES[p.il]?.ilceler[ilce]) missing++;
  }
}
check("K1b her ilçenin koordinatı var", missing === 0 && total === 973, `eksik ${missing}/${total}`);

// K2 sınır, uzaklık, tekrar
const seen = new Map<string, string>();
let out = 0;
let far = 0;
let dup = 0;
for (const [il, g] of Object.entries(TURKEY_COORDINATES)) {
  for (const [ilce, pt] of Object.entries(g.ilceler)) {
    if (pt[0] < 35.8 || pt[0] > 42.2 || pt[1] < 25.6 || pt[1] > 44.9) out++;
    if (km(g.center, pt) > 185) far++;
    const key = `${pt[0]},${pt[1]}`;
    const prev = seen.get(key);
    if (prev && !(prev.endsWith("|Merkez") && ilce === "Merkez")) dup++;
    seen.set(key, `${il}|${ilce}`);
  }
}
check("K2a Türkiye sınırı içinde", out === 0, `${out}`);
check("K2b ilçe kendi iline 185 km içinde", far === 0, `${far}`);
check("K2c tekrar eden nokta yok", dup === 0, `${dup}`);

// K3 referans noktaları (Wikipedia, 3 km)
const refs: Array<[string, string, number, number]> = [
  ["İstanbul", "Kadıköy", 40.9934, 29.0374],
  ["İstanbul", "Ataşehir", 40.9833, 29.1278],
  ["İstanbul", "Şişli", 41.0603, 28.9878],
  ["İstanbul", "Bağcılar", 41.0344, 28.8564],
  ["İzmir", "Konak", 38.4183, 27.1347],
  ["Ankara", "Çankaya", 39.9244, 32.8856],
];
for (const [il, ilce, lat, lon] of refs) {
  const pt = TURKEY_COORDINATES[il]?.ilceler[ilce];
  check(`K3 ${il}/${ilce} referansa 3 km içinde`, Boolean(pt) && km(pt!, [lat, lon]) <= 3, pt ? `${km(pt, [lat, lon]).toFixed(1)} km` : "yok");
}

// K4 bilinen eski hatalar geri gelmez (Wikidata'da yanlış ilin aynı adlı ilçesi)
const regress: Array<[string, string, string, number]> = [
  ["Ankara", "Gölbaşı", "Ankara", 60],
  ["Eskişehir", "Odunpazarı", "Eskişehir", 20],
  ["Çorum", "Ortaköy", "Çorum", 80],
  ["Ardahan", "Posof", "Ardahan", 80],
];
for (const [il, ilce, center, maxKm] of regress) {
  const pt = TURKEY_COORDINATES[il]!.ilceler[ilce]!;
  check(`K4 ${il}/${ilce} kendi ilinde`, km(pt, TURKEY_COORDINATES[center]!.center) <= maxKm);
}

// M kapak tamlığı (dosya yolu çözümleyiciden alınır; slug kuralı da sınanmış olur)
const pub = path.join(process.cwd(), "public");
let noCover = 0;
let noFile = 0;
let badPoint = 0;
let coordDrift = 0;
const inUnit = (x: number, y: number) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
for (const [il, g] of Object.entries(TURKEY_COORDINATES)) {
  for (const [ilce, pt] of Object.entries(g.ilceler)) {
    const row = PLANET_ILCE[`${il}|${ilce}`];
    if (!row) {
      noCover++;
      continue;
    }
    if (!inUnit(row[0], row[1])) badPoint++;
    if (Math.abs(row[2] - pt[0]) > 0.006 || Math.abs(row[3] - pt[1]) > 0.006) coordDrift++;
    const cover = resolvePlanetCover({ city: il, district: ilce });
    if (cover.kind !== "ilce" || !existsSync(path.join(pub, cover.src))) noFile++;
  }
  const ilc = resolvePlanetCover({ city: il });
  if (!PLANET_IL[il] || ilc.kind !== "il" || !existsSync(path.join(pub, ilc.src))) noFile++;
}
check("M1 her ilçenin kapağı var", noCover === 0, `${noCover}`);
check("M2 kapak dosyaları diskte", noFile === 0, `${noFile}`);
check("M3 sinyal görüntü içinde", badPoint === 0, `${badPoint}`);
check("M4 kapak koordinatı tabloyla aynı", coordDrift === 0, `${coordDrift}`);
check("M5 Türkiye kapağında 81 il", Object.keys(PLANET_TR).length === 81 && existsSync(path.join(pub, "covers", "turkiye.webp")));

// R çözümleyici
const a = resolvePlanetCover({ city: "İstanbul", district: "Kadıköy" });
check("R1 il + ilçe → ilçe kapağı", a.kind === "ilce" && a.signal !== null && a.coordLabel === "40.99°K 29.04°D" && a.placeLabel === "KADIKÖY", JSON.stringify([a.kind, a.coordLabel, a.placeLabel]));
const b = resolvePlanetCover({ city: "İstanbul / Kadıköy" });
check("R2 'il / ilçe' biçimi", b.kind === "ilce" && b.src === a.src);
const c = resolvePlanetCover({ city: "Türkiye geneli" });
check("R3 Türkiye geneli → 81 nokta", c.kind === "turkiye" && c.points.length === 81 && c.signal === null && c.placeLabel === "TÜM TÜRKİYE");
const d = resolvePlanetCover({ city: "İstanbul, Ankara, İzmir" });
check("R4 birden çok il → seçilen iller", d.kind === "iller" && d.points.length === 3 && d.points.every((p) => p.label) && d.placeLabel === "3 İL");
const e = resolvePlanetCover({ city: "İzmir" });
check("R5 ilçesiz il → il kapağı", e.kind === "il" && e.signal === null && e.points.length === 30 && e.placeLabel === "İZMİR · 30 İLÇE", `${e.points.length} ${e.placeLabel}`);
const f = resolvePlanetCover({ city: "Uzaktan" });
check("R6 konumsuz → işaretsiz Türkiye", f.kind === "turkiye" && f.points.length === 0 && f.signal === null);
const g = resolvePlanetCover({ city: "Atlantis" });
check("R7 bilinmeyen il → işaret uydurulmaz", g.points.length === 0 && g.signal === null);
const h = resolvePlanetCover({ city: "İstanbul", district: "Kadıköyx" });
check("R8 bilinmeyen ilçe → sinyal yok, il kapağı", h.kind === "il" && h.signal === null);
const i = resolvePlanetCover({ city: "istanbul", district: "kadıköy" });
check("R9 büyük-küçük harf", i.kind === "ilce" && i.src === a.src);
const j = resolvePlanetCover({ city: "Adıyaman", district: "Merkez" });
check("R10 Merkez ilçe il adıyla etiketlenir", j.kind === "ilce" && j.placeLabel === "ADIYAMAN");

// Keşfet ve Sayfam'da konumlu kapaklar kullanılır. Kilitli önizleme konum taşımaz.
function src(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}
const detail = src("src/app/panel/talepler/[id]/page.tsx");
const lockStart = detail.indexOf("if (isLocked)");
const lockEnd = detail.indexOf("const request = await", lockStart);
const lockedSlice = lockStart >= 0 && lockEnd > lockStart ? detail.slice(lockStart, lockEnd) : "";
check("W1 kilitli önizlemede konum şeridi yok", lockedSlice.length > 0 && !lockedSlice.includes("PlanetCover"));
for (const rel of [
  "src/components/panel/ConversationShell.tsx",
  "src/components/visuals/CategoryVisualThumb.tsx",
  "src/components/panel/IncomingRequestCover.tsx",
  "src/components/panel/ConversationCategoryArt.tsx",
]) {
  check(`W2 küçük görsel kategori fotoğrafı: ${path.basename(rel)}`, !src(rel).includes("PlanetCover"));
}
for (const [id, rel, needles] of [
  ["W3 Keşfet talep detayı şeridi", "src/app/panel/talepler/[id]/page.tsx", ["<PlanetCover", "resolvePlanetCover({ city: request.city, district: request.district })", "animated"]],
  ["W4 Taleplerim talep detayı şeridi", "src/app/panel/taleplerim/[id]/page.tsx", ["<PlanetCover", "resolvePlanetCover({ city: request.city, district: request.district })", "animated"]],
  ["W5 Sayfam aktif süreç kapağı", "src/components/panel/sayfam/PanelSayfamSpotlightCarousel.tsx", ["<RequestThumb item={item}"]],
  ["W5a Sayfam kapağı il, ilçe ve fotoğrafı aktarır", "src/components/panel/sayfam/SayfamSummary.tsx", ["<RequestGeoCover", "city={item.city}", "district={item.district}", "coverImageUrl={item.coverImageUrl}", "thumb"]],
  ["W6 Sayfam verisi konumu taşır", "src/lib/panel/sayfam-home-data.ts", ["city: true,", "district: true,", "district: request.district,"]],
  ["W7 Sayfam öğesi konumu aktarır", "src/lib/panel/sayfam-focus.ts", ["city: item.city ?? null,", "district: item.district ?? null,"]],
  ["W11 Keşfet küçük ve büyük kapaklarda aynı talep konumunu kullanır", "src/components/panel/ExploreRequestCard.tsx", ["<RequestGeoCover", "district={district}", "city={city}", "coverImageUrl={coverImageUrl}", "thumb={!context.detail}", "animated={context.detail}"]],
  ["W13 Taleplerim kartı büyük konum görseli", "src/components/panel/my-requests/MyRequestCard.tsx", ["<RequestCoverMedia", "city={request.city}", "district={request.district}", "coverImageUrl={request.coverImageUrl}"]],
  ["W14 Taleplerim ızgarası", "src/app/panel/taleplerim/page.tsx", ["sm:grid-cols-2 xl:grid-cols-3"]],
  ["W15 gelen teklif kartı büyük konum görseli", "src/components/panel/IncomingRequestInboxCard.tsx", ["<RequestCoverMedia", "district={group.request.district ?? null}", "Teklifleri incele"]],
  ["W16 gelen teklifler ızgarası ve ilçe verisi", "src/app/panel/gelen-teklifler/page.tsx", ["sm:grid-cols-2 xl:grid-cols-3", "district: summary.district ?? null"]],
  ["W17 gelen teklif sorgusu ilçeyi seçer", "src/server/offer/load-buyer-incoming-offers.ts", ["district: true,"]],
  ["W18 sohbet şeridi sunucuda çizilir", "src/app/panel/mesajlar/[id]/page.tsx", ["<RequestCoverStrip", "district={request.district}"]],
  ["W19 ortak görsel kendi fotoğrafı önce koyar", "src/components/visuals/RequestCoverMedia.tsx", ["resolveRequestCardMedia({ coverImageUrl, categorySlug })", 'media.kind === "cover"', "<PlanetCover", "labelAtSignal", "aspect-[4/3]"]],
  ["W12 Keşfet listesi ve ilçe verisi", "src/app/panel/talepler/page.tsx", ["<ExploreResults", "<ExploreRequestCard", "district: true,", "district={request.district}"]],
  ["W8 OpenStreetMap atfı (ODbL, 19 OSM kaydı)", "src/components/home/v1/HomeOnePlans.tsx", ["© OpenStreetMap katkıcıları"]],
] as const) {
  const text = src(rel);
  const missing = needles.filter((n) => !text.includes(n));
  check(id, missing.length === 0, missing.join(" | "));
}
const pc = src("src/components/visuals/PlanetCover.tsx");
check("W9 kök konumu çağırana bırakır (sabit relative absolute'u ezmez)", !/className=\{`relative /.test(pc) && pc.includes("hasPosition"));
check("W10 şerit odakta kayar ve işaret katmanı görüntüyle aynı katmanda", pc.includes('containerType: "inline-size"') && pc.includes("cqw") && pc.includes("clamp(") && !pc.includes("object-cover"));

console.log(`verify-planet-cover-v1: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
