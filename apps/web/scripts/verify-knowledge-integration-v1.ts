/**
 * BİLDİĞİMİZ ŞEY TALEP AKIŞINDA GÖRÜNÜYOR MU (envanter ölçümü, 2026-11-30).
 *
 * Kurucu: "bildiğimiz tüm şeyleri entegre ettiğimize ve görüldüğüne emin ol."
 * Envanter dört kopukluk gösterdi; her biri burada kalıcı bir kontroldür:
 *
 *   K1. Yeni hasat (MediaMarkt + Teknosa) yalnız marka → ürün yönünde
 *       okunuyordu; ürün yazanın marka listesi eski 35 tipe bakıyordu.
 *   K2. Otomotivde bakım, lastik ve diğer uçları gezintinin üçüncü kolonunda
 *       yoktu. DİKKAT: bu kolon ekranda çizilmez (KB-26); K2 yalnız yardımcı
 *       katmanı ölçer. Kutucukla seçimin ekran ölçümü
 *       verify-tile-follow-up-v1'dedir ve bu kolonu oradan okur.
 *   K3. Katalogdaki 803 modelin 256'sı yazınca tam okunmuyordu.
 *   K4. Çok sözcüklü ve bağlamla kayıtlı katalog markaları okunmuyordu.
 *
 * TABAN SINIRLARI HEDEF DEĞİLDİR. Aşağıdaki sayılar 2026-11-30 ölçümünden
 * SONRA, ölçülen değerin hemen altına konuldu; yalnız geriye gidişi yakalar.
 */
import { ensureTaxonomyLoaded, isTaxonomyLeaf, listAllTaxonomyNodes } from "../src/lib/taxonomy";
import * as BC from "../src/lib/ai/parser/brand-catalog";
import { brandsForProductName } from "../src/lib/knowledge/product-brands";
import { loadAutomotiveDataset } from "../src/lib/catalog/automotive/dataset";
import { syncFromText } from "../src/lib/request-composer/sync";
import {
  browseNodeToSelection,
  createBrowseWalkState,
  listBrowseCascadeColumns,
  selectBrowseWalkAtColumn,
  type BrowseWalkState,
} from "../src/lib/request-composer/ui-helpers";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}
const tr = (s: unknown) => String(s ?? "").toLocaleLowerCase("tr-TR").replace(/ı/g, "i");
const value = (f: { kind?: string; value?: unknown } | undefined) => (f?.kind === "VALUE" ? String(f.value ?? "") : "");
const read = (text: string) => {
  const s = syncFromText(null, text).state;
  return { cat: s.categoryId ?? "", brand: value(s.fields.brand), model: value(s.fields.model), year: value(s.fields.modelYear) };
};

ensureTaxonomyLoaded();
const leaves = listAllTaxonomyNodes().filter(isTaxonomyLeaf);

/* K1. Ürün → marka. */
const catalogNames = new Set(
  [BC.APPLIANCE_BRANDS, BC.TECHNOLOGY_BRANDS, BC.HOME_KITCHEN_BRANDS, BC.MACHINERY_BRANDS, BC.BABY_BRANDS, BC.FURNITURE_BRANDS, BC.TIRE_BRANDS, BC.AUTOMOTIVE_BRANDS]
    .flatMap((list) => list.map((b) => b.canonical)),
);
let withMarket = 0;
const offCatalog: string[] = [];
for (const leaf of leaves) {
  const brands = brandsForProductName(leaf.canonicalName, leaf.categoryId);
  if (!brands) continue;
  withMarket++;
  for (const b of brands) if (!catalogNames.has(b)) offCatalog.push(`${leaf.canonicalName}: ${b}`);
}
/* Ölçüm 2026-11-30: 59 uçtan 80'e çıktı. */
check("K1a market brand lists cover at least 78 leaves", withMarket >= 78, `${withMarket}`);
/* Katalog tek marka otoritesidir: listeye katalogda olmayan ad çıkamaz.
   2026-11-30'da eski dosyada (2026-08-22, üreteci kayıp: KB-3) karşılığı
   olmayan beş ad ölçülmüş ve KB-25'e yazılmıştı; 2026-12-01'de dördü kataloğa
   eklendi, "Black" Black+Decker'a bağlandı. İstisna listesi artık yok. */
check("K1b every listed brand is a catalog brand", offCatalog.length === 0, offCatalog.slice(0, 5).join("; "));
{
  const vacuums = brandsForProductName("Robot Süpürge", "appliances") ?? [];
  const printers = brandsForProductName("Yazıcı", "technology") ?? [];
  const watches = brandsForProductName("Akıllı saat", "technology") ?? [];
  check("K1h the five recorded names are catalog brands now",
    vacuums.includes("Roborock") && vacuums.includes("Black+Decker") && !vacuums.includes("Black") && printers.includes("Epson") && watches.includes("Amazfit"),
    `${vacuums.join(",")} | ${printers.join(",")} | ${watches.join(",")}`);
  check("K1i Roborock is read as itself, not as Xiaomi", read("Roborock süpürge arıyorum").brand === "Roborock", read("Roborock süpürge arıyorum").brand);
  check("K1j harvested brands the catalog lacked are read", read("Epson yazıcı arıyorum").brand === "Epson" && read("Bose kulaklık arıyorum").brand === "Bose" && read("Garmin akıllı saat arıyorum").brand === "Garmin",
    `${read("Epson yazıcı arıyorum").brand} ${read("Bose kulaklık arıyorum").brand} ${read("Garmin akıllı saat arıyorum").brand}`);
  check("K1k meta alone is not a brand", read("meta veri analizi arıyorum").brand !== "Meta", read("meta veri analizi arıyorum").brand);
}
{
  const tv = brandsForProductName("Televizyon", "technology") ?? [];
  const vac = brandsForProductName("Robot Süpürge", "appliances") ?? [];
  check("K1g old lists take the catalog spelling", tv.includes("ISY") && !tv.includes("İsy") && vac.includes("Kärcher") && !vac.includes("Karcher"), `${tv.join(",")} | ${vac.join(",")}`);
}
for (const [name, cat, expect] of [
  ["Blender", "appliances", "Arzum"], ["Derin Dondurucu", "appliances", "Arçelik"],
  ["Saç Düzleştirici", "appliances", "Dyson"], ["Hava Temizleme Cihazı", "appliances", "Dyson"],
  ["Tava", "home-kitchen", "Tefal"],
] as const) {
  const brands = brandsForProductName(name, cat) ?? [];
  check(`K1c ${name} lists its market brands`, brands.length >= 3 && brands.includes(expect), brands.slice(0, 6).join(", "));
}
check("K1d a UPS does not take computer power supply brands", brandsForProductName("Kesintisiz Güç Kaynağı", "technology") === null);
check("K1e harvest brands stay inside the harvested market", brandsForProductName("Blender", "health") === null && brandsForProductName("Blender", "machinery") === null);
check("K1f an accessory leaf opens no list", brandsForProductName("Blender Aksesuarı", "appliances") === null);

/* K2. Otomotiv kutucukları. */
const reachable = new Set<string>();
function walk(w: BrowseWalkState, col: number) {
  if (col > 6) return;
  for (const node of listBrowseCascadeColumns(w)[col] ?? []) {
    reachable.add(String(node.id));
    if (["brand", "model", "generation", "attribute_bucket", "part", "part_system"].includes(node.kind)) continue;
    if (browseNodeToSelection(node) && !node.hasChildren) continue;
    walk(selectBrowseWalkAtColumn(w, col, node), col + 1);
  }
}
{
  const w0 = createBrowseWalkState();
  const auto = (listBrowseCascadeColumns(w0)[0] ?? []).find((n) => n.categoryId === "automotive")!;
  walk(selectBrowseWalkAtColumn(w0, 0, auto), 1);
}
for (const slug of ["arac-bakim", "lastik-ve-jant", "diger"]) {
  const missing = leaves.filter((l) => l.id.startsWith(`tax:automotive:${slug}:`) && !reachable.has(l.id));
  check(`K2 every ${slug} leaf is a tile`, missing.length === 0, missing.slice(0, 4).map((l) => l.canonicalName).join(", "));
}
check("K2b vehicle purchase still opens with brands", (() => {
  const w0 = createBrowseWalkState();
  const auto = (listBrowseCascadeColumns(w0)[0] ?? []).find((n) => n.categoryId === "automotive")!;
  const w1 = selectBrowseWalkAtColumn(w0, 0, auto);
  const buy = (listBrowseCascadeColumns(w1)[1] ?? []).find((n) => n.meta?.subcategorySlug === "arac-satin-alma")!;
  return (listBrowseCascadeColumns(selectBrowseWalkAtColumn(w1, 1, buy))[2] ?? []).some((n) => n.kind === "brand");
})());

/* K3. Katalog modelleri. */
const auto = loadAutomotiveDataset();
const brandName = new Map(auto.brands.map((b) => [b.id, b.name]));
let modelsOk = 0;
const modelsUnread: string[] = [];
for (const m of auto.models) {
  const got = read(`${brandName.get(m.brand_id)} ${m.name} arıyorum`).model;
  if (tr(got) === tr(m.name)) modelsOk++;
  else modelsUnread.push(`${brandName.get(m.brand_id)} ${m.name} -> ${got || "-"}`);
}
/* K3_LIST=1 okunmayan modelleri yazar (tabanın altına düşünce bakılacak yer). */
if (process.env.K3_LIST) console.log(modelsUnread.join("\n"));
/* Ölçüm 2026-11-30: 803 modelin 547'si tanınıyordu; düzeltmeden sonra 789.
   Kalan 14: bilerek dışarıda bırakılan markalar (Smart, Rover, Seres) ile
   Honda e:Ny1 ve MG ZS EV. */
check("K3a at least 780 of the catalog models read back whole", modelsOk >= 780, `${modelsOk}/${auto.models.length}`);
for (const [text, brand, model] of [
  ["Renault Grand Scenic arıyorum", "Renault", "Grand Scenic"], ["Toyota Land Cruiser arıyorum", "Toyota", "Land Cruiser"],
  ["Ford Transit Connect arıyorum", "Ford", "Transit Connect"], ["Fiat Sedici arıyorum", "Fiat", "Sedici"],
  ["Peugeot 106 arıyorum", "Peugeot", "106"], ["Cadillac Escalade arıyorum", "Cadillac", "Escalade"],
  ["Lada Niva arıyorum", "Lada", "Niva"], ["Mercedes C200 arıyorum", "Mercedes", "C200"],
  ["Volkswagen Golf arıyorum", "Volkswagen", "Golf"], ["BMW 320i arıyorum", "BMW", "320i"],
  /* Model adı ürün sözcüğüyle örtüşse de katalog onaylıyorsa modeldir. */
  ["Daihatsu Terios arıyorum", "Daihatsu", "Terios"], ["Mercedes Sprinter arıyorum", "Mercedes", "Sprinter"],
] as const) {
  const r = read(text);
  check(`K3b ${text}`, r.cat === "automotive" && r.brand === brand && r.model === model, `${r.cat} / ${r.brand} / ${r.model}`);
}
check("K3c catalog spelling is kept", read("Hyundai i30 arıyorum").model === "i30", read("Hyundai i30 arıyorum").model);
{
  const alone = read("Peugeot 2008 arıyorum");
  check("K3d a model named like a year is the model, not the year", alone.model === "2008" && alone.year === "", `${alone.model} / ${alone.year}`);
  const both = read("Peugeot 2008 arıyorum 2020 model");
  check("K3e the other year in the sentence is the model year", both.model === "2008" && both.year === "2020", `${both.model} / ${both.year}`);
  check("K3f a plain year stays a year", read("2018 model Passat arıyorum").year === "2018");
}
check("K3g everyday words are not vehicle brands", read("smart tv arıyorum").cat !== "automotive" && read("8 gb ram arıyorum").cat !== "automotive" && read("mini fırın arıyorum").cat !== "automotive");

/* K4. Katalog markaları. */
for (const [text, brand] of [
  ["New Holland traktör arıyorum", "New Holland"], ["Massey Ferguson traktör arıyorum", "Massey Ferguson"],
  ["John Deere traktör arıyorum", "John Deere"], ["Tepe Home koltuk takımı arıyorum", "Tepe Home"],
  ["Baby Jogger bebek arabası arıyorum", "Baby Jogger"], ["Schneider Electric kontaktör arıyorum", "Schneider Electric"],
  ["Aksa jeneratör arıyorum", "Aksa"], ["Durma abkant pres arıyorum", "Durma"], ["Shark süpürge arıyorum", "Shark"],
  ["Arçelik buzdolabı arıyorum", "Arçelik"],
] as const) {
  const r = read(text);
  check(`K4a ${text}`, r.brand === brand, r.brand || "-");
}
check("K4b a context-only brand is not read without its context", read("Durma arıyorum").brand === "" && read("Kale arıyorum").brand === "");
check("K4c the longest catalog spelling wins across lists", BC.findAnyCatalogBrand("philips avent biberon") === "Philips Avent" && BC.findAnyCatalogBrand("philips televizyon") === "Philips");
check("K4d catalog automotive brands are known to the sentence reader", ["Cadillac", "Lada", "Chevrolet", "Tofaş", "BYD"].every((b) => BC.findAutomotiveBrandInText(`${b} arıyorum`) === b));
/* Katalog "MINI" ve "NIO" yazar; Türkçe küçültme bunları "mını", "nıo"
   yapınca dışarıda bırakılanlar listesi tutmadı ve "mini fırın" cümlesi araç
   markası üretti (2026-12-01, verify-brand-hallucination-shapes-v1 E07 ve
   verify-request-routing-matrix-v1 yakaladı). */
for (const text of ["mini firin ariyorum", "Mini buzdolabı arıyorum", "Mini PC arıyorum", "smart tv arıyorum", "8 GB ram arıyorum"]) {
  const found = BC.findAutomotiveBrandInText(text);
  check(`K4e an everyday word is not a car brand: ${text}`, !found, String(found));
}
check("K4f Mini Cooper is still a car", read("Mini Cooper arıyorum").cat === "automotive" && read("Mini Cooper arıyorum").brand === "Mini");

if (failures.length) {
  console.error(`verify-knowledge-integration-v1: ${passed} passed / ${failures.length} failed`);
  for (const f of failures) console.error(`  FAIL ${f}`);
  process.exit(1);
}
console.log(`verify-knowledge-integration-v1: ${passed} passed / 0 failed (pazar listeli uç ${withMarket}, tam okunan model ${modelsOk}/${auto.models.length})`);
