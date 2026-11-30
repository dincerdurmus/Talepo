/*
 * MARKA → ÜRÜN HATTI: SİTE ÇIKTILARINI OKUMA VE BİRLEŞTİRME (2026-11-30)
 *
 * Kategori indirgemesi `reduce-brand-product-lines.browser.js` içindedir ve
 * hasat sekmesinde koşar (kökenler ayrı, ham hasat büyük). Oradan çıkan
 * satır dosyaları burada okunur ve siteler arası birleştirilir:
 *
 *   L<i>|<etiket>                        etiket tablosu
 *   B|<anahtar>|<ad>|<etiket>:<sayı>,...  markanın ürün hatları
 *   S|<anahtar>|<hat>|<etiket>:<sayı>,... bir hattın alt türleri
 *
 * Birleştirme yalnız FARKLI siteler arasında yapılır; bir sitenin kendi
 * içindeki iki hat zaten ayrı kategoridir. Eşleşme önce birebir etiket,
 * sonra sözcük kökleri üzerindendir ("Süpürge" ~ "Elektrikli Süpürge",
 * "Saç Şekillendirme" ~ "Saç Şekillendirici", "SSD" ~ "Solid State Disk
 * Drive (SSD)"). Birleşik bir etiket ("Çay & Kahve Makinesi") karşı sitede
 * iki ayrı hatla eşleşirse kendisi eklenmez, iki hattın site bitine yazılır.
 * Hiçbir etiket ya da marka uydurulmaz.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const shared = new Function(readFileSync(join(here, "reduce-brand-product-lines.browser.js"), "utf8"))();
export const { reduceBrandProductLines, exportLines, fold } = shared;

export const SOURCE_BITS = { mediamarkt: 1, teknosa: 2, koctas: 4 };

/** Satır dosyası → { labels: string[], brands: { key: { n, rows: [[i, n]], subs: { i: [[si, n]] } } }, checksum } */
export function parseLineFile(text) {
  const labels = [];
  const brands = {};
  let checksum = 0;
  for (const line of String(text).split("\n")) {
    if (!line) continue;
    const parts = line.split("|");
    if (parts[0].startsWith("L")) {
      labels[Number(parts[0].slice(1))] = parts.slice(1).join("|");
      continue;
    }
    const pairs = (parts[3] ?? "").split(",").filter(Boolean).map((x) => x.split(":").map(Number));
    if (parts[0] === "B") {
      brands[parts[1]] = { n: parts[2], rows: pairs, subs: {} };
      for (const [i, n] of pairs) checksum += i * 7 + n;
    } else if (parts[0] === "S") {
      brands[parts[1]].subs[Number(parts[2])] = pairs;
      for (const [i, n] of pairs) checksum += i * 3 + n;
    }
  }
  return { labels, brands, checksum };
}

const STOP = new Set(["ve", "ile", "icin", "urun", "urunu", "urunleri", "cihaz", "cihazi", "cihazlari", "ekipman", "ekipmanlari", "sistem", "sistemi", "sistemleri", "seti", "set"]);
/* Siteler arası eşleşmede ayırt edici olmayan sözcükler. */
const GENERIC = new Set(["elektrikli", "makine", "makinesi", "makineleri", "aleti", "alet", "aletleri"]);
const SYNONYM = { tv: "televizyon" };

function words(text) {
  return String(text ?? "")
    .replace(/\([^)]*\)/g, " ")
    .split(/[\s&,/]+/u)
    .map((w) => fold(w).replace(/(leri|lari|ler|lar)$/u, ""))
    .map((w) => SYNONYM[w] ?? w)
    .filter((w) => w.length > 1 && !STOP.has(w) && !GENERIC.has(w));
}
/** Sözcük kökü kümesi: her sözcüğün ilk altı harfi ("şekillendirme" ~ "şekillendirici"). */
function stemsKey(text) {
  return [...new Set(words(text).map((w) => w.slice(0, 6)))].sort().join(" ");
}
export function segments(label) {
  return String(label ?? "").replace(/\([^)]*\)/g, " ").split(/\s*(?:&|,|\/|\bve\b)\s*/iu).map((s) => s.trim()).filter(Boolean);
}
function variants(label) {
  const keys = new Set([stemsKey(label)]);
  for (const seg of segments(label)) keys.add(stemsKey(seg));
  const paren = String(label).match(/\(([^)]+)\)/);
  if (paren) keys.add(stemsKey(paren[1]));
  keys.delete("");
  return keys;
}
const exactKey = (label) => fold(label);
/* Sarf ve aparat hatları ürün değildir ("Diskler & Aparat", "TV Askı Aparatı");
   sekmedeki aksesuar süzgecinden kaçanlar burada düşer. */
const CONSUMABLE = /(aparat|\bdiskler\b)/iu;

/**
 * Siteler arası birleştirme. `sites` sırası önceliktir (önce MediaMarkt):
 * [{ bit, parsed }]. Çıktı: { labels: string[], brands: { key: { n, l: [[labelIdx, mask, n, subIdx[]?]] } } }.
 */
export function mergeSiteLines(sites) {
  const perBrand = new Map();
  for (const { bit, parsed } of sites) {
    for (const [bk, b] of Object.entries(parsed.brands)) {
      let entry = perBrand.get(bk);
      if (!entry) perBrand.set(bk, (entry = { names: [], items: [] }));
      entry.names.push(b.n);
      for (const [li, n] of b.rows) {
        const label = parsed.labels[li];
        if (!label || CONSUMABLE.test(label)) continue;
        const subs = (b.subs[li] ?? []).map(([si, sn]) => [parsed.labels[si], sn]).filter(([s]) => s);
        const v = variants(label);
        const ek = exactKey(label);
        let cands = entry.items.filter((it) => !(it.mask & bit) && it.exact.has(ek));
        if (!cands.length) cands = entry.items.filter((it) => !(it.mask & bit) && [...v].some((k) => it.keys.has(k)));
        if (cands.length > 1 && segments(label).length > 1) {
          for (const it of cands) { it.mask |= bit; it.n += n; }
          continue;
        }
        let it = cands.length ? cands.sort((x, y) => y.n - x.n)[0] : null;
        if (!it) entry.items.push((it = { mask: 0, n: 0, labels: new Map(), exact: new Set(), keys: new Set(), subs: new Map() }));
        it.mask |= bit;
        it.n += n;
        it.labels.set(label, (it.labels.get(label) ?? 0) + n);
        it.exact.add(ek);
        for (const k of v) it.keys.add(k);
        for (const [s, sn] of subs) {
          const sk = stemsKey(s) || exactKey(s);
          const cur = it.subs.get(sk) ?? { labels: new Map(), n: 0 };
          cur.n += sn;
          cur.labels.set(s, (cur.labels.get(s) ?? 0) + sn);
          it.subs.set(sk, cur);
        }
      }
    }
  }

  /* Görünen ad: en az parçalı, parantezsiz ("SSD", "Solid State Disk Drive (SSD)" değil), sonra en çok ürünlü, sonra en kısa yazım. */
  const paren = (label) => Number(/\(/.test(label));
  const pickLabel = (labels) => [...labels.entries()]
    .sort((a, b) => segments(a[0]).length - segments(b[0]).length || paren(a[0]) - paren(b[0]) || b[1] - a[1] || a[0].length - b[0].length)[0][0];
  const table = [];
  const index = new Map();
  const idx = (label) => {
    if (!index.has(label)) { index.set(label, table.length); table.push(label); }
    return index.get(label);
  };
  const brands = {};
  for (const bk of [...perBrand.keys()].sort()) {
    const entry = perBrand.get(bk);
    /* Marka adı: büyük harfli MediaMarkt yazımı yerine karışık harfli olan. */
    const name = [...entry.names].sort((x, y) => Number(x === x.toLocaleUpperCase("tr-TR")) - Number(y === y.toLocaleUpperCase("tr-TR")))[0];
    const rows = entry.items
      .map((it) => {
        const row = [idx(pickLabel(it.labels)), it.mask, it.n];
        const subs = [...it.subs.values()].sort((x, y) => y.n - x.n).map((s) => idx(pickLabel(s.labels)));
        if (subs.length) row.push(subs);
        return row;
      })
      .sort((x, y) => y[2] * popcount(y[1]) - x[2] * popcount(x[1]) || y[2] - x[2] || x[0] - y[0]);
    brands[bk] = { n: name, l: rows };
  }
  return { labels: table, brands };
}

function popcount(mask) {
  let c = 0;
  for (let m = mask; m; m >>= 1) c += m & 1;
  return c;
}
