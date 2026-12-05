/**
 * "İÇİN" YAZILMADAN DA ARAÇ BAĞLAMI KURULUR (2026-12-05, ölçüldü).
 *
 * "arabama teyp lazım" hiçbir kategoriye gitmiyor, "araca klima" beyaz eşyaya,
 * "otomobilime koltuk kılıfı" mobilyaya gidiyordu; aynı cümleler "için" ile
 * yazılınca otomotivdi. Türkçede araç sözcüğünün yönelme eki ("arabaya",
 * "araca", "arabama", "aracıma", "otomobilime") cümle başında "için" ile aynı
 * işi görür (part-relation.ts, splitCompatibilityPhrase).
 *
 * Değişmez: yönelme ekli cümle, aynı aracın "için" biçimiyle aynı köke gider.
 * Ölçüm: 35 hedef × 5 yazım = 175 cümle. Önce 18 farklı kök ve 110 başlıkta
 * araç sözcüğü ("Arabaya akü"), sonra 0 farklı kök ve 5 başlık.
 *
 * Aynı turda kartın iki satırı da düzeldi: "araba için klima arıyorum"
 * kartında "Hizmet türü: klima" (ürünün adı hizmet türü sayılıyordu) ve
 * otomotivdeki paspasta "Kullanım alanı: Ev" (mobilya çıkarımı kökü
 * sormuyordu).
 */
import assert from "node:assert/strict";
import { produceRequestView } from "./lib/request-view-v1";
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

const cache = new Map<string, ReturnType<typeof produceRequestView>>();
const view = (text: string) => {
  const hit = cache.get(text);
  if (hit) return hit;
  const made = produceRequestView(text);
  cache.set(text, made);
  return made;
};

const TARGETS = [
  ...(EVERYDAY_PRODUCTS.automotive ?? []).filter((p) => !/araba|otomobil|motosiklet/u.test(p)),
  "klima", "teyp", "hoparlör", "koltuk kılıfı", "paspas", "far ampulü", "navigasyon",
  /* Otomotivde karşılığı olmayan hedefler kendi köklerinde kalmalı. */
  "bebek koltuğu", "çocuk koltuğu", "telefon tutucu", "şarj aleti", "buzdolabı", "süpürge", "kamera", "sigorta", "koku", "çanta",
];
const FORMS: [(target: string) => string, string][] = [
  [(t) => `arabaya ${t}`, "araba"],
  [(t) => `arabama ${t} lazım`, "arabam"],
  [(t) => `araca ${t}`, "araç"],
  [(t) => `aracıma ${t} arıyorum`, "aracım"],
  [(t) => `otomobilime ${t}`, "otomobilim"],
];

/* 1 — değişmez: yönelme eki "için" ile aynı köke gider. */
const moved: string[] = [];
const carried: string[] = [];
let sentences = 0;
for (const target of TARGETS) {
  for (const [form, head] of FORMS) {
    sentences += 1;
    const text = form(target);
    const dative = view(text);
    const withFor = view(`${head} için ${target}`);
    if (dative.root !== withFor.root) moved.push(`${text} → ${dative.root || "-"} (için: ${withFor.root || "-"})`);
    if (/^(?:arabaya|arabama|ara[çc]a|ara[çc][ıi]ma|otomobilime)\s/iu.test(dative.title) || /için için/u.test(dative.title)) carried.push(`${text} → ${dative.title}`);
  }
}
check(`in ${sentences} sentences the dative goes where "için" goes`, moved.length === 0, `${moved.length}: ${moved.slice(0, 8).join(" | ")}`);
/*
 * Bu sınır onaylanmış hedef değildir; ölçülen mevcut durumdur ve yalnız
 * kötüleşmeyi yakalar (2026-12-05, bu doğrulayıcının ilk koşusu). Kalan 5
 * başlığın hepsi "far ampulü": ürün "ön far" okunuyor, başlık bu yüzden
 * kişinin sözcüklerini koruyor. Önce 110 idi.
 */
check("the title carries the vehicle word in at most 5 sentences, all of them far ampulü", carried.length <= 5 && carried.every((line) => line.includes("far ampulü")), `${carried.length}: ${carried.slice(0, 6).join(" | ")}`);

/* 2 — tek tek görülen cümleler. */
/* 2026-12-05 akşam: başlık kişinin araç sözcüğünü "için" biçiminde taşır ("Arabam için teyp"); önce "Teyp" idi.
   Araç bağlamı cümleden düştüğünde açıklama yeniden okununca kategori kayboluyordu (supplier-view-sweep R1). */
check(
  "the reported sentences go to automotive with a clean title",
  view("arabama teyp lazım").root === "automotive" && view("arabama teyp lazım").title === "Arabam için teyp" &&
    view("araca klima").root === "automotive" && view("aracıma klima arıyorum").root === "automotive" &&
    view("otomobilime koltuk kılıfı").title === "Otomobilim için koltuk kılıfı",
  ["arabama teyp lazım", "araca klima", "aracıma klima arıyorum", "otomobilime koltuk kılıfı"].map((t) => `${t} → ${view(t).root || "-"} / ${view(t).title}`).join(" | "),
);
check("a target with no automotive sense stays in its own category", view("arabaya bebek koltuğu").root === "baby" && view("arabaya bebek koltuğu").title === "Bebek koltuğu", `${view("arabaya bebek koltuğu").root} / ${view("arabaya bebek koltuğu").title}`);

/* 3 — kartın satırları. */
const klima = view("araba için klima arıyorum");
check("the product's own name is not read as a service type", !klima.fields.serviceType && klima.root === "automotive", JSON.stringify(klima.fields));
check(
  "the written sentence keeps the vehicle so it reads back the same",
  view("arabama teyp lazım").opening.startsWith("Arabam için teyp") && view("araba için cam filmi çektirmek istiyorum").opening.startsWith("Araba için cam filmi") &&
    view(view("arabama teyp lazım").opening).root === "automotive",
  [view("arabama teyp lazım").opening, view("araba için cam filmi çektirmek istiyorum").opening, view(view("arabama teyp lazım").opening).root || "-"].join(" | "),
);
check("a whole service phrase still binds the service type", view("klima servisi arıyorum").fields.serviceType === "Klima servisi", String(view("klima servisi arıyorum").fields.serviceType ?? "-"));
check("a car mat does not get a home usage area", !view("arabaya paspas").fields.usageArea && !view("arabam için paspas").fields.usageArea, `${view("arabaya paspas").fields.usageArea ?? "-"} | ${view("arabam için paspas").fields.usageArea ?? "-"}`);
check("a mat with no vehicle still gets the furniture inference", view("paspas").fields.usageArea === "Ev", String(view("paspas").fields.usageArea ?? "-"));

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
