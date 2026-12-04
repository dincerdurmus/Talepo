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
];
const BRANDS = ["samsung", "lg", "philips", "sony", "vestel", "xiaomi", "arçelik", "bosch", "beko", "tefal", "dyson", "apple"];

const RETAIL = new Set(["appliances", "home-kitchen", "technology", "baby", "furniture"]);
const alone = new Map(PRODUCTS.map((product) => [product, card(`${product} arıyorum`).root] as const));
const rootless = PRODUCTS.filter((product) => !RETAIL.has(alone.get(product) ?? ""));
check("every product in the list has a retail category of its own", rootless.length === 0, rootless.map((p) => `${p} → ${alone.get(p) || "-"}`).join(" | "));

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

/* 3 — marka kartta yine okunur; kural markayı silmez, yalnız kategori oyunu ürüne bırakır. */
const brandKept = card("samsung klavye arıyorum").brand === "Samsung" && card("tefal ütü arıyorum").brand === "Tefal" && card("lg kulaklık arıyorum").brand === "LG";
check("the brand is still read on the card", brandKept, [card("samsung klavye arıyorum").brand, card("tefal ütü arıyorum").brand, card("lg kulaklık arıyorum").brand].join(" | "));

/* 4 — ürün adı yoksa marka eskisi gibi belirler. */
check("with no product named the brand still decides", card("samsung 55").root === "technology" && card("samsung arıyorum").root === "appliances", `${show("samsung 55")} | ${show("samsung arıyorum")}`);

/* 5 — markayı kendi adında taşıyan kanonik ad aynen kalır ("beko loder" bir iş makinesidir). */
const loader = findCanonicalCategoryClaim("beko loder arıyorum");
check("a catalogue name that carries a brand word keeps its own category", loader?.kind === "unique" && loader.categoryId === "machinery" && card("beko loder arıyorum").root === "machinery", `${loader?.kind} ${loader?.kind === "unique" ? loader.categoryId : ""} | ${show("beko loder arıyorum")}`);

/* 6 — iddia yalnız perakende köklerinde kullanılır: yalın "hoparlör" otomotiv yaprağıdır, "jbl hoparlör" oraya sürülmez. */
check("a retail brand is not pulled into a non-retail leaf", card("jbl hoparlör arıyorum").root !== "automotive" && card("lg hoparlör arıyorum").root !== "automotive", `${show("jbl hoparlör arıyorum")} | ${show("lg hoparlör arıyorum")}`);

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
