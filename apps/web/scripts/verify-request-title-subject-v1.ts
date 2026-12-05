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
import { formatBudgetNumbersInText } from "../src/lib/request-composer/v2/answer-apply-plan";
import { titleSubjectFromFields } from "../src/lib/request-composer/v2/request-card-model";
import { categoryScenarios } from "./fixtures/category-real-scenarios-v1";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

/**
 * Üretim yolu: sayfanın başlık için verdiği girdilerin aynısı. Cümle önce
 * EKRANIN YAZDIĞI BİÇİME çevrilir (sayfanın çağırdığı aynı fonksiyon); motor
 * canlıda cümleyi o hâliyle okur. `chosen` kişinin seçtiği kategoridir.
 */
function produce(typedText: string, chosen?: string) {
  const rawText = formatBudgetNumbersInText(typedText);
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
  const opening = (composeProfessionalDescription({ categoryId, rawText, attributes: values, city: values.city ?? "",
    fields: category?.fields, fieldValues: values,
    commonDraft: { title, quantity: values.quantity ?? "", city: values.city ?? "", delivery: "", budget: values.budget ?? "" } }).split("\n")[0] ?? "").trim();
  return { title, values, categoryId, composedText, opening };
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
  /* Ölçüm 2026-12-01: 629 cümlenin 20'sinde yer okunuyordu, 3'ü çantaydı; şimdi 17.
     2026-12-05: cümle sonundaki yalın ilçe de yer sayıldı ve 7 gerçek yer daha okundu
     ("tarla arıyorum silivri 5 dönüm", "stüdyo daire kiralık beşiktaş" ve beşi daha, tek tek okundu); şimdi 24.
     Bant ölçülen değerin etrafına konmuştur, hedef değildir. */
  check("A6 the corpus keeps its real places and loses only the bags (measured 24 of 629)",
    placed.length >= 22 && placed.length <= 26 && !placed.some((text) => /çanta/iu.test(text)), `${placed.length}: ${placed.filter((t) => /çanta/iu.test(t)).join(" | ")}`);
}

/* ---------- B: adet siparişe aittir, ürünün adına değil ---------- */
{
  /* Sayfa sayıyı binlik noktayla yazar; ilk düzeltme yalnız noktasız yazımda
     tutuyordu ve canlıda "Adet karton çanta" çıkmaya devam etti (2026-12-01). */
  const counted = ["5000 adet karton çanta", "5.000 adet karton çanta", "10.000 adet bez çanta", "1.500 tane deri çanta", "5,000 adet karton çanta",
    "5 bin adet karton çanta", "3 tane deri çanta", "20 paket fren balatası", "100 adet telefon kılıfı", "200 adet bez çanta", "10 adet laptop çantası",
    "karton çanta 5000 adet", "karton çanta 5.000 adet"];
  /* Ad parça alanında ya da (neyin parçası olduğu bilinmiyorsa) ürün alanında durur. */
  const nameOf = (values: Record<string, string>) => values.part ?? values.productType ?? "";
  const leaked = counted
    .map((text) => [text, nameOf(produce(text).values)] as const)
    .filter(([, part]) => !part || /^(?:adet|tane|paket|koli|kutu)\s/iu.test(part) || /\d/u.test(part));
  check("B1 the order count never becomes part of the name", leaked.length === 0, leaked.map(([t, p]) => `${t} => ${p}`).join(" | "));
  const kept = produce("5000 adet karton çanta").values;
  check("B2 the count itself is still read", kept.quantity === "5000 adet" && nameOf(kept) === "karton çanta", JSON.stringify(kept));
}

/* ---------- C: başlık istenen şeyi taşır ---------- */
{
  const expected: [string, string | undefined, RegExp][] = [
    ["karton çanta", undefined, /^karton çanta$/iu],
    ["karton çanta", "printing", /^karton çanta$/iu],
    ["5000 adet karton çanta", "printing", /karton çanta$/iu],
    /* Kurucu, 2026-12-02: adet yazıldıysa başlıkta görünür (önceki beklenti adetsizdi). */
    ["5000 adet karton çanta", undefined, /^5000 adet karton çanta$/iu],
    ["5.000 adet karton çanta", undefined, /^5\.?000 adet karton çanta$/iu],
    ["5.000 adet karton çanta", "printing", /karton çanta$/iu],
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
  /* Ürün adı parça adıyla aynıysa başlık onu kendi parçası saymaz. Parça alanı
     düşürülünce "100 adet Rulman için yedek parça" çıkıyordu (2026-12-02). */
  const selfParts = ["100 adet Rulman arıyorum", "rulman 6205 100 adet", "bez çanta baskılı 1000 adet", "50 adet harici disk", "sırt çantası 30 litre"]
    .map((text) => [text, produce(text).title] as const).filter(([, title]) => /için yedek parça/iu.test(title));
  check("C5 a thing is never titled as a spare part for itself", selfParts.length === 0, selfParts.map(([t, title]) => `${t} => ${title}`).join(" | "));
}

/* ---------- D: matbaa açıklaması ürünü söyler ---------- */
{
  const describe = (rawText: string, title: string, quantity?: number) =>
    composeProfessionalDescription({ categoryId: "printing", rawText, attributes: {}, city: "İstanbul", quantity, unit: "adet",
      fields: [], fieldValues: {}, commonDraft: { title, quantity: quantity ? `${quantity} adet` : "", city: "İstanbul", delivery: "", budget: "" } }).split("\n")[0] ?? "";
  /* Kurucu, 2026-12-02: açılış alıcının ağzından ve başlıktan kurulur; adet başlıkta durur. */
  const named = describe("karton çanta", "5000 adet karton çanta", 5000);
  check("D1 the opening sentence names the product, not the category", /^5000 adet karton çanta arıyorum\.$/iu.test(named), named);
  const once = describe("5000 adet karton çanta", "5000 adet karton çanta", 5000);
  check("D2 the count is said once", (once.match(/5000 adet/giu) ?? []).length === 1, once);
  const generic = describe("baskı işi", "Matbaa / baskı", 1000);
  check("D3 no opening speaks as a company", /arıyorum\.$/iu.test(generic) && !/[ıiuü]yoruz/iu.test(generic), generic);
  const typed = composeProfessionalDescription({ categoryId: "printing", rawText: "broşür", attributes: {}, city: "", quantity: 1000, unit: "adet",
    fields: [], fieldValues: { printType: "Broşür" }, commonDraft: { title: "1000 adet broşür", quantity: "1000 adet", city: "", delivery: "", budget: "" } }).split("\n")[0] ?? "";
  check("D4 a stated print type still leads", /^1000 adet broşür arıyorum\.$/iu.test(typed), typed);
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

/* ---------- N: toplu taramanın bulduğu ve aynı gün kapatılanlar ---------- */
{
  /* N1. Ekranın sayı yazımı komşu sayıları yutmaz. */
  const rewrites: [string, string][] = [
    ["aracıma yaz lastiği 205 55 16 4 adet", "aracıma yaz lastiği 205 55 16 4 adet"],
    ["rulman 6205 100 adet", "rulman 6205 100 adet"],
    ["iphone 15 128 20000 tl", "iphone 15 128 20000 tl"],
    ["tuğla 10000 adet", "tuğla 10.000 adet"],
    ["30 000 adet broşür", "30.000 adet broşür"],
    ["klima 12000 btu 30000 TL", "klima 12000 btu 30.000 TL"],
    ["1250,50 tl", "1.250,50 TL"],
    ["5.000 adet karton çanta", "5.000 adet karton çanta"],
  ];
  const badRewrite = rewrites.filter(([typed, shown]) => formatBudgetNumbersInText(typed) !== shown);
  check("N1 the screen groups one number and never swallows its neighbours", badRewrite.length === 0,
    badRewrite.map(([typed]) => `${typed} => ${formatBudgetNumbersInText(typed)}`).join(" | "));
  const tyre = produce("aracıma yaz lastiği 205 55 16 4 adet").values;
  check("N1b a tyre size stays a size and the count stays four", tyre.quantity === "4 adet" && /205/u.test(tyre.tireSize ?? ""), JSON.stringify(tyre));

  /* N2-N3. Rakamlar arasındaki nokta cümleyi ve başlığı bölmez. */
  const brick = produce("tuğla 10000 adet");
  check("N2 a thousands dot does not end the sentence", /tuğla/iu.test(brick.composedText) && !/\s\d{1,3}\s+arıyorum/u.test(brick.composedText) &&
    /tuğla/iu.test(brick.title) && !/(?:^|\s)\d{1,3}$/u.test(brick.title.trim()), `${brick.composedText} | ${brick.title}`);
  const truck = produce("kamyon lastiği 315 80 22.5 6 adet");
  check("N3 a decimal in the size survives in the title", !/22 5/u.test(truck.title), truck.title);

  /* N4. Başlık yazılandan bir sözcük, kısa öbekte baş ismi taşır. */
  const mustName: [string, RegExp][] = [
    ["2. el kompresör arıyorum", /kompresör/iu], ["5000 adet 2. el kompresör", /kompresör/iu], ["tv sehpası", /sehpa/iu],
    ["köy evi almak istiyorum", /köy evi/iu], ["ofis mobilyası arıyorum", /mobilya/iu], ["Çay seti arıyorum", /çay seti/iu],
    ["Tencere takımı arıyorum", /tencere takımı/iu], ["ikinci el motosiklet 125 cc ankara içi", /motosiklet/iu],
  ];
  const unnamed = mustName.map(([text, pattern]) => [text, produce(text).title, pattern] as const)
    .filter(([, title, pattern]) => !pattern.test(title) || /arıyorum/iu.test(title));
  check("N4 the title carries the person's word, and the head noun of a short phrase", unnamed.length === 0, unnamed.map(([t, title]) => `${t} => ${title}`).join(" | "));
  const untouched: [string, RegExp][] = [
    /* Kurucu, 2026-12-02: başlığa kişinin yazmadığı sözcük eklenmez ("konut", "tekerlekli sandalye", "dizüstü bilgisayar"). */
    ["öğrenci evi 2+1 konya selçuklu", /öğrenci evi 2\+1/iu], ["Akülü wheelchair arıyorum", /^akülü wheelchair$/iu],
    ["kiralık daire", /^kiralık daire$/iu], ["bosch buzdolabı", /^bosch buzdolabı$/iu], ["laptop çantası", /^laptop çantası$/iu],
    ["1000 adet kartvizit", /^1000 adet kartvizit$/iu],
  ];
  const disturbed = untouched.map(([text, pattern]) => [text, produce(text).title, pattern] as const).filter(([, title, pattern]) => !pattern.test(title));
  check("N4b a title that already names the request is left alone", disturbed.length === 0, disturbed.map(([t, title]) => `${t} => ${title}`).join(" | "));
  const filmTitle = produce("5000 adet Kaplayıcı Film, Kese ve Kılıflar").title;
  check("N4c the count is said once when the phrase is reused", /kaplayıcı film/iu.test(filmTitle) && (filmTitle.match(/adet/giu) ?? []).length <= 1, filmTitle);

  /* N5. Açıklamanın açılış cümlesi başlığın adlandırdığını adlandırır. */
  const openings: [string, RegExp][] = [
    ["Daire arıyorum", /daire/iu], ["Plastik enjeksiyon makinesi arıyorum", /plastik enjeksiyon/iu], ["Çay seti arıyorum", /çay seti/iu],
    ["aracımın triger seti değişecek fiyat alabilir miyim", /triger seti/iu], ["macbook air m3", /macbook/iu],
  ];
  const generic = openings.map(([text, pattern]) => [text, produce(text).opening, pattern] as const).filter(([, opening, pattern]) => !pattern.test(opening));
  check("N5 the opening sentence names the request instead of the category", generic.length === 0, generic.map(([t, opening]) => `${t} => ${opening}`).join(" | "));
  const kept = produce("6 adet ofis sandalyesi arıyorum").opening;
  check("N5b the opening is the title in the buyer's voice", /^6 adet ofis sandalyesi arıyorum\.$/iu.test(kept), kept);

  /* N6. Katalog ürün adının içindeki sözcük yer değildir. */
  check("N6 a catalog name is not a province, a place written beside it still is",
    !produce("Dilsiz Uşak arıyorum").values.city && /uşak/iu.test(produce("dilsiz uşak lazım, Uşak'ta").values.city ?? "") &&
    /uşak/iu.test(produce("uşak kiralık daire").values.city ?? ""),
    `${produce("Dilsiz Uşak arıyorum").values.city} | ${produce("dilsiz uşak lazım, Uşak'ta").values.city}`);

  /* N7. Selam marka adayı olmaz. */
  const hello = produce("Merhaba, 3 tane deri çanta lazım");
  check("N7 a greeting is not a brand candidate and does not become the sentence", !hello.values.brandCandidate && !/^merhaba/iu.test(hello.composedText), `${hello.values.brandCandidate} | ${hello.composedText}`);

  const page = readFileSync(path.join(process.cwd(), "src/app/talep/page.tsx"), "utf8");
  check("N8 the page rewrites numbers with the shared function the sweep also calls",
    !/function formatBudgetNumbersInText/.test(page) && /formatBudgetNumbersInText,\s*humanLabel,/.test(page) &&
    /const nextText = formatBudgetNumbersInText\(value\);/.test(page));
}

/* ---------- F: talep ekranında aynı bilgi iki satır olmaz ---------- */
{
  const detail = readFileSync(path.join(process.cwd(), "src/app/panel/talepler/[id]/page.tsx"), "utf8");
  check("F1 a field answer that repeats the location or budget row is not listed again",
    /if \(request\.city\) shownAsCommon\.add\("city"\);\s*if \(budgetLabel\) shownAsCommon\.add\("budget"\);\s*for \(const value of request\.fieldValues\) \{\s*if \(shownAsCommon\.has\(value\.field\.key\)\) continue;/.test(detail));
}

/* ---------- R: nereden nereye ve lastik başlığı (canlı kart, 2026-12-02) ---------- */
{
  const route = produce("evden eve nakliye 3+1 kadıköyden ataşehire");
  check("R1 a from-to route closes the title and opens the sentence",
    route.title === "Evden eve nakliye 3+1, Kadıköy'den Ataşehir'e" && /^Kadıköy'den Ataşehir'e evden eve nakliye 3\+1 arıyorum\.$/u.test(route.opening ?? ""),
    `${route.title} | ${route.opening}`);
  const typed = produce("İstanbul'dan Ankara'ya ev taşıma");
  check("R2 a route written with apostrophes leaves nothing behind in the title", typed.title === "Ev taşıma, İstanbul'dan Ankara'ya", typed.title);
  const market = produce("kadıköyden pazara kadar nakliye");
  check("R3 an everyday word that is also a district name is not a route end", !/Pazar'/u.test(market.title), market.title);
  const plain = produce("lastik 205 55 r16 4 adet");
  const season = produce("michelin kış lastiği 4 adet");
  const truck = produce("kamyon lastiği 315 80 22.5 6 adet");
  check("R4 a size alone gives a plain tyre, a season or a written compound keeps the compound, a tyre brand is not the vehicle",
    /lastik$/u.test(plain.title) && season.title === "4 adet Michelin kış lastiği" && /315 80 22\.5 lastiği$/u.test(truck.title),
    `${plain.title} | ${season.title} | ${truck.title}`);
  /* Küçük harfle yazılan "istanbul" ve "izmir" başlıkta ürünün içinde kalıyordu (I harfi, canlı kart 2026-12-02). */
  const dotted = ["buzdolabı istanbul", "kiralık ev istanbul", "buzdolabı izmir", "buzdolabı istanbulda", "buzdolabı İstanbul", "Iğdır'da buzdolabı"]
    .map((text) => [text, produce(text).title] as const)
    .filter(([, title]) => /(?:istanbul|izmir|iğdır|ığdır).*,/iu.test(title) || !/, (?:İstanbul|İzmir|Iğdır)$/u.test(title));
  check("R5 a place written in lower case leaves the product name and closes the title", dotted.length === 0, dotted.map(([t, title]) => `${t} => ${title}`).join(" | "));
}

if (failures.length) {
  console.error(`verify-request-title-subject-v1: ${passed} passed / ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
console.log(`verify-request-title-subject-v1: ${passed} passed / 0 failed`);
