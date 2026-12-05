/**
 * MARKA, KAPSAM DIŞI ÜRÜNE KÖK VERMEZ (2026-12-05, ölçüldü).
 *
 * Kurucu kararı (fresh-holdout ve qa/open-set A kümesi): aydınlatma, ev
 * tekstili ve dekorasyon 11 kökün dışındadır; bunlara kök iddia etmek en
 * tehlikeli hata sınıfıdır. "ampul arıyorum" kök almıyordu ama "philips ampul"
 * Beyaz Eşya'ya, "osram ampul" Ev ve Mutfak'a, "ikea avize" Mobilya'ya
 * gidiyordu: karar ürünün adından değil, yalnız markadan geliyordu.
 *
 * Ölçüm: kapsam dışı 15 ad × 20 marka × 3 yazım = 900 cümle. Düzeltmeden önce
 * 720'si bir köke gidiyordu, sonra 0.
 *
 * Sınır bilerek dar: ürün adı kendi başına kök gösteriyorsa ("bebek yastığı",
 * "masa lambası") marka o kökü korur; listede olmayan bilinmeyen sözcük
 * ("philips sonicare") markanın kökünü korur. Kural category-gate.ts içinde.
 */
import assert from "node:assert/strict";
import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { isOutOfTaxonomy } from "../src/lib/request-decisions/out-of-taxonomy";
import { OUT_OF_SCOPE_PRODUCT_EVIDENCE } from "../src/lib/request-understanding/category-gate";
import { EVERYDAY_PRODUCTS } from "./fixtures/everyday-products-v1";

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

const decide = (text: string) => understandRequest({ rawInput: text } as never).category;
const root = (text: string) => decide(text).value ?? "";

const BRANDS = ["samsung", "lg", "philips", "sony", "vestel", "xiaomi", "arçelik", "bosch", "beko", "tefal", "dyson", "apple", "osram", "karaca", "ikea", "english home", "taç", "chicco", "paşabahçe", "schafer"];
const OUTSIDE = EVERYDAY_PRODUCTS.NONE ?? [];

check("the out-of-scope list is not empty", OUTSIDE.length >= 10, String(OUTSIDE.length));
check("an out-of-scope product alone has no category", OUTSIDE.every((p) => root(`${p} arıyorum`) === ""), OUTSIDE.filter((p) => root(`${p} arıyorum`)).join(", "));

/* 1 — değişmez: marka eklemek kapsam dışı ürüne kök vermez. */
const rooted: string[] = [];
let sentences = 0;
for (const product of OUTSIDE) {
  for (const brand of BRANDS) {
    for (const text of [`${brand} ${product}`, `${brand} ${product} arıyorum`, `${product} ${brand}`]) {
      sentences += 1;
      const value = root(text);
      if (value) rooted.push(`${text} → ${value}`);
    }
  }
}
check(`in ${sentences} sentences a brand never gives an out-of-scope product a category`, rooted.length === 0, `${rooted.length}: ${rooted.slice(0, 8).join(" | ")}`);

/* 2 — karar "taksonomi dışı" olarak işaretlenir ve izi kapıdan gelir. */
const marked = decide("philips ampul");
check(
  "the decision is marked out of taxonomy with the gate's trace",
  isOutOfTaxonomy(marked) && (marked.evidence ?? []).includes(OUT_OF_SCOPE_PRODUCT_EVIDENCE),
  JSON.stringify(marked.evidence ?? []),
);

/* 3 — markanın kataloğu kararı geri alamaz (beyindeki alan izi). */
const catalogCases = ["osram ampul", "karaca havlu", "xiaomi ampul", "ikea avize"];
check("a brand's catalog domain cannot put the category back", catalogCases.every((t) => root(t) === ""), catalogCases.map((t) => `${t} → ${root(t) || "-"}`).join(" | "));

/* 4 — sınır: kendi kökü olan ürün adı markayla da o kökte kalır. */
const keeps: [string, string][] = [["philips ütü", "appliances"], ["chicco bebek yastığı", "baby"], ["chicco emzirme yastığı", "baby"], ["dyson süpürge", "appliances"], ["arçelik buzdolabı", "appliances"], ["karaca yemek takımı", "home-kitchen"], ["philips masa lambası", root("masa lambası")]];
check("a product with a category of its own keeps it with a brand", keeps.every(([t, r]) => root(t) === r), keeps.map(([t, r]) => `${t} → ${root(t) || "-"} (beklenen ${r || "-"})`).join(" | "));

/* 5 — sınır: listede olmayan bilinmeyen sözcük markanın kökünü korur. */
check("an unknown word next to a brand keeps the brand's category", root("philips sonicare") === "appliances", root("philips sonicare") || "-");

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
