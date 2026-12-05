/**
 * GÜNDELİK ÜRÜN ADI KENDİ KÖKÜNE GİDER (2026-12-05, ölçüldü).
 *
 * Kurucu: "başka hata olmadığından emin ol". Emin olunamaz; ölçülebilir. Bu
 * doğrulayıcı tek tek cümle mühürlemez, üç değişmezi geniş bir listeyle ölçer
 * (`fixtures/everyday-products-v1.ts`, elle seçilmiş 262 gündelik ad):
 *
 *   1. Ürün tek başına yazılınca kendi köküne gider. Düzeltmeden önce 270 adın
 *      63'ü yanlıştı: 56'sı hiçbir köke bağlanmıyor, 7'si yanlış köke gidiyordu
 *      ("powerbank", "harici disk", "silecek", "matkap" kategorisiz; "motorlu
 *      testere" otomotivde, "türk kahvesi makinesi" makinede).
 *   2. Önüne bir niteleyici gelince kök değişmez. Düzeltmeden önce 4.518
 *      cümlenin 561'inde ürün kategorisiz kalıyordu ("kırmızı klavye", "ucuz
 *      kulaklık", "varta akü").
 *   3. Kök dışı ürün kök dışı kalır. Ev tekstili, aydınlatma ve dekor kurucu
 *      kararıyla 11 kökün hiçbirinde değildir; bir kökü emin biçimde iddia
 *      etmek hatadır. İlk yazımda bu adlar ev ve mutfağa bağlanmıştı; taze
 *      cümle doğrulayıcısı yakaladı ve geri alındı.
 *
 * Ayrıca aynı turda kapatılan üç kusur tutulur: marka adının içindeki yer adı
 * yer değildir ("Kütahya Porselen"), araç markası olmayan marka aracın kimliği
 * değildir ("Bosch akü"), araç için yazılan ve otomotivde de adı olan şey araç
 * parçasıdır ("araba için klima").
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-everyday-products-v1.ts
 */
import assert from "node:assert/strict";

import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { findCanonicalCategoryClaim } from "../src/lib/taxonomy/phrase-classification";
import { EVERYDAY_PRODUCTS } from "./fixtures/everyday-products-v1";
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

type Decision = { root: string; status: string };
const cache = new Map<string, Decision>();
function decide(text: string): Decision {
  const hit = cache.get(text);
  if (hit) return hit;
  const category = understandRequest({ rawInput: text } as never).category;
  const made = { root: category.value ?? "", status: category.status };
  cache.set(text, made);
  return made;
}
const show = (text: string) => `${text} → ${decide(text).root || "-"}`;

const named = Object.entries(EVERYDAY_PRODUCTS).filter(([root]) => root !== "NONE");
const outside = EVERYDAY_PRODUCTS.NONE ?? [];
const total = named.reduce((sum, [, names]) => sum + names.length, 0);

/* 1 — ürün tek başına kendi köküne gider; yalın yazım ile "arıyorum" yazımı aynıdır. */
const wrongAlone: string[] = [];
for (const [root, names] of named) {
  for (const name of names) {
    for (const text of [name, `${name} arıyorum`]) {
      if (decide(text).root !== root) wrongAlone.push(`${show(text)} (beklenen ${root})`);
    }
  }
}
check(`an everyday product written alone goes to its own category (${total} names, two forms)`, wrongAlone.length === 0, `${wrongAlone.length} cümle: ${wrongAlone.slice(0, 8).join(" | ")}`);

/* 2 — önüne niteleyici gelince kök değişmez. Hizmet ve emlak adları ürün değildir, dışarıdadır. */
const MODIFIERS = ["kırmızı", "ucuz", "kaliteli", "kullanılmış", "varta"];
const moved: string[] = [];
let modified = 0;
for (const [root, names] of named) {
  if (root === "services" || root === "real-estate") continue;
  for (const name of names) {
    for (const modifier of MODIFIERS) {
      modified += 1;
      const text = `${modifier} ${name} arıyorum`;
      if (decide(text).root !== root) moved.push(show(text));
    }
  }
}
check(`a word in front of the product does not take its category away (${modified} sentences)`, moved.length === 0, `${moved.length} cümle: ${moved.slice(0, 8).join(" | ")}`);

/* 3 — kök dışı ürün kök dışı kalır: emin ya da onaylı hiçbir kök gösterilmez, niteleyiciyle de. */
const claimed = outside.flatMap((name) => [`${name} arıyorum`, `kırmızı ${name} arıyorum`]).filter((text) => decide(text).root !== "");
check(`a product outside the eleven roots is not given a category, sure or unsure (${outside.length} names)`, claimed.length === 0, claimed.map(show).join(" | "));

/* 4 — baş addan çıkarılan karar emin değildir; önündeki sözcük yanlış yazılmış bir niteleyici olabilir. */
check(
  "a category read from the head noun alone is shown for confirmation, not as certain",
  decide("kırmızı klavye arıyorum").root === "technology" && decide("kırmızı klavye arıyorum").status === "TENTATIVE" &&
    decide("varta akü arıyorum").root === "automotive" && decide("varta akü arıyorum").status === "TENTATIVE" &&
    decide("tekrlekli sandalye arıyorum").status !== "CONFIDENT",
  [decide("kırmızı klavye arıyorum"), decide("varta akü arıyorum"), decide("tekrlekli sandalye arıyorum")].map((d) => `${d.root || "-"} ${d.status}`).join(" | "),
);

/* 5 — önündeki sözcük bir şey söylüyorsa kural çalışmaz; skorlayıcının verdiği karar değişmez. */
check(
  "the head-noun rule stays out when the words in front carry meaning or the scorer already decides",
  decide("oyuncak araba").root !== "automotive" && decide("tekerlekli sandalye arıyorum").root === "health" &&
    decide("65 inç 4k televizyon").root === "technology" && decide("65 inç 4k televizyon").status === "CONFIDENT" &&
    !(decide("klima dış ünite fan motoru arıyorum").root === "automotive" && decide("klima dış ünite fan motoru arıyorum").status === "CONFIDENT"),
  [show("oyuncak araba"), show("tekerlekli sandalye arıyorum"), show("65 inç 4k televizyon"), show("klima dış ünite fan motoru arıyorum")].join(" | "),
);

/* 5b — kuralın kendisi: önündeki sözcük alan belirtiyorsa ya da taksonomide bir adsa yansız değildir. */
const head = (text: string) => {
  const claim = findCanonicalCategoryClaim(text);
  return claim?.kind === "unique" && claim.headOnly ? claim.categoryId : null;
};
check(
  "a word in front is neutral only if it names nothing: no domain word, no catalogue name",
  head("kırmızı klavye arıyorum") === "technology" && head("oto klavye arıyorum") === null && head("mikser klavye arıyorum") === null && head("makine klavye arıyorum") === null,
  [head("kırmızı klavye arıyorum"), head("oto klavye arıyorum"), head("mikser klavye arıyorum"), head("makine klavye arıyorum")].map((value) => value ?? "null").join(" | "),
);

/* 6 — marka adının içindeki yer adı yer değildir. */
const card = (text: string) => produceRequestView(text);
const porselen = card("kütahya porselen yemek takımı arıyorum");
check(
  "a place name inside a brand name is not the request's city",
  porselen.fields.brand === "Kütahya Porselen" && !porselen.fields.city && porselen.root === "home-kitchen" && !card("KÜTAHYA PORSELEN TABAK").fields.city,
  `brand=${porselen.fields.brand} city=${porselen.fields.city ?? "-"} root=${porselen.root}`,
);
check(
  "a city written apart from the brand is still read",
  card("kütahya porselen yemek takımı arıyorum istanbul").fields.city === "İstanbul" && card("kütahya porselen tabak, kütahya").fields.city === "Kütahya" &&
    card("kütahyada yemek takımı arıyorum").fields.city === "Kütahya",
  [card("kütahya porselen yemek takımı arıyorum istanbul").fields.city, card("kütahya porselen tabak, kütahya").fields.city, card("kütahyada yemek takımı arıyorum").fields.city].join(" | "),
);
check("the brand with a place in its name no longer moves the product", decide("kütahya porselen klavye arıyorum").root === "technology", show("kütahya porselen klavye arıyorum"));

/* 7 — araç markası olmayan marka aracın kimliği değildir. */
const battery = card("bosch akü arıyorum ankara 4000 tl");
check(
  "a part brand is written next to the part, a vehicle make keeps the için form",
  battery.title === "Bosch akü, Ankara" && battery.opening === "Bosch akü arıyorum." && card("bmw akü arıyorum").title === "BMW için akü" && card("ford focus akü").title === "Ford Focus için akü",
  [battery.title, battery.opening, card("bmw akü arıyorum").title, card("ford focus akü").title].join(" | "),
);

/* 8 — araç için yazılan ve otomotivde de adı olan şey araç parçasıdır. */
const VEHICLE = ["araba için klima arıyorum", "arabam için paspas arıyorum", "araba için koltuk arıyorum", "aracım için akü"];
const vehicleWrong = VEHICLE.filter((text) => decide(text).root !== "automotive");
check("a thing asked for a vehicle that also has a name in automotive is a vehicle part", vehicleWrong.length === 0, vehicleWrong.map(show).join(" | "));
check(
  "a target with no automotive sense keeps its own category, and a stroller is not a vehicle",
  decide("ev için klima arıyorum").root === "appliances" && decide("araba için çocuk koltuğu arıyorum").root === "baby" && decide("bebek arabası için yağmurluk").root === "baby" &&
    decide("bebek arabası için koltuk arıyorum").root !== "automotive",
  [show("ev için klima arıyorum"), show("araba için çocuk koltuğu arıyorum"), show("bebek arabası için yağmurluk"), show("bebek arabası için koltuk arıyorum")].join(" | "),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
