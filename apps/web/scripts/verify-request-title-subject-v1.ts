/**
 * İLAN BAŞLIĞI NE İSTENDİĞİNİ SÖYLER (kurucu, 2026-12-01, canlı talep).
 *
 * Kurucu yayındaki bir talebi gösterdi: kişi "karton çanta" istemiş, başlık
 * "Karton" kalmış, açıklama "5000 adet matbaa / baskı işi" demişti. "Ne olduğu
 * belli değil ilan başlığının." Ölçüm aynı gün dört ayrı kusur buldu:
 *
 *   A. "çanta" sözcüğü Çanakkale'nin Çan ilçesi artı "-ta" eki diye okunuyordu;
 *      konum Çan doluyor, "çanta" cümleden düşüyordu.
 *   B. Adet sözcüğü ürünün adına karışıyordu: "5000 adet karton çanta" için
 *      parça "adet karton çanta", başlık "Adet karton çanta".
 *   C. İstenen şey parça ya da aksesuarken başlık ait olduğu ürünü yazıyordu:
 *      "100 adet telefon kılıfı" başlığı "Telefon".
 *   D. Matbaa açıklaması ürünü değil kategorinin adını yazıyordu.
 *
 * Başlıklar üretim yolundan ölçülür: gerçek anlama sonucu, `composeRequestTitle`
 * ve `resolveSuggestedRequestTitle`, sayfanın verdiği girdilerle. Kendi karar
 * kopyası kurulmaz.
 *
 * Tabanlar onaylanmış hedef değildir; 2026-12-01 ölçümünün etrafına konmuş
 * geriye gidiş cırcırıdır.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import {
  composeProfessionalDescription,
  composeRequestTitle,
  resolveSuggestedRequestTitle,
} from "../src/lib/ai/request-text-composer";
import {
  findProvinceAndDistrictInText,
  placeMentionEvidence,
  placeTakesHardSuffix,
  suffixedPlaceCandidates,
  TURKEY_PROVINCES,
} from "../src/lib/geo/turkey-districts";
import { resolveRequestCategory } from "../src/lib/request-category-engine";
import { composeNaturalRequestText } from "../src/lib/request-composer";
import { syncFromText } from "../src/lib/request-composer/sync";
import { titleSubjectFromFields } from "../src/lib/request-composer/v2/request-card-model";
import { categoryScenarios } from "./fixtures/category-real-scenarios-v1";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

/** Üretim yolu: sayfanın başlık için verdiği girdilerin aynısı. `chosen` kişinin seçtiği kategoridir. */
function produce(rawText: string, chosen?: string) {
  const state = chosen
    ? syncFromText(null, rawText, { force: true, structured: { categoryId: chosen } }).state
    : syncFromText(null, rawText).state;
  const categoryId = chosen ?? state.categoryId ?? "";
  const category = resolveRequestCategory(categoryId, undefined);
  const values: Record<string, string> = {};
  for (const [key, field] of Object.entries(state.fields ?? {})) {
    if (field?.kind === "VALUE" && field.value) values[key] = String(field.value);
  }
  const autoTitle = composeRequestTitle({ categoryId, rawText, attributes: values, fieldValues: values, city: values.city ?? "", fields: category?.fields });
  const composedText = (state.lastComposedText ?? composeNaturalRequestText(state)).trim();
  const title = resolveSuggestedRequestTitle({ categoryId, rawText, composedText, autoTitle, yearValues: {},
    resolvedPlace: values.city ?? "", subject: titleSubjectFromFields(state.fields) });
  return { title, values, categoryId };
}
const lower = (value: string) => value.toLocaleLowerCase("tr-TR");

/* ---------- A: sert ek yalnız sert ünsüzden sonra gelir ---------- */
{
  const bags = ["karton çanta", "karton çanta arıyorum", "bez çanta baskılı 1000 adet", "baskılı kraft çanta 2000 adet", "Çanta baskı arıyorum", "5000 adet Karton Çanta", "deri çanta lazım"];
  const misread = bags.filter((text) => findProvinceAndDistrictInText(text) !== null);
  check("A1 a bag is not the district of Çan", misread.length === 0, misread.map((t) => `${t} => ${JSON.stringify(findProvinceAndDistrictInText(t))}`).join(" | "));
  const real: [string, string][] = [
    ["esenyurtta devren kiralık dükkan arıyorum", "Esenyurt"], ["Sivas'ta nakliye arıyorum", ""], ["Of'ta kiralık daire", "Of"],
    ["Tokat'tan İstanbul'a nakliye", ""], ["Kadıköy'de kiralık daire", "Kadıköy"], ["Çan'da kiralık daire arıyorum", "Çan"],
    ["çanda kiralık daire arıyorum", "Çan"], ["Sivas'da halı yıkama", ""],
  ];
  const lost = real.filter(([text, ilce]) => { const geo = findProvinceAndDistrictInText(text); return !geo || (ilce && geo.ilce !== ilce); });
  check("A2 real places keep being read, with the hard suffix, the soft one and the common misspelling", lost.length === 0, lost.map(([t]) => t).join(" | "));

  /* Kural bütün il ve ilçelerde: yumuşak biten ad sert ek almaz, sert biten alır. */
  const places: string[] = [];
  for (const province of TURKEY_PROVINCES) { places.push(province.il); for (const ilce of province.ilceler) places.push(ilce); }
  let soft = 0;
  let hard = 0;
  const softTookHard: string[] = [];
  const hardRefused: string[] = [];
  for (const place of places) {
    const name = lower(place);
    if (placeTakesHardSuffix(place)) {
      hard++;
      if (!["ta", "te", "tan", "ten"].some((ending) => placeMentionEvidence(`${name}${ending} kiralık daire`, place).explicit)) hardRefused.push(place);
    } else {
      soft++;
      const taken = ["ta", "te", "tan", "ten"].filter((ending) => placeMentionEvidence(`${name}${ending} arıyorum`, place).mentioned);
      if (taken.length) softTookHard.push(`${place}+${taken.join("/")}`);
    }
  }
  /* Ölçüm 2026-12-01: 1054 ad; 844'ü yumuşak, 210'u sert ünsüzle bitiyor. */
  check("A3 the walk met both kinds of name (floors 700 soft / 200 hard)", soft >= 700 && hard >= 200, `${soft}/${hard}`);
  check("A4 no name ending in a soft sound takes the hard suffix", softTookHard.length === 0, `${softTookHard.length}: ${softTookHard.slice(0, 8).join(", ")}`);
  check("A5 every name ending in a hard consonant still takes it", hardRefused.length === 0, `${hardRefused.length}: ${hardRefused.slice(0, 8).join(", ")}`);

  /* Aynı kural semt adayı yolunda da geçerlidir (büyük harfle yazılan sözcük). */
  check("A7 a capitalised bag is not offered as a place candidate, a real one is",
    !suffixedPlaceCandidates("5000 adet Karton Çanta arıyorum").includes("Çan") &&
    suffixedPlaceCandidates("Kiralık daire arıyorum Esenyurtta").includes("Esenyurt") &&
    suffixedPlaceCandidates("Kiralık daire arıyorum Çanda").includes("Çan"),
    JSON.stringify([suffixedPlaceCandidates("5000 adet Karton Çanta arıyorum"), suffixedPlaceCandidates("Kiralık daire arıyorum Esenyurtta")]));

  const corpus = [...FRESH_HOLDOUT_2026_11_27.map((row) => row[1]), ...categoryScenarios.map((row) => row.text)];
  const placed = corpus.filter((text) => findProvinceAndDistrictInText(text) !== null);
  /* Ölçüm 2026-12-01: 629 cümlenin 20'sinde yer okunuyordu, 3'ü çantaydı; şimdi 17. */
  check("A6 the corpus keeps its real places and loses only the bags (measured 17 of 629)",
    placed.length >= 15 && placed.length <= 19 && !placed.some((text) => /çanta/iu.test(text)), `${placed.length}: ${placed.filter((t) => /çanta/iu.test(t)).join(" | ")}`);
}

/* ---------- B: adet siparişe aittir, ürünün adına değil ---------- */
{
  const counted = ["5000 adet karton çanta", "3 tane deri çanta", "20 paket fren balatası", "100 adet telefon kılıfı", "200 adet bez çanta", "10 adet laptop çantası", "karton çanta 5000 adet"];
  const leaked = counted
    .map((text) => [text, produce(text).values.part ?? ""] as const)
    .filter(([, part]) => !part || /^(?:adet|tane|paket|koli|kutu)\s/iu.test(part) || /\d/u.test(part));
  check("B1 the order count never becomes part of the name", leaked.length === 0, leaked.map(([t, p]) => `${t} => ${p}`).join(" | "));
  const kept = produce("5000 adet karton çanta").values;
  check("B2 the count itself is still read", kept.quantity === "5000 adet" && kept.part === "karton çanta", JSON.stringify(kept));
}

/* ---------- C: başlık istenen şeyi taşır ---------- */
{
  const expected: [string, string | undefined, RegExp][] = [
    ["karton çanta", undefined, /^karton çanta$/iu],
    ["karton çanta", "printing", /^karton çanta$/iu],
    ["5000 adet karton çanta", "printing", /karton çanta$/iu],
    ["5000 adet karton çanta", undefined, /^karton çanta$/iu],
    ["kağıt çanta", "printing", /^kağıt çanta$/iu],
    ["baskılı kraft çanta 2000 adet", undefined, /kraft çanta/iu],
    ["bez çanta baskılı 1000 adet", undefined, /bez çanta/iu],
    ["100 adet telefon kılıfı", undefined, /telefon kılıfı/iu],
    ["Merhaba, 3 tane deri çanta lazım", undefined, /deri çanta/iu],
    ["laptop çantası", undefined, /laptop çantası/iu],
  ];
  const wrong = expected
    .map(([text, chosen, pattern]) => [text, chosen, produce(text, chosen).title, pattern] as const)
    .filter(([, , title, pattern]) => !pattern.test(title) || /\badet adet\b/iu.test(title) || /^(?:adet|tane)\b/iu.test(title));
  check("C1 the title names what was asked for", wrong.length === 0, wrong.map(([t, c, title]) => `${t}${c ? ` [${c}]` : ""} => ${title}`).join(" | "));

  const keepsParent: [string, RegExp][] = [
    ["2018 Fiat Egea için fren balatası", /fiat egea.*fren balatası/iu],
    ["Bosch çamaşır makinesi için parça", /bosch.*çamaşır makinesi/iu],
    ["Heidelberg SM 74 nemlendirme pompası", /nemlendirme pompası/iu],
  ];
  const broken = keepsParent.map(([text, pattern]) => [text, produce(text).title, pattern] as const).filter(([, title, pattern]) => !pattern.test(title));
  check("C2 a part with its machine keeps both, and a nameless part does not take the title over", broken.length === 0, broken.map(([t, title]) => `${t} => ${title}`).join(" | "));

  /* Adı olmayan parça ("yedek parça") başlığı ele geçirmez: makine başlıkta kalır. */
  const nameless = resolveSuggestedRequestTitle({ categoryId: "appliances", rawText: "bosch çamaşır makinesi yedek parça", composedText: "",
    autoTitle: "Bosch Çamaşır Makinesi", yearValues: {}, resolvedPlace: "",
    subject: { brand: "Bosch", model: null, productType: "Çamaşır Makinesi", part: "yedek parça", propertyType: null, serviceType: null, needType: "part", attributeValues: [] } });
  const namedPart = resolveSuggestedRequestTitle({ categoryId: "technology", rawText: "telefon kılıfı", composedText: "",
    autoTitle: "Telefon", yearValues: {}, resolvedPlace: "",
    subject: { brand: null, model: null, productType: "telefon", part: "telefon kılıfı", propertyType: null, serviceType: null, needType: "part", attributeValues: [] } });
  check("C4 the rule fires for a named part only", /çamaşır makinesi/iu.test(nameless) && /^telefon kılıfı$/iu.test(namedPart), `${nameless} | ${namedPart}`);

  /* Korpus: başlığı boş ya da yalnız dolgu olan cümle sayısı artmamalı. */
  const corpus = [...FRESH_HOLDOUT_2026_11_27.map((row) => row[1]), ...categoryScenarios.map((row) => row.text)];
  const unitTitles = corpus.filter((text) => /^(?:adet|tane|paket)\b/iu.test(produce(text).title));
  check("C3 no corpus title starts with a unit word", unitTitles.length === 0, unitTitles.slice(0, 6).join(" | "));
}

/* ---------- D: matbaa açıklaması ürünü söyler ---------- */
{
  const describe = (rawText: string, title: string, quantity?: number) =>
    composeProfessionalDescription({ categoryId: "printing", rawText, attributes: {}, city: "İstanbul", quantity, unit: "adet",
      fields: [], fieldValues: {}, commonDraft: { title, quantity: quantity ? `${quantity} adet` : "", city: "İstanbul", delivery: "", budget: "" } }).split("\n")[0] ?? "";
  const named = describe("karton çanta", "Karton çanta", 5000);
  check("D1 the opening sentence names the product, not the category", /5000 adet karton çanta için teklif/iu.test(named) && !/matbaa \/ baskı işi/iu.test(named), named);
  const once = describe("5000 adet karton çanta", "5000 adet karton çanta", 5000);
  check("D2 the count is said once", (once.match(/5000 adet/giu) ?? []).length === 1, once);
  const generic = describe("baskı işi", "Matbaa / baskı", 1000);
  check("D3 a title that fell back to the category keeps the old sentence", /1000 adet matbaa \/ baskı işi için teklif/iu.test(generic), generic);
  const typed = composeProfessionalDescription({ categoryId: "printing", rawText: "broşür", attributes: {}, city: "", quantity: 1000, unit: "adet",
    fields: [], fieldValues: { printType: "Broşür" }, commonDraft: { title: "1000 adet broşür", quantity: "1000 adet", city: "", delivery: "", budget: "" } }).split("\n")[0] ?? "";
  check("D4 a stated print type still leads", /1000 adet broşür için teklif/iu.test(typed) && (typed.match(/1000 adet/giu) ?? []).length === 1, typed);
}

/* ---------- E: tek yetkili ---------- */
{
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
  const page = read("src/app/talep/page.tsx");
  check("E1 the page still takes title and description from the canonical composers",
    /title: titleManuallyEdited \? commonDraft\.title : aiSuggestedTitle,/.test(page) &&
    /composeProfessionalDescription\(\{[\s\S]{0,700}commonDraft: mergedCommonDraft,/.test(page) &&
    /subject: titleSubjectFromFields\(hybrid\.state\?\.fields\),/.test(page));
}

/* ---------- F: talep ekranında aynı bilgi iki satır olmaz ---------- */
{
  const detail = readFileSync(path.join(process.cwd(), "src/app/panel/talepler/[id]/page.tsx"), "utf8");
  check("F1 a field answer that repeats the location or budget row is not listed again",
    /if \(request\.city\) shownAsCommon\.add\("city"\);\s*if \(budgetLabel\) shownAsCommon\.add\("budget"\);\s*for \(const value of request\.fieldValues\) \{\s*if \(shownAsCommon\.has\(value\.field\.key\)\) continue;/.test(detail));
}

if (failures.length) {
  console.error(`verify-request-title-subject-v1: ${passed} passed / ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
console.log(`verify-request-title-subject-v1: ${passed} passed / 0 failed`);
