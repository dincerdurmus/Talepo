/**
 * BÜTÇE VE BAŞKA ÜRÜN TELEVİZYON DEĞİLDİR (2026-12-04, canlıda ölçüldü).
 *
 * Televizyon markası ile tipik bir ekran boyutu yan yana gelince cümle
 * televizyon sayılır ("samsung 55"). Kural boyutu cümlenin her yerinde
 * arıyordu ve kişinin yazdığı ürün adını eziyordu:
 *
 *   1. Bütçe: "samsung telefon arıyorum 40000 tl" kartta "Televizyon, 40 inç"
 *      çıkıyordu. Sayfa tutarı "40.000 TL" yazınca baştaki "40" boyut sanıldı.
 *   2. Başka birim ya da sayım: "sony kulaklık 50 adet", "samsung tablet 32
 *      gb", "lg hoparlör 100 watt", "samsung saat 42 mm".
 *   3. Adı yazılmış başka ekranlı ürün: "lg monitör 32 inç", "samsung tablet
 *      11 inç", "samsung telefon 6.7 inç ekran".
 *
 * Düzeltmenin yan yüzü de mühürlenir: televizyon kuralı çekilince "samsung
 * tablet" beyaz eşyaya düşüyordu (sayısız cümlede zaten öyleydi); adı yazılmış
 * bilişim ürünü artık bilişimde kalır.
 *
 * Kart yolu sayfanın kullandığı tek kurucudan okunur. Model ve veritabanı
 * çağrılmaz. Run: npx tsx scripts/verify-television-context-v1.ts
 */
import assert from "node:assert/strict";

import {
  classifyNumbers,
  looksLikeTelevisionScreenContext,
  namesOtherScreenDevice,
  typicalTelevisionSizeToken,
} from "../src/lib/request-understanding/number-role";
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

type Card = { root: string; product: string; screen: string; title: string };
const cache = new Map<string, Card>();
function card(text: string): Card {
  const hit = cache.get(text);
  if (hit) return hit;
  const view = produceRequestView(text);
  const made: Card = {
    root: view.root,
    product: String(view.fields.productType ?? "").toLocaleLowerCase("tr-TR"),
    screen: String(view.fields.screenSize ?? ""),
    title: view.title,
  };
  cache.set(text, made);
  return made;
}
const show = (text: string) => {
  const c = card(text);
  return `${text} → ${c.root || "-"}/${c.product || "-"}/${c.screen || "-"}`;
};
const isTv = (text: string) => card(text).product === "televizyon";

/* 1 — bütçe ekran boyutu değildir. */
const BUDGET = [
  "samsung telefon arıyorum istanbul 40000 tl",
  "samsung telefon 55000 tl",
  "samsung 50000 tl",
  "philips ütü 40 bin",
  "samsung süpürge 60.000 tl",
  "samsung laptop 55 bin tl",
  "samsung telefon 128 gb 50 bin tl",
  "samsung tablet 65000 tl",
];
const budgetWrong = BUDGET.filter((text) => isTv(text) || card(text).screen !== "");
check("a budget amount is never a screen size and never makes the product a television", budgetWrong.length === 0, budgetWrong.map(show).join(" | "));

/* 2 — başka birim ya da sayım sözü taşıyan sayı ekran boyutu değildir. */
const OTHER_UNIT = [
  "sony kulaklık 50 adet",
  "samsung tablet 32 gb",
  "lg hoparlör 100 watt",
  "samsung telefon 65 w şarj",
  "samsung saat 42 mm",
  "philips tıraş makinesi 40 adet",
  "sony kamera 85 mm lens",
];
const unitWrong = OTHER_UNIT.filter((text) => isTv(text) || card(text).screen !== "");
check("a number with another unit or a count word is not a screen size", unitWrong.length === 0, unitWrong.map(show).join(" | "));

/* 3 — adı yazılmış başka ekranlı ürün korunur; birimli boyut yine okunur. */
const NAMED: Array<[string, string, string]> = [
  ["lg monitör 32 inç", "monitör", "32"],
  ["samsung monitör 32 inç 15000 tl", "monitör", "32"],
  ["samsung tablet 11 inç", "tablet", "11"],
  ["lg laptop 17 inç", "dizüstü bilgisayar", "17"],
];
const namedWrong = NAMED.filter(([text, product, screen]) => card(text).product !== product || card(text).screen !== screen);
check("a named device keeps its own name next to an inch size, and the size is still read", namedWrong.length === 0, namedWrong.map(([text]) => show(text)).join(" | "));
check("a phone with an inch screen stays a phone", card("samsung telefon 6.7 inç ekran").product === "telefon", show("samsung telefon 6.7 inç ekran"));

/* 4 — televizyon eskisi gibi okunur. */
const TV: Array<[string, string]> = [
  ["samsung 55", "55"],
  ["sony 65 inç", "65"],
  ["lg 43 4k", "43"],
  ["lg oled 55", "55"],
  ["hisense 75 60000 tl", "75"],
  ["vestel 43 inç televizyon 20000 tl", "43"],
  ["tcl 55 inç 4k televizyon 30 bin", "55"],
  ["samsung 55 inç 120 hz", "55"],
  ["lg 65 oled televizyon 80.000 tl", "65"],
  ["samsung telefon ve 55 inç televizyon", "55"],
];
const tvWrong = TV.filter(([text, screen]) => !isTv(text) || card(text).screen !== screen || card(text).root !== "technology");
check("a television is still read from the brand and a bare or inch size", tvWrong.length === 0, tvWrong.map(([text]) => show(text)).join(" | "));

/* 5 — iletişim sözü ürün adı değildir. */
const CONTACT = ["samsung 55 inç arıyorum telefon numaram var", "samsung 55 telefonla ulaşın"];
const contactWrong = CONTACT.filter((text) => !isTv(text));
check("the word telefon as a contact word does not turn a television into a phone", contactWrong.length === 0, contactWrong.map(show).join(" | "));

/* 6 — adı yazılmış bilişim ürünü, beyaz eşya da satan markayla bilişimde kalır. */
const TECH = ["samsung tablet", "samsung monitör", "samsung tablet 65000 tl", "samsung tablet 32 gb", "lg monitör 32 inç", "samsung laptop 55 bin tl"];
const techWrong = TECH.filter((text) => card(text).root !== "technology");
check("a named computing device stays in technology with a brand that also sells appliances", techWrong.length === 0, techWrong.map(show).join(" | "));
const APPLIANCE = ["samsung buzdolabı", "samsung çamaşır makinesi 40000 tl", "lg klima 12000 btu"];
const applianceWrong = APPLIANCE.filter((text) => card(text).root !== "appliances" || isTv(text));
check("appliances of the same brands stay appliances", applianceWrong.length === 0, applianceWrong.map(show).join(" | "));

/* 7 — telefon modeli kataloğu eskisi gibi: A55 televizyon boyutu değildir. */
check("a phone model code is not a screen size", !isTv("samsung a55") && card("samsung a55").screen === "", show("samsung a55"));

/* 8 — kuralın kendisi: aday sayı ve yeri. */
const token = (text: string) => typicalTelevisionSizeToken(text);
check(
  "a size candidate is a bare number or carries a screen unit",
  token("samsung 55")?.value === "55" && token("sony 65 inç")?.value === "65" && token("lg 140'lık ekran")?.value === "140" && token("samsung 55\" tv")?.value === "55",
  [token("samsung 55"), token("sony 65 inç"), token("lg 140'lık ekran"), token("samsung 55\" tv")].map((t) => t?.value ?? "null").join(" | "),
);
const NOT_SIZE = ["samsung 40.000 tl", "samsung 55,5 bin", "samsung a55", "samsung 50 adet", "samsung 32 gb", "samsung 40 bin", "samsung 65 w", "samsung 60 hz", "samsung 50 tl", "samsung 100 watt", "samsung 1.250.055"];
const notSizeWrong = NOT_SIZE.filter((text) => token(text) !== null);
check("part of an amount, a letter code, or a number with another unit is not a candidate", notSizeWrong.length === 0, notSizeWrong.map((text) => `${text} → ${token(text)?.value}`).join(" | "));
const second = token("hisense 75.000 tl 75 inç");
check("the candidate is the real token, not the same digits inside an amount", second?.value === "75" && second.index === "hisense 75.000 tl ".length, JSON.stringify(second));
const roles = classifyNumbers("hisense 75.000 tl 75").filter((n) => n.role === "SCREEN_SIZE");
check("the number role claims the bare size, not the amount", roles.length === 1 && roles[0]!.index === "hisense 75.000 tl ".length, JSON.stringify(roles.map((r) => [r.raw, r.index])));

/* 9 — yardımcılar: adı yazılmış ürün ve açık televizyon. */
check(
  "an explicit television word wins over another device name",
  looksLikeTelevisionScreenContext("samsung telefon ve 55 inç televizyon") && !namesOtherScreenDevice("samsung telefon ve 55 inç televizyon") &&
    namesOtherScreenDevice("lg monitör 32 inç") && !looksLikeTelevisionScreenContext("lg monitör 32 inç") &&
    !namesOtherScreenDevice("samsung 55 telefon numaram") && !namesOtherScreenDevice("pirinç 50 kg"),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
