/**
 * MARKA, ADI YAZILMIŞ ÜRÜNÜN KATEGORİSİNİ DEĞİŞTİRMEZ (2026-12-04, ölçüldü).
 *
 * Kurucu canlıda gördü: testler geçtiği hâlde "samsung telefon 40000 tl" gibi
 * kimsenin denemediği cümleler yanlış çıkıyordu. Bu doğrulayıcı tek tek cümle
 * mühürlemez; bir DEĞİŞMEZ ölçer: ürünün tek başına gittiği kategori, başına
 * marka gelince de aynı kalır.
 *
 * Ölçüm (168 perakende markası ile 78 ürün adını çaprazlayan tarama, 13.104
 * cümle): ürünün kendi perakende kategorisi olan 10.584 cümlenin 2.873'ünde
 * (yüzde 27,1) marka kategoriyi değiştiriyordu. "samsung klavye" beyaz eşyaya, "philips kulaklık" ve "tefal
 * ütü" ev ve mutfağa, "arçelik laptop" beyaz eşyaya gidiyor, "lg kulaklık"
 * hiçbir kategoriye bağlanmıyordu.
 *
 * İkinci ölçüm (aynı markalar, perakende dışı 32 ürün adı, 5.376 cümle): kural
 * ilk yazımda yalnız perakende köklerini kapsıyordu ve 4.704 cümlenin
 * 2.268'inde marka kategoriyi yine değiştiriyordu ("bosch akü" beyaz eşyaya,
 * "sony matkap" teknolojiye). Kök sınırı kaldırıldı.
 *
 * Üç yol aynı kusuru taşıyordu ve üçü de kapatıldı: tek sözcüklük kanonik iddia
 * marka yüzünden çekirdeği kaplamıyor sayılıyordu; skorlayıcıda marka adları
 * ürün adından çok oy veriyordu; tek katalogda duran markanın alanı ürünün
 * kararını geri alıyordu. Kural: marka da ürünün adı değildir (yer, bütçe, ilan
 * durumu ve ölçü için verilen kararın aynısı).
 *
 * Kart yolu sayfanın kullandığı tek kurucudan okunur. Model ve veritabanı
 * çağrılmaz. Run: npx tsx scripts/verify-brand-does-not-move-product-v1.ts
 */
import assert from "node:assert/strict";

import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { findCanonicalCategoryClaim, withoutRetailBrands } from "../src/lib/taxonomy/phrase-classification";
import { produceRequestView } from "./lib/request-view-v1";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS — ${label}`);
  } else {
    fail += 1;
    console.log(`FAIL — ${label}${detail ? `: ${detail}` : ""}`);
  }
}

type Card = { root: string; product: string; brand: string };
const cache = new Map<string, Card>();
function card(text: string): Card {
  const hit = cache.get(text);
  if (hit) return hit;
  const view = produceRequestView(text);
  const made: Card = { root: view.root, product: String(view.fields.productType ?? ""), brand: String(view.fields.brand ?? "") };
  cache.set(text, made);
  return made;
}
const show = (text: string) => `${text} → ${card(text).root || "-"}`;

/* Değişmezin girdisi. Ürünler tek başına bir perakende köküne giden yalın adlardır; markalar birden
   çok kategoride satan ya da tek katalogda duran perakende markalarıdır. Beklenen kök yazılmaz,
   ürünün kendi cümlesinden ölçülür. */
const PRODUCTS = [
  "telefon", "tablet", "laptop", "monitör", "kulaklık", "soundbar", "yazıcı", "klavye", "mouse", "modem", "drone", "akıllı saat",
  "buzdolabı", "çamaşır makinesi", "bulaşık makinesi", "fırın", "ocak", "klima", "ütü", "kombi", "şofben", "elektrikli süpürge", "tıraş makinesi",
  "kahve makinesi", "tost makinesi", "blender", "su ısıtıcı", "tencere seti", "yemek takımı",
  /* Kategorisi tek sahipli yapraktan değil skorlayıcıdan gelen adlar; kural orada da geçerlidir. */
  "çaydanlık", "ssd", "ekran kartı", "oyun bilgisayarı",
  /* Kurucu kararıyla teknolojiye giden yalın ad (bkz. verify-bare-speaker-route-v1). */
  "hoparlör",
  /* Perakende dışı kökler: kural kökü sınırlamaz, perakende markası bunları da taşıyamaz. */
  "akü", "amortisör", "matkap", "jeneratör", "kaynak makinesi", "bebek arabası", "koltuk takımı", "tansiyon aleti", "kartvizit",
];
const BRANDS = ["samsung", "lg", "philips", "sony", "vestel", "xiaomi", "arçelik", "bosch", "beko", "tefal", "dyson", "apple"];

const alone = new Map(PRODUCTS.map((product) => [product, card(`${product} arıyorum`).root] as const));
const rootless = PRODUCTS.filter((product) => !alone.get(product) || alone.get(product) === "services");
check("every product in the list has a category of its own", rootless.length === 0, rootless.map((p) => `${p} → ${alone.get(p) || "-"}`).join(" | "));

/* 1 — değişmez: marka eklemek kategoriyi değiştirmez. */
const moved: string[] = [];
for (const product of PRODUCTS) {
  for (const brand of BRANDS) {
    const text = `${brand} ${product} arıyorum`;
    if (card(text).root !== alone.get(product)) moved.push(`${show(text)} (ürün tek başına ${alone.get(product)})`);
  }
}
check(`adding a brand does not change the category of a named product (${PRODUCTS.length * BRANDS.length} sentences)`, moved.length === 0, `${moved.length} cümle: ${moved.slice(0, 8).join(" | ")}`);

/* 2 — kurucunun gördükleri ve aynı cümlelerin bütçeli, şehirli biçimleri. */
const SEEN: Array<[string, string]> = [
  ["lg kulaklık arıyorum", "technology"],
  ["philips kulaklık arıyorum", "technology"],
  ["arçelik laptop arıyorum", "technology"],
  ["samsung klavye arıyorum", "technology"],
  ["tefal ütü arıyorum", "appliances"],
  ["samsung klavye arıyorum istanbul 2000 tl", "technology"],
  ["philips kulaklık 3 bin tl ankara", "technology"],
  ["tefal ütü 40000 tl", "appliances"],
  ["harman kardon soundbar arıyorum", "technology"],
];
const seenWrong = SEEN.filter(([text, root]) => card(text).root !== root);
check("the sentences the founder saw go to the product's own category, with a budget and a city too", seenWrong.length === 0, seenWrong.map(([text]) => show(text)).join(" | "));

/* 2b — marka emin bir kararı emin olmaktan da çıkarmaz: çok sözcüklü ad marka yüzünden kısmi sayılmaz. */
const sure = (text: string) => understandRequest({ rawInput: text } as never).category.status;
const SURE = ["sony kahve makinesi arıyorum", "apple su ısıtıcı arıyorum", "samsung klavye arıyorum", "bosch akü arıyorum"];
const unsure = SURE.filter((text) => sure(text) !== "CONFIDENT");
check(
  "a brand does not make a sure product decision unsure",
  sure("kahve makinesi arıyorum") === "CONFIDENT" && sure("su ısıtıcı arıyorum") === "CONFIDENT" && unsure.length === 0,
  unsure.map((text) => `${text} → ${sure(text)}`).join(" | "),
);

/* 3 — marka kartta yine okunur; kural markayı silmez, yalnız kategori oyunu ürüne bırakır. */
const brandKept = card("samsung klavye arıyorum").brand === "Samsung" && card("tefal ütü arıyorum").brand === "Tefal" && card("lg kulaklık arıyorum").brand === "LG";
check("the brand is still read on the card", brandKept, [card("samsung klavye arıyorum").brand, card("tefal ütü arıyorum").brand, card("lg kulaklık arıyorum").brand].join(" | "));

/* 4 — Sayısal ipucu korunur. Tek başına Samsung veya Bosch, ürün seçtirmez. */
check("a screen size still gives Samsung a product context", card("samsung 55").root === "technology", show("samsung 55"));
for (const brand of ["Samsung", "Bosch"]) {
  const text = brand.toLowerCase() + " arıyorum";
  const found = card(text);
  check("an ambiguous brand stays visible without inventing a product or category",
    found.root === "" && found.product === "" && found.brand === brand &&
    sure(text) === "UNKNOWN", show(text));
}

/* 5 — markayı kendi adında taşıyan kanonik ad aynen kalır ("beko loder" bir iş makinesidir). */
const loader = findCanonicalCategoryClaim("beko loder arıyorum");
check("a catalogue name that carries a brand word keeps its own category", loader?.kind === "unique" && loader.categoryId === "machinery" && card("beko loder arıyorum").root === "machinery", `${loader?.kind} ${loader?.kind === "unique" ? loader.categoryId : ""} | ${show("beko loder arıyorum")}`);

/* 6 — kök sınırlanmaz: perakende markası perakende dışı ürünü de taşıyamaz (ikinci ölçüm). */
const NON_RETAIL: Array<[string, string]> = [["bosch akü arıyorum", "automotive"], ["sony matkap arıyorum", "machinery"], ["samsung jeneratör arıyorum", "machinery"], ["philips bebek arabası arıyorum", "baby"]];
const nonRetailWrong = NON_RETAIL.filter(([text, root]) => card(text).root !== root);
check("a retail brand does not move a product outside retail either", nonRetailWrong.length === 0, nonRetailWrong.map(([text]) => show(text)).join(" | "));

/* 6b — ürün adı kök göstermiyorsa markanın alanı eskisi gibi belirler; marka ile aynı adı taşıyan araç modeli kazanamaz. */
check("a brand that shares its name with a vehicle model still decides when the product names no category", card("corsair kamera arıyorum").root === "technology", show("corsair kamera arıyorum"));

/* 6d — hizmet talebinde markanın alanı uzmanlığı adlandırmaya devam eder.
   Beyaz eşya servisi 2026-12-06 kurucu kararıyla (81e06ff) Hizmetler'dedir;
   "arçelik servisi" beklentisi o tarihten beri eskiydi. */
check(
  "a service request with a brand still takes the brand's field",
  card("arçelik servisi").root === "services" && card("samsung ekran değişimi").root === "technology" && card("hp danışmanlık").root === "technology",
  `${show("arçelik servisi")} | ${show("samsung ekran değişimi")} | ${show("hp danışmanlık")}`,
);

/* 6c — netleştirme isteyen ad markayla yazılınca skorlayıcının gösterdiği köke gider, markanın köküne değil. */
check("a name that needs clarification follows the scorer, not the brand's catalogue", card("tefal davlumbaz arıyorum").root === "appliances" && card("sony davlumbaz arıyorum").root === "appliances", `${show("tefal davlumbaz arıyorum")} | ${show("sony davlumbaz arıyorum")}`);

/* 7 — netleştirme isteyen ad marka yüzünden kesinleşmez. */
const hood = findCanonicalCategoryClaim("samsung davlumbaz arıyorum");
check("a name that needs clarification is not settled by dropping the brand", hood === null || hood.kind !== "unique", JSON.stringify(hood && { kind: hood.kind }));

/* 8 — kuralın kendisi. */
const dropped = (text: string) => withoutRetailBrands(text.split(" ")).join(" ");
check(
  "brand words are dropped as whole words, multi-word brands and apostrophe endings included",
  dropped("samsung klavye") === "klavye" && dropped("harman kardon soundbar") === "soundbar" && dropped("samsung'un klavyesi") === "klavyesi" &&
    dropped("lg kulaklık") === "kulaklık" && dropped("klavye samsung") === "klavye",
  [dropped("samsung klavye"), dropped("harman kardon soundbar"), dropped("samsung'un klavyesi"), dropped("lg kulaklık"), dropped("klavye samsung")].join(" | "),
);
check(
  "a brand inside another word is not dropped, and a sentence of only a brand is kept",
  dropped("samsunglu klavye") === "samsunglu klavye" && dropped("bekolu masa") === "bekolu masa" && dropped("samsung") === "samsung",
  [dropped("samsunglu klavye"), dropped("bekolu masa"), dropped("samsung")].join(" | "),
);
const direct = findCanonicalCategoryClaim("samsung klavye arıyorum");
check("the claim finder returns the product's leaf once the brand is set aside", direct?.kind === "unique" && direct.categoryId === "technology" && direct.phrase === "klavye", JSON.stringify(direct && { kind: direct.kind, phrase: direct.phrase }));

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
