/**
 * BÜTÇE CÜMLESİNİN SINIRLARI (2026-12-04).
 *
 * Bütçe düzeltmesi sırasında aynı cümlelerde üç kusur ölçüldü:
 *
 *   1. Tutar başlığa yazılıyordu: "laptop 45000 tl" başlığı "Laptop 45.000 TL",
 *      "max 10000 tl televizyon 55 inç" başlığı "Max televizyon 55 inç",
 *      "mikrodalga 1500-2000 tl arası" başlığı "Mikrodalga 1500- arası".
 *   2. Tavan sözünden sonra gelen ölçü bütçe sanılıyordu: "en fazla 55 inç
 *      televizyon" kartta bütçe 55 TL, "max 120 m2 daire" 120 TL, "max 100 bin
 *      km araba" 100.000 TL, "en fazla 2015 model araba" 2.015 TL.
 *   3. Aynı sayı hem bütçe hem adet oluyordu: "en fazla 30 bin televizyon"
 *      başlığı "30000 adet televizyon".
 *
 * Kart yolu sayfanın kullandığı tek kurucudan okunur. Model ve veritabanı
 * çağrılmaz. Run: npx tsx scripts/verify-budget-phrase-boundaries-v1.ts
 */
import assert from "node:assert/strict";

import { extractBudgetFromText, isNotMoneyAhead } from "../src/lib/ai/parser/budget";
import { withoutBudgetPhrase } from "../src/lib/ai/request-title-rules";
import { extractConstraintSemantics } from "../src/lib/request-understanding/constraint-semantics";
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

type Card = { title: string; budget: string; quantity: string };
const cache = new Map<string, Card>();
function card(text: string): Card {
  const hit = cache.get(text);
  if (hit) return hit;
  const view = produceRequestView(text);
  const made = { title: view.title, budget: view.fields.budget ?? "", quantity: view.fields.quantity ?? "" };
  cache.set(text, made);
  return made;
}
const squeeze = (value: string) => withoutBudgetPhrase(value).replace(/\s+/gu, " ").trim();
const wrong = (rows: [string, string][], got: (text: string) => string) =>
  rows.filter(([text, want]) => got(text) !== want).map(([text, want]) => `${text} → "${got(text)}" (beklenen "${want}")`);

/* 1 — tutar başlığa girmez; kart bütçeyi taşımaya devam eder. */
const TITLES: [string, string][] = [
  ["laptop 45000 tl", "Laptop"],
  ["laptop 45000 tl istanbul", "Laptop, İstanbul"],
  ["steril eldiven 100 kutu 5000 tl", "100 kutu steril eldiven"],
  ["boya badana 3+1 15000 tl", "Boya badana 3+1"],
  ["iphone 2020 model 2000 tl", "İphone 2020 model"],
  ["televizyon 55 inç 30000 tl", "Televizyon 55 inç"],
  ["kulaklık 1500 tl", "Kulaklık"],
];
const titleLeaks = wrong(TITLES, (text) => card(text).title);
check("a stated amount is not written into the title", titleLeaks.length === 0, titleLeaks.join(" | "));
const lostBudget = TITLES.map(([text]) => text).filter((text) => !card(text).budget);
check("the card still carries the budget of those sentences", lostBudget.length === 0, lostBudget.join(" | "));

/* 2 — aralığın iki ucu, öndeki tavan sözü ve arkadaki "arası", "civarı", "kadar" birlikte düşer. */
const WHOLE: [string, string][] = [
  ["mikrodalga 1500-2000 tl arası", "Mikrodalga"],
  ["koltuk 5000-8000 tl arası", "Koltuk"],
  ["laptop 30000 ile 40000 tl arası", "Laptop"],
  ["araba 800 bin - 1 milyon tl", "Araba"],
  ["max 10000 tl televizyon 55 inç", "Televizyon 55 inç"],
  ["çamaşır makinesi en fazla 20000 tl", "Çamaşır Makinesi"],
  ["telefon 20 bin tl civarı", "Telefon"],
];
const partLeaks = wrong(WHOLE, (text) => card(text).title);
check("a range, its ceiling word and its trailing word leave the title together", partLeaks.length === 0, partLeaks.join(" | "));

/* 3 — kuralın kendisi: yalnız bütçe cümlesi düşer. */
const PHRASES: [string, string][] = [
  ["laptop 45.000 TL", "laptop"],
  ["mikrodalga 1500-2.000 TL arası", "mikrodalga"],
  ["laptop 30000 ile 40.000 TL arası", "laptop"],
  ["araba 800 bin - 1 milyon tl", "araba"],
  ["araba 2 milyon tl'ye kadar", "araba"],
  ["yaklaşık 5000 lira koltuk", "koltuk"],
  ["oyun bilgisayarı bütçem 50000", "oyun bilgisayarı"],
  ["bütçem 20 bin tl buzdolabı", "buzdolabı"],
  ["max 150 bin laptop", "laptop"],
  ["en fazla 5000 güneş paneli", "güneş paneli"],
  ["en fazla 55 inç televizyon", "en fazla 55 inç televizyon"],
  ["max 100 bin km araba", "max 100 bin km araba"],
  ["en fazla 3 koltuk", "en fazla 3 koltuk"],
  ["rulman 6205 100 adet", "rulman 6205 100 adet"],
  ["iphone 15 pro max 256 gb", "iphone 15 pro max 256 gb"],
];
const phraseMisses = wrong(PHRASES, squeeze);
check("only the budget phrase is dropped from the words", phraseMisses.length === 0, phraseMisses.join(" | "));

/* 4 — ürünün adındaki para kalır: kupür, ek almış para birimi, bütçe tabanının altı. */
const NAMES: [string, string][] = [
  ["10 TL pul", "10 TL pul"],
  ["5 TL jeton 100 adet", "5 TL jeton 100 adet"],
  ["2 tl'lik etiket", "2 tl'lik etiket"],
  ["50 liralık hediye çeki", "50 liralık hediye çeki"],
  ["100 tl'lik hediye çeki", "100 tl'lik hediye çeki"],
  ["200 TL’lik kupon 50 adet", "200 TL’lik kupon 50 adet"],
  ["49 tl kılıf", "49 tl kılıf"],
];
const nameLosses = wrong(NAMES, squeeze);
check("money that is part of the product name stays", nameLosses.length === 0, nameLosses.join(" | "));
check("the floor is the reader's floor: 50 is a budget, 49 is not", squeeze("kılıf 50 tl") === "kılıf" && squeeze("kılıf 49 tl") === "kılıf 49 tl");

/* 5 — aralık sanılan model numarası yerinde kalır. */
check(
  "a model number left of the amount is not swallowed as a range end",
  squeeze("iphone 15 ile 60.000 TL") === "iphone 15" && squeeze("iphone 15 - 60.000 TL") === "iphone 15" && squeeze("koltuk 500 ile 60.000 TL") === "koltuk 500" && squeeze("koltuk 600 ile 60.000 TL") === "koltuk" && card("iphone 15 ile 60000 tl").title.includes("15"),
  [squeeze("iphone 15 ile 60.000 TL"), squeeze("koltuk 500 ile 60.000 TL"), squeeze("koltuk 600 ile 60.000 TL"), card("iphone 15 ile 60000 tl").title].join(" | "),
);

/* 6 — tavan sözünden sonra ölçü geliyorsa sayı bütçe değildir. */
const MEASURES = [
  "en fazla 55 inç televizyon", "max 55 inç tv", "en çok 55 inç televizyon", "fiyat 55 inç televizyon", "max 120 m2 daire", "max 100 bin km araba",
  "en fazla 2015 model araba", "max 2018 model golf", "en fazla 3+1 daire", "en fazla 10 kişilik masa", "maksimum 2 metre dolap", "laptop en fazla 16 gb ram",
  "en fazla 5 yıllık araba", "en fazla 3 yaşında araba", "en fazla 2 katlı villa", "en fazla 5 adet sandalye", "en fazla 30 bin adet broşür", "en fazla 10 bin kişilik organizasyon", "en fazla 30 bin tane broşür",
];
const falseBudgets = MEASURES.filter((text) => card(text).budget !== "");
check("a measure after a ceiling word is not a budget on the card", falseBudgets.length === 0, falseBudgets.map((text) => `${text} → ${card(text).budget}`).join(" | "));
const parserFalse = MEASURES.filter((text) => extractBudgetFromText(text) !== undefined);
check("the parser gives the same answer for those sentences", parserFalse.length === 0, parserFalse.join(" | "));

/* 7 — gerçek tavan bütçesi okunmaya devam eder. */
const CEILINGS: [string, number][] = [
  ["en fazla 30000 tl televizyon", 30000], ["televizyon en fazla 30000", 30000], ["max 5000 tl koltuk", 5000], ["en fazla 30 bin televizyon", 30000],
  ["en fazla 5000 güneş paneli", 5000], ["max 9000 katalog", 9000], ["en fazla 100 bin tl km önemli değil", 100000], ["fiyat 9000 tl 27 inç monitör", 9000],
  ["en fazla 800 bine kadar araba", 800000], ["max 150 bin laptop", 150000],
];
const lostCeilings = CEILINGS.filter(([text, want]) => extractBudgetFromText(text)?.amount !== want || !card(text).budget);
check("a real ceiling budget is still read", lostCeilings.length === 0, lostCeilings.map(([text]) => `${text} → ${extractBudgetFromText(text)?.amount} / "${card(text).budget}"`).join(" | "));
check("a ceiling below the floor is not a budget", card("en fazla 3 koltuk").budget === "" && card("en fazla 2000 koltuk").budget !== "");

/* 7b — ikinci okuyucu (kısıt katmanı) aynı soruyu sorar; para birimi yazıldıysa sormaz. */
const ceilingOf = (text: string) => extractConstraintSemantics(text).byField.budget?.range?.max ?? null;
const secondReader = MEASURES.filter((text) => ceilingOf(text) !== null);
check(
  "the second ceiling reader agrees, and a written currency settles it",
  secondReader.length === 0 && ceilingOf("en fazla 100 bin tl km önemli değil") === 100000 && ceilingOf("en fazla 60 tl adet fiyatı") === 60 && ceilingOf("en fazla 2000 koltuk") === 2000 && ceilingOf("en fazla 3 koltuk") === null,
  [secondReader.join(", "), ceilingOf("en fazla 100 bin tl km önemli değil"), ceilingOf("en fazla 60 tl adet fiyatı"), ceilingOf("en fazla 2000 koltuk"), ceilingOf("en fazla 3 koltuk")].join(" | "),
);

/* 8 — ölçü listesi tam sözcük arar. */
check(
  "the measure list matches whole words only",
  [" inç", " m2 daire", " km", " model araba", "+1 daire", " kişilik", " adet", " gb ram", " yıllık", " katlı", " x 3 metre", " aylık"].every(isNotMoneyAhead) &&
    ![" güneş paneli", " katalog", " ayakkabı", " tonoz", " odak", " modern koltuk", " tl", " lira", " televizyon", " metal dolap", "", " wc", " volkan"].some(isNotMoneyAhead),
);

/* 9 — aynı sayı hem bütçe hem adet olmaz; yazılan adet adet kalır. */
const NOT_QUANTITY = ["en fazla 30 bin televizyon", "max 150 bin laptop", "en çok 40 bin koltuk takımı", "araba 800 bin - 1 milyon tl", "araba 800 bin ile 1 milyon tl arası"];
const doubled = NOT_QUANTITY.filter((text) => card(text).quantity !== "" || /adet/iu.test(card(text).title));
check("a ceiling or range amount is not also read as a quantity", doubled.length === 0, doubled.map((text) => `${text} → ${card(text).quantity} / ${card(text).title}`).join(" | "));
const QUANTITY: [string, string][] = [["en fazla 30 bin adet broşür", "30000 adet Broşür"], ["en fazla 30 bin tane broşür", "30000 adet Broşür"], ["5 bin broşür", "5000 adet Broşür"], ["1000 adet kartvizit 2000 tl", "1000 adet Kartvizit"]];
const lostQuantity = wrong(QUANTITY, (text) => card(text).title);
check("a written quantity stays a quantity", lostQuantity.length === 0, lostQuantity.join(" | "));

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
