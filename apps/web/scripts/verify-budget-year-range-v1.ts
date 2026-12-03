/**
 * YIL GİBİ GÖRÜNEN BÜTÇE SÖZLEŞMESİ (2026-12-04).
 *
 * Canlıda görüldü: "tansiyon aleti istanbul 2000 tl" yazan kişiye bütçe
 * yeniden soruldu. Ölçüm: 1900 ile 2100 arasındaki tutar, yanında para birimi
 * yazsa bile takvim yılı sayılıyor ve hiçbir kategoride okunmuyordu ("2000
 * tl", "2010 tl", "2024 tl", "bütçem 2000 tl", "tl 2000"); "1500 tl" ve
 * "2500 tl" okunuyordu. Yazılanı yeniden sormama kuralına aykırı.
 *
 * Kural: sayının para olduğu açıksa yıl sayılmaz; açık değilse yıl kalır.
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-budget-year-range-v1.ts
 */
import assert from "node:assert/strict";

import { extractBudgetFromText } from "../src/lib/ai/parser/budget";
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

const amount = (text: string) => extractBudgetFromText(text)?.amount;
const range = (text: string) => {
  const found = extractBudgetFromText(text);
  return found ? `${found.min ?? ""}-${found.max ?? ""}` : "yok";
};
/** Kartın gördüğü bütçe: sayfanın kullandığı tek okuma yolu. */
function cardBudget(text: string): string {
  const field = (produceRequestView(text).state.fields as Record<string, { kind?: string; value?: unknown }>).budget;
  return field?.kind === "VALUE" ? String(field.value) : "";
}
const misses = (texts: string[], want: (text: string) => boolean) => texts.filter((text) => !want(text));

/* 1 — canlıdaki cümle ve kardeşleri kartta bütçeyi taşır. */
const LIVE = ["tansiyon aleti istanbul 2000 tl", "buzdolabı 2010 tl", "koltuk takımı 2024 tl", "1000 adet kartvizit 2000 tl", "laptop 2000 tl", "koltuk 1990 tl", "tansiyon aleti 2000₺", "tansiyon aleti 2000 lira"];
const liveMisses = misses(LIVE, (text) => cardBudget(text) !== "");
check("the live sentence and its siblings carry the budget on the card", liveMisses.length === 0, liveMisses.join(" | "));

/* 2 — aralıktaki HER tutar para birimiyle okunur (1900..2100, 201 tutar, üç yazım).
   Sona yapışık "₺" ("2000₺") ayrıştırıcıda hiçbir tutarda okunmuyor ("2500₺" de); kart
   onu kendi yolundan okuyor ve 1. kontrol orada tutuyor. Ayrıştırıcıdaki eksik ayrı iş. */
const years = Array.from({ length: 201 }, (_, index) => 1900 + index);
const after = years.filter((year) => amount(`tansiyon aleti ${year} tl`) !== year || amount(`koltuk ${year} lira`) !== year || amount(`dolap ${year} TL`) !== year);
check("every amount from 1900 to 2100 is read when a currency follows it", after.length === 0, `${after.length} okunmadı, ilk: ${after.slice(0, 5).join(", ")}`);
const before = years.filter((year) => amount(`tansiyon aleti tl ${year}`) !== year || amount(`koltuk ₺${year}`) !== year);
check("every amount from 1900 to 2100 is read when the currency comes first", before.length === 0, `${before.length} okunmadı, ilk: ${before.slice(0, 5).join(", ")}`);

/* 3 — para sözü de parayı söyler. */
const NOUN = ["tansiyon aleti bütçem 2000", "koltuk fiyat 2000", "masa bütçe: 2020", "dolap butcem 1990", "halı ücret 2050", "perde tutar 2000", "boya maliyet 2100", "kapı bedeli 1900"];
const nounMisses = misses(NOUN, (text) => { const got = amount(text); return got !== undefined && got >= 1900 && got <= 2100; });
check("a money word before the number makes it a budget", nounMisses.length === 0, nounMisses.join(" | "));

/* 4 — aralığın bir ucundaki para birimi iki ucu da para yapar. */
check(
  "a range with a currency on either end keeps both ends",
  range("mikrodalga 1500-2000 tl arası") === "1500-2000" && range("koltuk 2000-2100 tl") === "2000-2100" && range("masa 2000 tl - 3000") === "2000-3000" && range("dolap 1900 ile 2100 tl arası") === "1900-2100",
  [range("mikrodalga 1500-2000 tl arası"), range("koltuk 2000-2100 tl"), range("masa 2000 tl - 3000"), range("dolap 1900 ile 2100 tl arası")].join(" | "),
);

/* 5 — para olduğu söylenmeyen sayı yıl kalır. */
const YEARS = [
  "araba 2015 model", "2020 model passat", "2000 model traktör", "2000 yılı madeni para", "tansiyon aleti 2000",
  "en fazla 2015 model araba", "en çok 2020 model", "max 2018 model golf", "maksimum 2010", "2020'ye kadar model golf", "2015e kadar",
  "bütçem 2015 model araba", "fiyat 2020 model passat", "bütçe 2020 yılı için rapor", "1900 ile 2100 arası", "2015-2020 model",
  "en fazla 1900", "en fazla 2100", "2100e kadar",
];
const yearLeaks = YEARS.filter((text) => amount(text) !== undefined);
check("a number that is not stated as money stays a year", yearLeaks.length === 0, yearLeaks.map((text) => `${text} → ${amount(text)}`).join(" | "));

/* 6 — yıl ile bütçe aynı cümlede: bütçe kazanır, yıl bütçe olmaz. */
check(
  "a year and a budget in one sentence: the budget is read, the year is not",
  amount("araba 2015 model 800000 tl") === 800000 && amount("2018 model golf 2000 tl kapora") === 2000 && amount("iphone 2020 model 2000 tl") === 2000 && amount("2020 model passat bütçem 950 bin") === 950000,
  [amount("araba 2015 model 800000 tl"), amount("2018 model golf 2000 tl kapora"), amount("iphone 2020 model 2000 tl"), amount("2020 model passat bütçem 950 bin")].join(" | "),
);

/* 7 — binlik ayraçla yazılan tutar komşularıyla aynı okunur; adet bütçe olmaz. */
check(
  "a thousand-grouped amount is read like its neighbours, a quantity is not",
  amount("tansiyon aleti 2.000") === 2000 && amount("tansiyon aleti 2.500") === 2500 && amount("koltuk 1.950 TL") === 1950 && amount("2.000 adet broşür") === undefined,
  [amount("tansiyon aleti 2.000"), amount("tansiyon aleti 2.500"), amount("koltuk 1.950 TL"), amount("2.000 adet broşür")].join(" | "),
);

/* 8 — aralığın dışı değişmedi. */
check(
  "amounts outside the range read as before",
  amount("koltuk 1500 tl") === 1500 && amount("koltuk 2500 tl") === 2500 && amount("koltuk 1899 tl") === 1899 && amount("koltuk 2101 tl") === 2101 && amount("koltuk 2 bin tl") === 2000 && amount("araba 800 bin") === 800000 && amount("en fazla 5000") === 5000 && amount("en fazla 1899") === 1899 && amount("en fazla 2101") === 2101 && amount("koltuk") === undefined,
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
