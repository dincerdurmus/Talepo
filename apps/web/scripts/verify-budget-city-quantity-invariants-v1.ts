/**
 * BÜTÇE, ŞEHİR VE ADET ÜRÜNÜ DEĞİŞTİRMEZ; ÜÇÜ DE DOĞRU OKUNUR (2026-12-05, ölçüldü).
 *
 * Kurucu: "bütçe, şehir, adete de bakacağız". Tek tek cümle yerine bir çapraz
 * ölçülür: 40 ürün adı, kişinin bütçeyi, şehri ve adedi yazdığı 21 biçimle
 * yazılır (840 cümle) ve her cümlede altı şey sınanır.
 *
 * Düzeltmeden önce 760 cümlenin 186'sında en az bir kusur vardı. Gerçek
 * sınıflar ve bu turda kapatılanlar:
 *
 *   - Ürünün arkasına bütçe ya da virgüllü şehir gelince kategori düşüyordu
 *     ("klavye en fazla 7500 lira", "klavye 3000-5000 tl arası", "klavye 20
 *     bin", "klavye arıyorum, bursa"): çekirdek, başlık kuralının bildiği bütçe
 *     biçimlerini bilmiyordu ve kuyruk sözcüğüne yapışık virgülü tanımıyordu.
 *   - Ürün adı şehri yutuyordu ("ütü istanbul" için ürün "ütü istanbul", başlık
 *     "Ütü istanbul, İstanbul").
 *   - Matbaada bütçe adet sanılıyordu ("kartvizit 5000 tl" için adet "5.000+",
 *     "davetiye 12.500 tl" için adet "500").
 *   - Bütçe başa yazılınca para birimi parçanın adına giriyordu ("5000 tl akü"
 *     için başlık "Tl akü").
 *
 * 2026-12-05 EKİ: il yazılmadan sona yazılan yalın ilçe adı ("telefon kadıköy")
 * artık yer sayılır; gündelik sözcük olan ilçe adları ("çay", "menteşe",
 * "kapaklı") bu biçimin dışındadır (bkz. ordinary-word-districts.ts). Matbaada
 * yalın "N bin" kurucu kararıyla adettir.
 *
 * Kart yolu sayfanın kullandığı tek kurucudan okunur. Model ve veritabanı
 * çağrılmaz. Run: npx tsx scripts/verify-budget-city-quantity-invariants-v1.ts
 */
import assert from "node:assert/strict";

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

const PRODUCTS = [
  "telefon", "laptop", "klavye", "kulaklık", "televizyon", "powerbank", "buzdolabı", "çamaşır makinesi", "klima", "ütü", "kahve makinesi", "tencere seti",
  "yemek takımı", "koltuk takımı", "yatak", "çalışma masası", "gardırop", "bebek arabası", "mama sandalyesi", "akü", "lastik", "jant", "matkap", "jeneratör",
  "kartvizit", "broşür", "tansiyon aleti", "tekerlekli sandalye", "hoparlör", "monitör", "yazıcı", "mikser", "süpürge", "kombi", "çekyat", "biberon",
  "silecek", "kompresör", "davetiye", "termos",
];

type Form = { text: (product: string) => string; budget?: string; city?: string; quantity?: string };
const FORMS: Form[] = [
  { text: (p) => `${p} 5000 tl`, budget: "5.000 TL" },
  { text: (p) => `${p} arıyorum 5 bin tl`, budget: "5.000 TL" },
  { text: (p) => `${p} bütçem 5000`, budget: "5.000 TL" },
  { text: (p) => `5000 tl ${p}`, budget: "5.000 TL" },
  { text: (p) => `${p} en fazla 7500 lira`, budget: "7.500 TL" },
  { text: (p) => `${p} 3000-5000 tl arası`, budget: "3.000-5.000 TL" },
  { text: (p) => `${p} 12.500 tl`, budget: "12.500 TL" },
  { text: (p) => `${p} istanbul`, city: "İstanbul" },
  { text: (p) => `istanbulda ${p} arıyorum`, city: "İstanbul" },
  { text: (p) => `${p} ankara çankaya`, city: "Ankara" },
  { text: (p) => `${p} izmirde lazım`, city: "İzmir" },
  { text: (p) => `${p} arıyorum, bursa`, city: "Bursa" },
  { text: (p) => `${p} zeytinburnunda`, city: "İstanbul" },
  /* Cümle sonundaki yalın ilçe (2026-12-05, kurucu bildirdi: "telefon kadıköy"). Önce 120 cümlenin 120'sinde konum boştu. */
  { text: (p) => `${p} kadıköy`, city: "İstanbul" },
  { text: (p) => `${p} üsküdar 5000 tl`, city: "İstanbul", budget: "5.000 TL" },
  { text: (p) => `${p} arıyorum çankaya`, city: "Ankara" },
  { text: (p) => `3 adet ${p}`, quantity: "3" },
  { text: (p) => `${p} 2 tane lazım`, quantity: "2" },
  { text: (p) => `10 adet ${p} arıyorum`, quantity: "10" },
  { text: (p) => `${p} 5 adet istanbul 10000 tl`, quantity: "5", budget: "10.000 TL", city: "İstanbul" },
  { text: (p) => `ankarada 2 adet ${p} arıyorum bütçem 8 bin tl`, quantity: "2", budget: "8.000 TL", city: "Ankara" },
];

/* Bütçe karşılaştırması yazım farkını saymaz: boşluk, aralık çizgisi ve kartın koruduğu "en fazla". */
const plain = (value: string) => value.toLocaleLowerCase("tr-TR").replace(/\s+/g, "").replace(/–/g, "-").replace(/^enfazla/u, "");

const problems: Record<string, string[]> = {
  "the category moved": [], "the product name changed": [], "the budget is missing or different": [], "a budget was invented": [],
  "the city is missing or different": [], "a city was invented": [], "the quantity is missing or different": [], "a quantity was invented": [],
  "the title carries the budget": [], "the title carries the city twice": [],
};
let sentences = 0;
for (const product of PRODUCTS) {
  const alone = produceRequestView(`${product} arıyorum`);
  const aloneProduct = String(alone.fields.productType ?? "").toLocaleLowerCase("tr-TR");
  for (const form of FORMS) {
    sentences += 1;
    const text = form.text(product);
    const view = produceRequestView(text);
    const budget = String(view.fields.budget ?? "");
    const city = String(view.fields.city ?? "");
    const quantity = String(view.fields.quantity ?? "");
    const title = view.title.toLocaleLowerCase("tr-TR");
    const note = (key: string, seen: string) => problems[key]!.push(`${text} → ${seen || "-"}`);
    if (alone.root && view.root !== alone.root) note("the category moved", view.root);
    if (aloneProduct && String(view.fields.productType ?? "").toLocaleLowerCase("tr-TR") !== aloneProduct) note("the product name changed", String(view.fields.productType ?? ""));
    if (form.budget ? plain(budget) !== plain(form.budget) : budget !== "") note(form.budget ? "the budget is missing or different" : "a budget was invented", budget);
    if (form.city ? !city.startsWith(form.city) : city !== "") note(form.city ? "the city is missing or different" : "a city was invented", city);
    if (form.quantity ? quantity.replace(/\D/g, "") !== form.quantity : quantity !== "") note(form.quantity ? "the quantity is missing or different" : "a quantity was invented", quantity);
    if (form.budget && /\d{3,}|(?<![\p{L}])tl(?![\p{L}])|bütçe/u.test(title)) note("the title carries the budget", view.title);
    if (form.city && title.split(form.city.toLocaleLowerCase("tr-TR")).length > 2) note("the title carries the city twice", view.title);
  }
}

for (const [label, list] of Object.entries(problems)) {
  check(`in ${sentences} sentences: never ${label}`, list.length === 0, `${list.length} cümle: ${list.slice(0, 6).join(" | ")}`);
}

/* Aynı kusurların tek tek görüldüğü cümleler; değişmez bozulursa hangi sınıf olduğu buradan okunur. */
const view = (text: string) => produceRequestView(text);
check(
  "a budget after the product does not take the category away",
  view("klavye en fazla 7500 lira").root === "technology" && view("klavye 3000-5000 tl arası").root === "technology" && view("klavye 20 bin").root === "technology" &&
    view("klavye arıyorum, bursa").root === "technology",
  ["klavye en fazla 7500 lira", "klavye 3000-5000 tl arası", "klavye 20 bin", "klavye arıyorum, bursa"].map((t) => `${t} → ${view(t).root || "-"}`).join(" | "),
);
check(
  "in printing an amount of money is not a quantity, and a stated quantity is still read",
  !view("kartvizit 5000 tl").fields.quantity && !view("davetiye 12.500 tl").fields.quantity && view("kartvizit 5000 tl").title === "Kartvizit" &&
    String(view("kartvizit 5000 adet 3000 tl").fields.quantity ?? "").replace(/\D/g, "") === "5000" && String(view("500 kartvizit").fields.quantity ?? "").replace(/\D/g, "") === "500",
  [view("kartvizit 5000 tl").fields.quantity ?? "-", view("davetiye 12.500 tl").fields.quantity ?? "-", view("kartvizit 5000 tl").title, view("kartvizit 5000 adet 3000 tl").fields.quantity ?? "-", view("500 kartvizit").fields.quantity ?? "-"].join(" | "),
);
check(
  "a budget written first does not leave the currency word in the part name",
  view("5000 tl akü").title === "Akü" && view("5000 tl amortisör arıyorum").title === "Amortisör" && view("bütçem 3 bin tl ön fren balatası").title === "Ön fren balatası",
  [view("5000 tl akü").title, view("5000 tl amortisör arıyorum").title, view("bütçem 3 bin tl ön fren balatası").title].join(" | "),
);
check(
  "the product name does not swallow the city",
  view("ütü istanbul").title === "Ütü, İstanbul" && view("yatak ankara çankaya").fields.productType === "yatak" && view("istanbulda powerbank arıyorum").fields.productType === "powerbank",
  [view("ütü istanbul").title, view("yatak ankara çankaya").fields.productType ?? "-", view("istanbulda powerbank arıyorum").fields.productType ?? "-"].join(" | "),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
