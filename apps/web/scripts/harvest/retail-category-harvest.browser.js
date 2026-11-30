/*
 * PERAKENDE KATEGORİ HASADI — TARAYICI TARAFI (2026-11-30)
 *
 * Kurucu: "mediamarkt ya da teknosa ya da koçtaştan o ürün ve markaları
 * tekrardan eksiksiz çekmek lazım" (Dyson: saç düzleştirici, hava
 * temizleyici, robot süpürge...). Bu dosya hasadın KENDİSİDİR; çıktısı
 * `data/taxonomy-sources/raw/*-brand-lines-<tarih>.txt` dosyalarıdır ve
 * `build-brand-product-lines.mjs` onlardan marka → ürün hattı verisini üretir.
 *
 * NASIL KOŞULUR. Her blok ilgili sitenin herhangi bir sayfası açıkken o
 * sekmenin konsolunda (ya da tarayıcı aracının javascript yürütücüsünde)
 * çalıştırılır. Sayfa aynı kökenden kendi kamusal kategori sayfalarını
 * okur; oturum açılmaz, erişim sınırı aşılmaz, istekler arasında en az 1 sn
 * beklenir ve 403/429 art arda gelirse hasat durur (scraping bypass yok).
 * Alınan şey yalnız kategori ağacı, kategori adları ve her kategorideki
 * marka süzgecidir (ve MediaMarkt'ta "Ürün Tipi" süzgeci); ürün sayfası,
 * fiyat ya da görsel alınmaz.
 *
 * SONUÇ. `window.__mmHarvest`, `window.__tkHarvest`, `window.__kcHarvest`
 * nesnelerindeki `nodes` alanı ham hasattır. Kökenler ayrı olduğu ve ham
 * hasat büyük olduğu için indirgeme de aynı sekmede yapılır: dosyanın
 * sonundaki `mmTree()` / `tkTree()` ham düğümleri indirgeyicinin ağaç
 * biçimine çevirir, `reduce-brand-product-lines.browser.js` kaynağı
 * `new Function(src)()` ile sekmeye yüklenir ve `exportLines(...)` çıktısı
 * (L/B/S satırları ve sağlama toplamı) `data/taxonomy-sources/raw/
 * <site>-brand-lines-<tarih>.txt` olarak kaydedilir. Sağlama toplamı:
 * B satırlarında etiket*7+sayı, S satırlarında etiket*3+sayı.
 */

/* ---------------- MediaMarkt (mediamarkt.com.tr) ---------------- */
async function mmRaw(url) {
  const r = await fetch(url, { credentials: "omit" });
  const t = await r.text();
  const m = t.match(/window\.__PRELOADED_STATE__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/);
  if (!m) return { status: r.status, err: "no state" };
  const st = JSON.parse(m[1].replace(/:undefined/g, ":null"));
  return { status: r.status, a: st.apolloState };
}
async function mmCat(id) {
  const num = String(id).replace("CAT_TR_MM_", "");
  const s = await mmRaw(`/tr/category/x-${num}.html`);
  if (!s.a) return { status: s.status, err: s.err };
  const ck = Object.keys(s.a.ROOT_QUERY).find((x) => x.startsWith("categoryV4"));
  const v = ck ? s.a.ROOT_QUERY[ck] : null;
  if (!v || !v.facets) return { status: s.status, err: "no categoryV4" };
  const f = (n) => v.facets.find((x) => x.name === n)?.elements ?? [];
  return {
    status: s.status,
    total: v.totalProducts,
    crumbs: (v.breadcrumbs ?? []).map((b) => b.name ?? b.label),
    children: f("Kategori").map((e) => ({ id: e.categoryId, name: e.name, n: e.totalProducts })),
    brands: f("Marka").map((e) => [e.name, e.totalProducts]),
    types: f("Ürün Tipi").map((e) => [e.name, e.totalProducts]),
  };
}
async function harvestMediaMarkt() {
  const roots = [465595, 504925, 465751, 678536, 640513, 465682, 465707, 465737, 465820, 465862, 90394, 90527];
  const H = (window.__mmHarvest = { started: new Date().toISOString(), nodes: {}, queue: roots.map((n) => ({ id: `CAT_TR_MM_${n}`, parent: null })), done: 0, errors: [], status: "running" });
  const seen = new Set();
  let consecutiveErr = 0;
  while (H.queue.length && H.status === "running") {
    const { id, parent } = H.queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    let r;
    try { r = await mmCat(id); } catch (e) { r = { err: String(e) }; }
    if (r.err || r.status !== 200) {
      H.errors.push({ id, status: r.status, err: r.err });
      if (++consecutiveErr >= 5) { H.status = "stopped-errors"; break; }
      await new Promise((res) => setTimeout(res, 5000));
      continue;
    }
    consecutiveErr = 0;
    H.nodes[id] = { p: parent, c: r.crumbs, t: r.total, b: r.brands, ty: r.types, ch: r.children.map((c) => c.id) };
    for (const c of r.children) if (!seen.has(c.id)) H.queue.push({ id: c.id, parent: id });
    H.done++;
    await new Promise((res) => setTimeout(res, 1000));
  }
  if (H.status === "running") H.status = "finished";
  H.finished = new Date().toISOString();
}

/* ---------------- Teknosa (teknosa.com) ---------------- */
function tkCount(txt) {
  const m = txt.match(/^(.*?)\s*\(([\d.]+)\)\s*$/);
  return m ? { name: m[1].replace(/ /g, " ").trim(), n: +m[2].replace(/\./g, "") } : { name: txt, n: null };
}
async function tkCat(code) {
  const r = await fetch(`/-c-${code}`, { credentials: "same-origin" });
  const t = await r.text();
  const doc = new DOMParser().parseFromString(t, "text/html");
  const groups = [...doc.querySelectorAll(".fgp")];
  const byTitle = (re) => groups.find((g) => re.test((g.querySelector(".fgp-title")?.textContent ?? "").trim()));
  const items = (g) => (g ? [...g.querySelectorAll(".fgp-item")].map((it) => {
    const { name, n } = tkCount(it.textContent.replace(/\s+/g, " ").trim());
    const href = it.querySelector("a")?.getAttribute("href") ?? "";
    const c = (href.match(/category%3A(\d+)/) ?? href.match(/-c-(\d+)/) ?? [])[1] ?? null;
    return { name, n, code: c };
  }) : []);
  const crumbs = [...doc.querySelectorAll("[class*=breadcrumb] a, [class*=breadcrumb] span")].map((a) => a.textContent.trim()).filter(Boolean);
  return { status: r.status, title: doc.querySelector("h1")?.textContent.trim() ?? null, crumbs: [...new Set(crumbs)], children: items(byTitle(/^Alt Kategoriler/)), brands: items(byTitle(/^Marka/)) };
}
async function harvestTeknosa() {
  const H = (window.__tkHarvest = { started: new Date().toISOString(), nodes: {}, queue: [], done: 0, errors: [], status: "running" });
  for (let c = 100; c <= 125; c++) H.queue.push({ code: String(c), parent: null });
  const seen = new Set();
  let consecutiveErr = 0;
  while (H.queue.length && H.status === "running") {
    const { code, parent } = H.queue.shift();
    if (seen.has(code)) continue;
    seen.add(code);
    let r;
    try { r = await tkCat(code); } catch (e) { r = { err: String(e) }; }
    if (r.err || r.status !== 200) {
      H.errors.push({ code, status: r.status, err: r.err });
      if ((r.status === 403 || r.status === 429) && ++consecutiveErr >= 5) { H.status = "stopped-errors"; break; }
      await new Promise((res) => setTimeout(res, 4000));
      continue;
    }
    consecutiveErr = 0;
    if (!r.title && !r.children.length && !r.brands.length) continue;
    H.nodes[code] = { p: parent, title: r.title, c: r.crumbs, b: r.brands.map((x) => [x.name, x.n]), ch: r.children.map((x) => [x.code, x.name, x.n]) };
    for (const k of r.children) if (k.code && !seen.has(k.code) && k.code !== code) H.queue.push({ code: k.code, parent: code });
    H.done++;
    await new Promise((res) => setTimeout(res, 1200));
  }
  if (H.status === "running") H.status = "finished";
  H.finished = new Date().toISOString();
}

/* ---------------- Koçtaş (koctas.com.tr) ---------------- */
async function harvestKoctas() {
  const links = new Map();
  for (const a of document.querySelectorAll("a")) {
    const h = a.getAttribute("href") ?? "";
    const m = h.match(/^\/(?:[\w-]+\/)*([\w-]+)\/c\/(\d+)$/);
    if (m && !links.has(m[2])) links.set(m[2], { code: m[2], href: h, text: a.textContent.replace(/\s+/g, " ").trim() });
  }
  const H = (window.__kcHarvest = { started: new Date().toISOString(), nodes: {}, queue: [...links.values()], done: 0, errors: [], status: "running" });
  let consecutiveErr = 0;
  while (H.queue.length && H.status === "running") {
    const item = H.queue.shift();
    let status = 0;
    try {
      const r = await fetch(item.href, { credentials: "same-origin" });
      status = r.status;
      if (r.status !== 200) throw new Error("status " + r.status);
      const doc = new DOMParser().parseFromString(await r.text(), "text/html");
      const brandBox = [...doc.querySelectorAll(".fbox")].find((b) => b.querySelector(".fb-header-title")?.textContent.trim() === "Marka");
      const brands = brandBox ? [...new Set([...brandBox.querySelectorAll("label")].map((l) => l.textContent.replace(/\s+/g, " ").trim()).filter(Boolean))] : [];
      H.nodes[item.code] = { href: item.href, text: item.text, h1: doc.querySelector("h1")?.textContent.trim() ?? null, b: brands };
      consecutiveErr = 0;
      H.done++;
    } catch (e) {
      H.errors.push({ code: item.code, status, err: String(e).slice(0, 80) });
      if ((status === 403 || status === 429) && ++consecutiveErr >= 5) { H.status = "stopped-errors"; break; }
      await new Promise((res) => setTimeout(res, 4000));
    }
    await new Promise((res) => setTimeout(res, 1200));
  }
  if (H.status === "running") H.status = "finished";
  H.finished = new Date().toISOString();
}

/* ---------------- Ağaç biçimine çevirme (indirgemeden önce) ----------------
 * İndirgeyici her düğümü { parent, label, depth, children, brands } olarak
 * bekler. Sitelerin ham hasadı bu biçimde değildir:
 *  - MediaMarkt: aynı kategori yolu bazen birden çok kimlikle gelir (köke
 *    asılı kopyalar). Yol başına tek düğüm tutulur, ebeveyni olan seçilir.
 *    Çocuklar hem `p` (bulunduğu ebeveyn) hem `ch` alanından toplanır.
 *  - Teknosa: "Alt Kategoriler" kutusu kardeş kategorilere de bağlantı
 *    verir; bu yüzden ebeveyn, kodun mevcut en uzun ön ekidir (kod
 *    uzunlukları 3 ile 9 hane arasında değişir). Ön eki olmayan ve çocuğu
 *    olmayan kökler ve kırıntı yolu kod derinliğinden kısa sayfalar
 *    yönlendirme kopyasıdır, atlanır. Etiket olarak sayfa
 *    başlığı değil kırıntı yolunun son adı kullanılır.
 */
function mmTree(nodes = window.__mmHarvest.nodes) {
  const byPath = {};
  for (const [id, n] of Object.entries(nodes)) (byPath[n.c.join(">")] ||= []).push(id);
  const drop = new Set();
  for (const ids of Object.values(byPath)) {
    if (ids.length < 2) continue;
    const keep = ids.find((i) => nodes[i].p && nodes[nodes[i].p]) || ids[0];
    ids.filter((i) => i !== keep).forEach((i) => drop.add(i));
  }
  const kids = {};
  for (const [id, n] of Object.entries(nodes)) {
    if (drop.has(id)) continue;
    if (n.p && nodes[n.p] && !drop.has(n.p)) (kids[n.p] ||= new Set()).add(id);
    for (const c of n.ch || []) if (nodes[c] && !drop.has(c)) (kids[id] ||= new Set()).add(c);
  }
  const tree = {};
  for (const [id, n] of Object.entries(nodes)) {
    if (drop.has(id)) continue;
    tree[id] = { parent: n.p && nodes[n.p] && !drop.has(n.p) ? n.p : null, label: n.c.at(-1), depth: n.c.length, children: [...(kids[id] || [])], brands: n.b || [] };
  }
  return tree;
}
function tkTree(all = window.__tkHarvest.nodes) {
  /* Kırıntı yolu, kodun derinliğinden kısa olan sayfa bir üst kategoriye
     yönlenmiştir (ör. "Wellbeing" bağlantısı "Kişisel Bakım" köküne düşer);
     onun marka süzgeci kökündür, atlanır. */
  const depthIn = (src, id) => { let d = 1; for (let L = id.length - 1; L >= 3; L--) if (src[id.slice(0, L)]) d++; return d; };
  const nodes = Object.fromEntries(Object.entries(all).filter(([id, n]) => !(Array.isArray(n.c) && n.c.length > 0 && n.c.length - 1 < depthIn(all, id))));
  const parentOf = (id) => { for (let L = id.length - 1; L >= 3; L--) { const p = id.slice(0, L); if (nodes[p]) return p; } return null; };
  const depthOf = (id) => { let d = 1; for (let p = parentOf(id); p; p = parentOf(p)) d++; return d; };
  const kids = {};
  Object.keys(nodes).forEach((i) => { const p = parentOf(i); if (p) (kids[p] ||= []).push(i); });
  const tree = {};
  for (const [id, n] of Object.entries(nodes)) {
    const parent = parentOf(id);
    const children = kids[id] || [];
    if (!parent && !children.length) continue;
    tree[id] = { parent, label: (n.c && n.c.length > 1 ? n.c.at(-1) : null) || n.title, depth: depthOf(id), children, brands: Array.isArray(n.b) ? n.b : [] };
  }
  return tree;
}
/* Örnek (MediaMarkt sekmesinde):
 *   const api = new Function(reduceSrc)();            // reduce-brand-product-lines.browser.js içeriği
 *   const out = api.exportLines({ mm: mmTree() }, new Set(bilinenMarkaAnahtarlari), 15);
 *   out.lines.join("\n")                              // → mediamarkt-brand-lines-<tarih>.txt
 * Bilinen marka anahtarları katalogdan gelir (veri kuralı 3: katalogda
 * olmayan marka hiçbir seçeneğe çıkamaz).
 */
