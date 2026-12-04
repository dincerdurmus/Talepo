/**
 * YALIN "N BİN", NOKTALI BÜTÇE VE ÜRÜN ADI (kurucu, 2026-12-04).
 *
 * Üç karar ve ölçümleri:
 *
 *   1. Yalın "N bin" matbaa dışında bütçedir. Hep adet okunuyordu: "telefon 20
 *      bin" başlığı "20000 adet telefon", "araba 800 bin" başlığı "800000 adet
 *      araba 800 bin". Matbaada adet kalır ("5 bin broşür"); ardından ölçü
 *      geliyorsa ikisi de değildir ("800 bin km'de araç").
 *   2. Bütçe kartta noktalı yazılır. Aynı kartta "60000 tl", "20 bin tl",
 *      "1500-2.000 TL" ve yalın "50000" görülüyordu.
 *   3. Bütçe cümlesi ürünün adı değildir. "oyun bilgisayarı bütçem 50000"
 *      yazınca ürün "oyun bilgisayarı bütçem", sayfanın yazdığı "oyun
 *      bilgisayarı 50.000 TL" biçiminde ise "bilgisayarı" çıkıyordu.
 *
 * Kart yolu sayfanın kullandığı tek kurucudan okunur. Model ve veritabanı
 * çağrılmaz. Run: npx tsx scripts/verify-bare-thousand-budget-v1.ts
 */
import assert from "node:assert/strict";

import { extractBudgetFromText } from "../src/lib/ai/parser/budget";
import { maskBudgetPhrase, withoutBudgetPhrase } from "../src/lib/ai/request-title-rules";
import { classifyNumbers } from "../src/lib/request-understanding/number-role";
import { getUnderstandCallCount, understandRequest } from "../src/lib/request-understanding/understand-request";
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

type Card = { title: string; budget: string; quantity: string; product: string };
const cache = new Map<string, Card>();
function card(text: string): Card {
  const hit = cache.get(text);
  if (hit) return hit;
  const view = produceRequestView(text);
  const made = { title: view.title, budget: view.fields.budget ?? "", quantity: view.fields.quantity ?? "", product: view.fields.productType ?? "" };
  cache.set(text, made);
  return made;
}
const show = (text: string) => `${text} → bütçe "${card(text).budget}", adet "${card(text).quantity}", başlık "${card(text).title}"`;

/* 1 — kategorisi belli, matbaa dışı talepte yalın "N bin" bütçedir. */
const MONEY: [string, string, string][] = [
  ["telefon 20 bin", "20.000 TL", "Telefon"],
  ["araba 800 bin", "800.000 TL", "Araba"],
  ["buzdolabı 25 bin", "25.000 TL", "Buzdolabı"],
  ["koltuk takımı 40 bin", "40.000 TL", "Koltuk Takımı"],
  ["kiralık daire 25 bin", "25.000 TL", "Kiralık daire"],
  ["forklift 900 bin", "900.000 TL", "Forklift"],
  ["tansiyon aleti 2 bin", "2.000 TL", "Tansiyon aleti"],
  ["clio 700 bin", "700.000 TL", "Renault Clio"],
  ["iphone 15 60 bin", "60.000 TL", "Apple iPhone 15"],
  ["30 bin televizyon", "30.000 TL", "Televizyon"],
  ["laptop öğrenci için 25 bin altı", "25.000 TL", "Laptop"],
  ["ikinci el araba 500 bin civarı", "500.000 TL", "İkinci el araba"],
  ["telefon 20 bin istanbul", "20.000 TL", "Telefon, İstanbul"],
];
const moneyWrong = MONEY.filter(([text, budget, title]) => card(text).budget !== budget || card(text).quantity !== "" || card(text).title !== title);
check("outside printing a bare thousand amount is the budget, not a quantity", moneyWrong.length === 0, moneyWrong.map(([text]) => show(text)).join(" | "));

/* 2 — matbaada ve üretim niyetinde adettir. */
const COUNT: [string, string][] = [
  ["5 bin broşür", "5000 adet"], ["10 bin kartvizit", "10000 adet"], ["10 bin el ilanı", "10000 adet"], ["50 bin karton kutu", "50000 adet"],
  ["5 bin zarf", "5000 adet"], ["10 bin sticker", "10000 adet"], ["ajanda 3 bin", "3000 adet"], ["3 bin ajanda", "3000 adet"], ["10 bin telefon kılıfı ürettirmek istiyorum", "10000 adet"],
];
const countWrong = COUNT.filter(([text, quantity]) => card(text).quantity !== quantity || card(text).budget !== "");
check("in printing and with a manufacture intent it stays a quantity", countWrong.length === 0, countWrong.map(([text]) => show(text)).join(" | "));

/* 3 — sayım sözü yazıldıysa her kategoride adettir. */
const COUNTED = ["10 bin adet maske", "30 bin tane kalem", "2 bin koli", "telefon kılıfı 10 bin adet", "20 bin etiket"];
const countedWrong = COUNTED.filter((text) => card(text).quantity === "" || card(text).budget !== "");
check("a written count word keeps it a quantity in every category", countedWrong.length === 0, countedWrong.map(show).join(" | "));

/* 4 — ardından ölçü geliyorsa ne bütçe ne adettir (kurucunun örneği: 800 bin km'de araç). */
const MEASURED = ["800 bin km de araç arıyorum", "800 bin km'de araç arıyorum", "araç 800 bin km", "100 bin km de clio"];
const measuredWrong = MEASURED.filter((text) => card(text).budget !== "" || card(text).quantity !== "");
check("a mileage is neither a budget nor a quantity", measuredWrong.length === 0, measuredWrong.map(show).join(" | "));

/* 5 — kategori anlaşılmadıysa söz dizimi: sayı sonda ise bütçe, ürünün önünde ise adet. */
check(
  "with no category the word order decides: amount last is money, amount first is a count",
  card("kamera 30 bin").budget === "30.000 TL" && card("kamera 30 bin").quantity === "" && card("kamera 30 bin").title === "Kamera" &&
    card("10 bin maske").quantity === "10000 adet" && card("10 bin maske").budget === "" && card("5 bin tuğla").quantity === "5000 adet",
  [show("kamera 30 bin"), show("10 bin maske"), show("5 bin tuğla")].join(" | "),
);

/* 6 — karar okumanın dışında verilir: çağıran bir kez çağırır, ikinci okuma tutarlıdır. */
const before = getUnderstandCallCount();
const phone = understandRequest({ rawInput: "telefon 20 bin" });
const calls = getUnderstandCallCount() - before;
check(
  "the caller still sees one understanding call, and the second reading is consistent",
  calls === 1 && phone.quantity === undefined && phone.budget?.value?.max === 20000 &&
    Boolean(phone.diagnostics?.numberRoles?.some((n) => n.role === "PRICE" && n.value === 20000)) && phone.rawInput === "telefon 20 bin",
  `çağrı ${calls}, adet ${JSON.stringify(phone.quantity?.value)}, roller ${JSON.stringify(phone.diagnostics?.numberRoles)}`,
);
const roles = (text: string, mode?: "money") => classifyNumbers(text, mode ? { bareThousand: mode } : {}).map((n) => `${n.role}:${n.value}`).join(",");
check(
  "the number role is a quantity by default and money only when asked; a counted amount never turns",
  roles("telefon 20 bin") === "QUANTITY:20000" && roles("telefon 20 bin", "money") === "PRICE:20000" && roles("10 bin adet maske", "money").includes("QUANTITY:10000") &&
    roles("5 bin broşür", "money") === "QUANTITY:5000" && !roles("araç 800 bin km", "money").includes("PRICE"),
  [roles("telefon 20 bin"), roles("telefon 20 bin", "money"), roles("10 bin adet maske", "money"), roles("5 bin broşür", "money"), roles("araç 800 bin km", "money")].join(" | "),
);

/* 7 — "N milyon" bütçedir; okuyucunun yanlış okuduğu bileşik sayı karta yazılmaz. */
check(
  "a million amount is the budget; a misread compound is not written on the card",
  card("satılık daire 3 milyon").budget === "3.000.000 TL" && card("daire 3 milyon civarı").title === "Daire" &&
    card("2018 model dizel otomatik passat lazım 1 milyon 200 e kadar").budget === "",
  [show("satılık daire 3 milyon"), show("2018 model dizel otomatik passat lazım 1 milyon 200 e kadar")].join(" | "),
);

/* 8 — çarpanın önündeki kısa noktalı sayı ondalıktır; binlik yazım değişmez. */
const amount = (text: string) => extractBudgetFromText(text)?.amount;
check(
  "a short dotted number before a multiplier is a decimal",
  amount("araba 1.5 milyon tl") === 1500000 && amount("daire 3.75 milyon tl") === 3750000 && amount("telefon 22.5 bin tl") === 22500 && amount("daire 2,5 milyon tl") === 2500000 &&
    amount("laptop 1.500 tl") === 1500 && amount("araba 1.250.000 tl") === 1250000 && amount("araba 1.500 bin tl") === 1500000,
  [amount("araba 1.5 milyon tl"), amount("daire 3.75 milyon tl"), amount("telefon 22.5 bin tl"), amount("laptop 1.500 tl"), amount("araba 1.500 bin tl")].join(" | "),
);
const span = (text: string) => { const found = extractBudgetFromText(text); return found ? `${found.min ?? ""}-${found.max ?? found.amount}` : "yok"; };
check(
  "a number that is not one percent of the amount is not a range end",
  span("iphone 15 ile 60000 tl") === "-60000" && span("koltuk 500 ile 60000 tl") === "-60000" && span("koltuk 600 ile 60000 tl") === "600-60000" && span("koltuk 10-50 bin tl") === "10000-50000" &&
    span("araba 1.2 - 1.5 milyon tl") === "1200000-1500000" && card("araba 1.2 - 1.5 milyon tl").title === "Araba",
  [span("iphone 15 ile 60000 tl"), span("koltuk 500 ile 60000 tl"), span("koltuk 600 ile 60000 tl"), span("koltuk 10-50 bin tl"), span("araba 1.2 - 1.5 milyon tl"), card("araba 1.2 - 1.5 milyon tl").title].join(" | "),
);

/* 9 — bütçe kartta noktalı yazılır; çekince sözleri tutarın yanında kalır. */
const DOTTED: [string, string][] = [
  ["iphone 15 60000 tl", "60.000 TL"],
  ["boya badana 3+1 15000 tl", "15.000 TL"],
  ["telefon 20 bin tl", "20.000 TL"],
  ["yazıcı 6000 lira", "6.000 TL"],
  ["oyun bilgisayarı bütçem 50000", "50.000 TL"],
  ["mikrodalga 1500-2000 tl arası", "1.500–2.000 TL"],
  ["laptop 30000 ile 40000 tl arası", "30.000–40.000 TL"],
  ["araba 800 bin - 1 milyon tl", "800.000–1.000.000 TL"],
  ["koltuk bütçem 40-60 bin tl", "40.000–60.000 TL"],
  ["çamaşır makinesi en fazla 20000 tl", "en fazla 20.000 TL"],
  ["koltuk yaklaşık 50 bin tl", "yaklaşık 50.000 TL"],
  ["koltuk bütçem yaklaşık 50 bin", "yaklaşık 50.000 TL"],
  ["akıllı saat 5 bin tl civarı", "5.000 TL civarı"],
  ["buzdolabı 25.000 TL civarı", "25.000 TL civarı"],
  ["koltuk bütçem 500 dolar", "500 dolar"],
  ["kulaklık 1500 tl", "1.500 TL"],
];
const dottedWrong = DOTTED.filter(([text, want]) => card(text).budget !== want);
check("the card writes the budget with thousand dots and keeps the hedge words", dottedWrong.length === 0, dottedWrong.map(([text, want]) => `${text} → "${card(text).budget}" (beklenen "${want}")`).join(" | "));

/* 10 — bütçe cümlesi ürünün adı değildir. */
const PRODUCTS: [string, string, string][] = [
  ["oyun bilgisayarı bütçem 50000", "oyun bilgisayarı", "Oyun bilgisayarı"],
  ["oyun bilgisayarı 50000 tl", "oyun bilgisayarı", "Oyun bilgisayarı"],
  ["oyun bilgisayarı 50.000 TL", "oyun bilgisayarı", "Oyun bilgisayarı"],
  ["oyun bilgisayarı", "oyun bilgisayarı", "Oyun bilgisayarı"],
  ["oyuncu koltuğu en fazla 8000 tl", "Oyuncu Koltuğu", "Oyuncu Koltuğu"],
];
const productWrong = PRODUCTS.filter(([text, product, title]) => card(text).product !== product || card(text).title !== title);
check("the budget phrase does not enter the product name", productWrong.length === 0, productWrong.map(([text]) => `${text} → ürün "${card(text).product}", başlık "${card(text).title}"`).join(" | "));
const named = (text: string) => String(understandRequest({ rawInput: text }).requestSubject?.name?.value ?? "");
check(
  "the understanding names the product without the budget word or the amount",
  named("laptop bütçem 50000") === "laptop" && named("öğrenci için laptop 25 bin") === "laptop" && named("oyun bilgisayarı bütçem 50000") === "oyun bilgisayarı" && named("oyun bilgisayarı 50.000 TL") === "oyun bilgisayarı",
  [named("laptop bütçem 50000"), named("öğrenci için laptop 25 bin"), named("oyun bilgisayarı bütçem 50000"), named("oyun bilgisayarı 50.000 TL")].join(" | "),
);
check(
  "the connector of a budget phrase goes with it; the connector of a usage context stays",
  named("ev temizliği için bütçem 4000 tl") === named("ev temizliği") && named("ev temizliği") !== "" && named("laptop öğrenci için 25 bin altı") === "laptop",
  [named("ev temizliği için bütçem 4000 tl"), named("ev temizliği"), named("laptop öğrenci için 25 bin altı")].join(" | "),
);
check(
  "a dot between digits is not a sentence end",
  card("mutfak evyesi 1.5 gözlü granit").title === "Mutfak evyesi 1.5 gözlü granit" && card("mutfak evyesi 1.5 gözlü granit").product !== "granit",
  `${card("mutfak evyesi 1.5 gözlü granit").title} / ${card("mutfak evyesi 1.5 gözlü granit").product}`,
);

/* 11 — örtme uzunluğu korur ve düşürmeyle aynı kararı verir. */
const SAMPLES = ["oyun bilgisayarı bütçem 50000", "telefon 20 bin altı", "araç 800 bin km", "mikrodalga 1500-2.000 TL arası", "iphone 15 ile 60.000 TL", "10 TL pul", "en fazla 55 inç televizyon"];
const maskWrong = SAMPLES.filter((text) => maskBudgetPhrase(text).length !== text.length || maskBudgetPhrase(text).replace(/\s+/gu, " ").trim() !== withoutBudgetPhrase(text).replace(/\s+/gu, " ").trim());
const squeeze = (text: string) => withoutBudgetPhrase(text).replace(/\s+/gu, " ").trim();
check(
  "a bare amount leaves the words unless a measure follows it",
  squeeze("telefon 20 bin altı") === "telefon" && squeeze("araba 800 bine kadar") === "araba" && squeeze("daire 3 milyon civarı") === "daire" &&
    squeeze("araç 800 bin km") === "araç 800 bin km" && squeeze("powerbank 20 bin mah") === "powerbank 20 bin mah" && squeeze("30 bin adet broşür") === "30 bin adet broşür",
  [squeeze("telefon 20 bin altı"), squeeze("araba 800 bine kadar"), squeeze("araç 800 bin km"), squeeze("powerbank 20 bin mah"), squeeze("30 bin adet broşür")].join(" | "),
);
check("masking keeps the length and agrees with dropping", maskWrong.length === 0, maskWrong.map((text) => `${text} → "${maskBudgetPhrase(text)}"`).join(" | "));

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
