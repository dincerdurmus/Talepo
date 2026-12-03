/**
 * ÜRÜN AİLESİ ALANI SÖZLEŞMESİ (2026-12-03).
 *
 * Canlıda görüldü: "bebek arabası" yazınca kartta "Ürün: Bebek arabası" ve
 * "Ürün: bebek" iki satır çıkıyordu. Neden: ürün ailesi alanına
 * (`babyProductType`, `kitchenProductType`, `healthProductType`) seçenek
 * etiketinin tek sözcüğü bağlanıyordu. Ölçüm (kart dökümünün 784 cümlesi): 91
 * bağlamanın 89'u kayıtta olmayan bir sözcüktü ("bebek", "koltuğu", "mama",
 * "takımı", "ıslak", "göğüs"); değişiklikten sonra 54 bağlamanın 54'ü
 * kayıttaki seçenek.
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-product-family-field-v1.ts
 */
import assert from "node:assert/strict";

import { mergeAnswersIntoUnderstoodFacts } from "../src/app/talep/ui-helpers";
import { REQUEST_CATEGORIES } from "../src/lib/request-category-engine";
import { isProductFamilyFieldKey, matchProductFamilyOption } from "../src/lib/request-composer/product-family-field";
import { buildUnderstoodFacts } from "../src/lib/request-composer/ui-helpers";
import { projectUserAnswers } from "../src/lib/request-composer/v2/answer-apply-plan";
import { enrichUnderstoodFacts } from "../src/lib/request-composer/v2/understood-facts";
import { REQUEST_VIEW_CORPUS, produceRequestView } from "./lib/request-view-v1";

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

const registry = new Map<string, Set<string>>();
for (const category of REQUEST_CATEGORIES) {
  for (const field of category.fields ?? []) {
    if (isProductFamilyFieldKey(field.key) && field.options?.length) registry.set(`${category.id}.${field.key}`, new Set(field.options.map((option) => String(option.label ?? option.value))));
  }
}
const familyOf = (text: string): string => {
  const view = produceRequestView(text);
  return Object.entries(view.state.fields as Record<string, { kind?: string; value?: unknown }>)
    .filter(([key, field]) => isProductFamilyFieldKey(key) && field?.kind === "VALUE")
    .map(([, field]) => String(field.value))
    .join(",");
};

console.log("\n=== PRODUCT FAMILY FIELD V1 ===\n");

check(
  "the family fields are the product type fields other than the product itself",
  isProductFamilyFieldKey("babyProductType") && isProductFamilyFieldKey("kitchenProductType") && isProductFamilyFieldKey("healthProductType") &&
    !isProductFamilyFieldKey("productType") && !isProductFamilyFieldKey("brand") && registry.has("baby.babyProductType") && registry.has("home-kitchen.kitchenProductType"),
  [...registry.keys()].join(","),
);

/* 1. Aile kayıttaki seçenektir. */
const RIGHT: Array<[string, string]> = [
  ["bebek arabası", "Bebek arabası / puset"], ["ikiz puset", "Bebek arabası / puset"], ["oto koltuğu", "Oto koltuğu / ana kucağı"], ["ana kucağı", "Oto koltuğu / ana kucağı"],
  ["mama sandalyesi", "Mama sandalyesi"], ["katlanır mama sandalyesi", "Mama sandalyesi"], ["emzik", "Emzik / diş kaşıyıcı"], ["wee baby emzik", "Emzik / diş kaşıyıcı"], ["biberon", "Biberon / suluk"],
  ["bebek bezi 4 numara toptan", "Bebek bezi / alt değiştirme"], ["park yatak", "Beşik / park yatak"], ["beşik", "Beşik / park yatak"], ["Göğüs pompası arıyorum", "Göğüs pompası / süt saklama"],
  ["ıslak mendil toptan", "Islak mendil / pişik bakımı"], ["oyuncak araba", "Oyuncak"], ["çelik tencere", "Tencere / tava"], ["tava döküm 28 cm", "Tencere / tava"], ["düdüklü tencere 7 litre", "Tencere / tava"],
  ["6 kişilik yemek takımı arıyorum", "Yemek / tabak takımı"], ["Toptan bardak arıyorum, 500 adet", "Bardak / kadeh"],
  ["Tencere seti arıyorum", "Tencere / tava"], ["granit tencere seti", "Tencere / tava"], ["bardak takımı", "Bardak / kadeh"],
  /* En uzun ifade kazanır: aksesuar ailesi, içinde geçen ana ürünün ailesine düşmez. */
  ["Bebek arabası aksesuarı arıyorum", "Bebek arabası aksesuarı"], ["Oto koltuğu aksesuarı arıyorum", "Oto koltuğu aksesuarı"], ["Emzik aksesuarı arıyorum", "Emzik aksesuarı / temizliği"],
];
const wrong = RIGHT.filter(([text, family]) => familyOf(text) !== family).map(([text]) => `${text}=${familyOf(text)}`);
check("a written product is bound to its family in the registry", wrong.length === 0, wrong.join(" ; "));

/* 2. Tek sözcük aile olmaz. */
const EMPTY = ["şef bıçak seti", "porselen kahve fincanı takımı 6 kişilik", "Çelik tencere kapağı arıyorum 24 cm", "mutfak bataryası spiralli", "Prefabrike mutfak arıyorum", "bebek küveti", "kameralı bebek telsizi",
  "çocuk bisikleti", "saklama kabı seti cam", "hasta yatağı motorlu havalı yatakla", "banyo dolabı"];
const leaked = EMPTY.filter((text) => familyOf(text) !== "").map((text) => `${text}=${familyOf(text)}`);
check("a stray word of an option label never becomes the family", leaked.length === 0, leaked.join(" ; "));
check(
  "a spare part request does not take the family of the product it is for",
  familyOf("Bebek arabası için tekerlek arıyorum") === "" && familyOf("bebek arabası") === "Bebek arabası / puset",
  familyOf("Bebek arabası için tekerlek arıyorum"),
);

/* 3. Bağlama kuralı. */
const options = [{ label: "Bebek arabası / puset" }, { label: "Mama sandalyesi" }, { label: "Sterilizatör / mama hazırlama" }, { label: "Emzik / diş kaşıyıcı" }, { label: "Tencere / tava" },
  { label: "Yemek / tabak takımı" }, { label: "Mutfak / banyo armatürü" }, { label: "Diğer bebek ürünü" }];
const fold = (value: string) => value.toLocaleLowerCase("tr-TR").replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u");
const hasWord = (text: string, needle: string) => new RegExp(`(^|[^a-z0-9])${needle}([^a-z0-9]|$)`).test(text);
const match = (text: string, productType: string | null) =>
  matchProductFamilyOption({ options, foldedText: fold(text), productType, fold, hasWord, isEscape: (folded) => /diger/.test(folded) })?.label ?? null;
check(
  "the whole phrase wins over a single word of a longer label",
  match("mama sandalyesi", "Mama sandalyesi") === "Mama sandalyesi" && match("bebek arabası", "bebek arabası") === "Bebek arabası / puset" && match("yemek takımı", "yemek takımı") === "Yemek / tabak takımı",
);
check(
  "a single word option needs the product's head noun, or the whole name where the label shares a head",
  match("çelik tencere", "çelik tencere") === "Tencere / tava" && match("tencere seti", "Tencere seti") === "Tencere / tava" && match("tencere kapağı", "tencere kapağı") === null && match("emzik", "Emzik") === "Emzik / diş kaşıyıcı" &&
    match("emzik askısı", "emzik askısı") === null && match("prefabrike mutfak", "prefabrike mutfak") === null && match("mutfak armatürü", "mutfak armatürü") === "Mutfak / banyo armatürü" &&
    match("diğer bebek ürünü", "diğer bebek ürünü") === null && match("tencere", null) === null,
);

/* 4. Bütün cümlelerde: bağlanan her aile kayıttadır. */
let bound = 0;
const outside: string[] = [];
for (const text of REQUEST_VIEW_CORPUS) {
  const view = produceRequestView(text);
  for (const [key, field] of Object.entries(view.state.fields as Record<string, { kind?: string; value?: unknown }>)) {
    const known = registry.get(`${view.root}.${key}`);
    if (!known || field?.kind !== "VALUE") continue;
    bound += 1;
    if (!known.has(String(field.value))) outside.push(`${text}: ${key}=${String(field.value)}`);
  }
}
check(`every family bound over ${REQUEST_VIEW_CORPUS.length} sentences is a registered option (${bound} bound)`, outside.length === 0 && bound >= 30, `${bound} bound; ${outside.slice(0, 5).join(" ; ")}`);

/* 5. Kart ürünü bir kez gösterir. */
const rowsOf = (text: string): string[] => {
  const view = produceRequestView(text);
  const facts = enrichUnderstoodFacts({ facts: buildUnderstoodFacts(view.state), understanding: view.state.understanding, categoryId: view.root });
  const answers = projectUserAnswers({ fields: view.state.fields, commonDraft: {}, touchedCommonKeys: [], categoryId: view.root, rawInput: text });
  return mergeAnswersIntoUnderstoodFacts({ facts, answers }).map((fact) => `${fact.label}: ${fact.displayValue}`);
};
const twice = ["bebek arabası", "wee baby emzik", "oto koltuğu", "mama sandalyesi", "biberon 250 ml", "çelik tencere"].filter((text) => rowsOf(text).filter((row) => row.startsWith("Ürün:")).length !== 1);
check("the card shows the product once", twice.length === 0, twice.map((text) => `${text} => ${rowsOf(text).join(" | ")}`).join(" ; "));

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
