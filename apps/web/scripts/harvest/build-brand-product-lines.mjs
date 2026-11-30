/*
 * MARKA → ÜRÜN HATTI VERİSİNİ ÜRETİR (2026-11-30)
 *
 * Girdi: `data/taxonomy-sources/raw/<site>-brand-lines-<tarih>.txt`
 * (hasat sekmesinde `reduce-brand-product-lines.browser.js` ile indirgenmiş
 * satırlar; biçim ve sağlama toplamı `reduce-brand-product-lines.mjs`
 * başında). Çıktı: `data/taxonomy-sources/brand-product-lines.json`.
 *
 *   node apps/web/scripts/harvest/build-brand-product-lines.mjs [tarih]
 *
 * Kapsam (2026-11-30): MediaMarkt ağacının tamamı (773 kategori sayfası,
 * 762 tekil düğüm); Teknosa ağacının tamamı (415 sayfada 429 aldı, bir saat
 * sonra 3 sn arayla kaldığı yerden sürdü: 790 sayfa, 762 düğüm). Koçtaş 40
 * sayfadan sonra Akamai davranış doğrulaması (insan testi) gösteriyor;
 * aşılmadı, kullanılmadı.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseLineFile, mergeSiteLines, SOURCE_BITS } from "./reduce-brand-product-lines.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..", "..");
const date = process.argv[2] ?? "2026-11-30";
const rawDir = join(root, "data", "taxonomy-sources", "raw");

/* Sekmede ölçülen sağlama toplamları; aktarımda satır kaybını yakalar. */
const EXPECTED = {
  mediamarkt: { lines: 816, brands: 173, checksum: 1456510 },
  teknosa: { lines: 883, brands: 187, checksum: 1832581 },
};

const sites = [];
for (const site of ["mediamarkt", "teknosa", "koctas"]) {
  const p = join(rawDir, `${site}-brand-lines-${date}.txt`);
  if (!existsSync(p)) continue;
  const text = readFileSync(p, "utf8");
  const parsed = parseLineFile(text);
  const lines = text.split("\n").filter(Boolean).length;
  const exp = EXPECTED[site];
  if (exp && (exp.lines !== lines || exp.brands !== Object.keys(parsed.brands).length || exp.checksum !== parsed.checksum)) {
    throw new Error(`${site}: sağlama tutmadı (${lines} satır, ${Object.keys(parsed.brands).length} marka, ${parsed.checksum})`);
  }
  sites.push({ site, bit: SOURCE_BITS[site], parsed });
}

const merged = mergeSiteLines(sites);
const out = {
  source: "MediaMarkt ve Teknosa kamusal kategori ağaçları ve marka süzgeçleri",
  harvestedAt: date,
  generator: "apps/web/scripts/harvest/build-brand-product-lines.mjs",
  sourceBits: SOURCE_BITS,
  coverage: {
    mediamarkt: "tam ağaç: 773 kategori sayfası, 762 tekil düğüm",
    teknosa: "tam ağaç: 790 kategori sayfası, 762 düğüm",
    koctas: "kullanılmadı: 40 sayfadan sonra insan doğrulaması istiyor",
  },
  note: "Satır biçimi: l = [etiketSırası, siteBitleri, ürünSayısı, altTürEtiketleri?]. Aksesuar hatları dışarıda; markalar katalog anahtarlarıyla süzüldü.",
  counts: { labels: merged.labels.length, brands: Object.keys(merged.brands).length },
  labels: merged.labels,
  brands: merged.brands,
};
const target = join(root, "data", "taxonomy-sources", "brand-product-lines.json");
writeFileSync(target, JSON.stringify(out) + "\n");
console.log(`yazıldı: ${target}`, JSON.stringify(out.counts));
