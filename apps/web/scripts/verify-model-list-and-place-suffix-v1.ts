/**
 * MODEL SORUSU, İYELİKLİ YER ADI VE İL BİLİNİRKEN KONUM SORUSU (kurucu, 2026-12-04).
 *
 * Kurucunun canlıda gösterdiği üç kusur ve ölçümleri:
 *
 *   1. "Model tercihiniz var mı?" boş listeyle soruluyordu ("arçelik buzdolabı"
 *      akışında yedinci soru). Model listesi yalnız otomotivde ve telefon
 *      ailelerinde vardır. Liste varken de yanlış ürünün modelleri geliyordu:
 *      "sony televizyon" için PlayStation, "samsung televizyon" için Galaxy.
 *   2. "istanbul zeytinburnunda 2+1 daire arıyorum" cümlesinde ilçe
 *      anlaşılmıyordu: "kadıköyde" okunuyor, "zeytinburnunda", "beyoğlunda",
 *      "beylikdüzünde" okunmuyordu.
 *   3. İl yazılmışken emlakta seksen bir ilin listesi yine açılıyordu.
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-model-list-and-place-suffix-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { findPlaceEvidenceInText, placeTakesPronominalN } from "../src/lib/geo/turkey-districts";
import { classifyAnswerAuthority, isDeliberateNonValueAnswer, mayCloseQuestion } from "../src/lib/request-composer/answer-authority";
import { toResolverFieldBag } from "../src/lib/request-composer/build-state";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { syncFromText } from "../src/lib/request-composer/sync";
import { formatBudgetNumbersInText } from "../src/lib/request-composer/v2/answer-apply-plan";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import { knownProvinceOfLocationDraft, parseLocationDraft } from "../src/lib/request-composer/v2/location-draft";
import { modelOptionsForBrand } from "../src/lib/request-composer/v2/option-providers";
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

/** Sayfanın sırasıyla sorulan bütün sorular; her soru geçilir. */
function askedQuestions(text: string): string[] {
  const state = syncFromText(null, formatBudgetNumbersInText(text)).state;
  const asked: string[] = [];
  for (let step = 0; step < 24; step += 1) {
    const bag = toResolverFieldBag(state);
    const plan = scheduleComposerQuestions({
      categoryId: state.categoryId ?? "", needType: bag.needType, values: bag,
      candidates: resolveHybridQuestions(state).candidates, fieldStates: state.fields, optionalSkippedKeys: asked,
      answeredKeys: [...asked, ...Object.entries(state.fields).filter(([, f]) => isDeliberateNonValueAnswer(f) || mayCloseQuestion(classifyAnswerAuthority(f))).map(([key]) => key)],
    });
    const next = plan.visible.map((q) => q.fieldKey).find((key) => !asked.includes(key));
    if (!next) break;
    asked.push(next);
  }
  return asked;
}
const models = (brand: string, productType?: string, categoryId = "technology") => modelOptionsForBrand({ categoryId, brand, productType }).map((option) => option.label);

/* 1 — model listesi yoksa model sorulmaz. */
const NO_LIST = ["arçelik buzdolabı arıyorum istanbul 35000 tl", "koltuk takımı arıyorum istanbul 40000 tl", "toyota forklift arıyorum istanbul 900000 tl", "bebek arabası arıyorum istanbul 5000 tl", "lenovo laptop arıyorum istanbul 30000 tl", "sony televizyon arıyorum istanbul 30000 tl", "samsung televizyon arıyorum istanbul 30000 tl"];
const askedWithoutList = NO_LIST.filter((text) => askedQuestions(text).includes("model"));
check("the model question is not asked when there is no model list", askedWithoutList.length === 0, askedWithoutList.join(" | "));
const flows = NO_LIST.filter((text) => askedQuestions(text).length < 3);
check("those flows still ask their other questions", flows.length === 0, flows.map((text) => `${text} → ${askedQuestions(text).join(",")}`).join(" | "));

/* 2 — liste varsa soru sorulmaya devam eder. */
const WITH_LIST = ["samsung telefon arıyorum istanbul 20000 tl", "apple telefon arıyorum istanbul 50000 tl", "apple tablet arıyorum istanbul 30000 tl", "renault araba arıyorum istanbul 800000 tl"];
const notAsked = WITH_LIST.filter((text) => !askedQuestions(text).includes("model"));
check("the model question is still asked where a list exists", notAsked.length === 0, notAsked.join(" | "));

/* 2b — otomotivde model aracın kendisidir: marka seçilmese de sorulur. */
function vehicleModelAsked(text: string): boolean {
  const state = syncFromText(null, text).state;
  const bag = toResolverFieldBag(state);
  const skipped: string[] = [];
  for (let step = 0; step < 24; step += 1) {
    const plan = scheduleComposerQuestions({ categoryId: state.categoryId ?? "", needType: bag.needType, values: { ...bag, budget: "25000", city: "İstanbul / Kadıköy" },
      candidates: resolveHybridQuestions(state).candidates, optionalSkippedKeys: skipped, answeredKeys: [...skipped, "budget", "city"] });
    const next = plan.visible.map((q) => q.fieldKey).find((key) => !skipped.includes(key));
    if (!next) break;
    skipped.push(next);
  }
  return skipped.includes("model");
}
const VEHICLE_REQUESTS = ["Araba için şanzıman arıyorum", "PPF kaplama yaptırmak istiyorum", "SUV tavan bagajı arıyorum"];
const vehicleMisses = VEHICLE_REQUESTS.filter((text) => !vehicleModelAsked(text));
check("in automotive the vehicle's model is asked even before a brand is chosen", vehicleMisses.length === 0, vehicleMisses.join(" | "));

/* 3 — liste ürünün kendi modelleridir. */
const applePhones = models("Apple", "cep telefonu");
check(
  "the model list holds the models of the product, not of the brand",
  models("Sony", "televizyon").length === 0 && models("Samsung", "televizyon").length === 0 && models("Samsung", "cep telefonu").length === 12 &&
    applePhones.length === 18 && applePhones.every((label) => label.startsWith("iPhone")) &&
    models("Apple", "tablet").join(",") === "iPad Pro,iPad Air,iPad" && models("Apple", "dizüstü bilgisayar").every((label) => label.startsWith("MacBook")) && models("Apple", "dizüstü bilgisayar").length === 3 &&
    models("Sony", "oyun konsolu").length === 2 && models("Apple", "kulaklık").join(",") === "AirPods Pro,AirPods",
  [models("Sony", "televizyon").join(","), models("Samsung", "televizyon").length, applePhones.length, models("Apple", "tablet").join(","), models("Sony", "oyun konsolu").join(",")].join(" | "),
);
check(
  "with no product the brand's whole list stays, and automotive is untouched",
  models("Apple").length === 26 && models("Samsung").length === 12 && models("", "cep telefonu").length === 0 && models("Renault", "araba", "automotive").length > 5 && models("Arçelik", "buzdolabı", "appliances").length === 0,
  [models("Apple").length, models("Samsung").length, models("Renault", "araba", "automotive").length].join(" | "),
);

/* 4 — iyelikle biten yer adı ekten önce "n" alır. */
const place = (text: string) => { const found = findPlaceEvidenceInText(text); return found ? `${found.il}/${found.ilce}` : "yok"; };
const N_FORMS: [string, string][] = [
  ["istanbul zeytinburnunda 2+1 daire arıyorum", "İstanbul/Zeytinburnu"],
  ["zeytinburnunda 2+1 daire", "İstanbul/Zeytinburnu"],
  ["Zeytinburnu'nda daire", "İstanbul/Zeytinburnu"],
  ["beyoğlunda kiralık daire", "İstanbul/Beyoğlu"],
  ["beylikdüzünden kiralık daire", "İstanbul/Beylikdüzü"],
  ["kuşadasında yazlık", "Aydın/Kuşadası"],
  ["adapazarına nakliye", "Sakarya/Adapazarı"],
  ["sarayönünde tarla", "Konya/Sarayönü"],
  ["kocaelinde daire", "Kocaeli/"],
];
const nMisses = N_FORMS.filter(([text, want]) => place(text) !== want);
check("a place name ending in a possessive is read with its buffer n", nMisses.length === 0, nMisses.map(([text, want]) => `${text} → ${place(text)} (beklenen ${want})`).join(" | "));
const PLAIN: [string, string][] = [["kadıköyde daire", "İstanbul/Kadıköy"], ["şişlide daire", "İstanbul/Şişli"], ["çorluda daire", "Tekirdağ/Çorlu"], ["beşiktaşta daire", "İstanbul/Beşiktaş"], ["ankarada daire", "Ankara/"]];
const plainMisses = PLAIN.filter(([text, want]) => place(text) !== want);
check("the plain case endings read as before", plainMisses.length === 0, plainMisses.map(([text]) => `${text} → ${place(text)}`).join(" | "));

/* 4b — kürasyonlu semt adları da aynı eki alır. */
const semt = (text: string) => { const found = findPlaceEvidenceInText(text); return found ? `${found.il}/${found.ilce}/${found.mahalle}` : "yok"; };
check(
  "a neighbourhood name ending in a possessive is read the same way",
  semt("Eminönü'nde dükkan") === "İstanbul/Fatih/Eminönü" && semt("Dükkan arıyorum Eminönünde") === "İstanbul/Fatih/Eminönü" && semt("dükkan arıyorum Eminönü'ne yakın") === "İstanbul/Fatih/Eminönü" && semt("Levent'te ofis") === "İstanbul/Beşiktaş/Levent",
  [semt("Eminönü'nde dükkan"), semt("Dükkan arıyorum Eminönünde"), semt("dükkan arıyorum Eminönü'ne yakın"), semt("Levent'te ofis")].join(" | "),
);

/* 5 — kural yalnız iyelikle biten adlara açılır. */
check(
  "the buffer n is not opened for names without a possessive",
  placeTakesPronominalN("Zeytinburnu") && placeTakesPronominalN("Beyoğlu") && placeTakesPronominalN("Gölbaşı") && placeTakesPronominalN("Kuşadası") &&
    !placeTakesPronominalN("Ağrı") && !placeTakesPronominalN("Şişli") && !placeTakesPronominalN("Çorlu") && !placeTakesPronominalN("Kadıköy") && !placeTakesPronominalN("Bahçe") &&
    place("bel ağrında ne iyi gelir") === "yok" && place("bahçende havuz yaptırmak istiyorum") === "yok" && place("şişlinde daire") === "yok",
  [place("bel ağrında ne iyi gelir"), place("bahçende havuz yaptırmak istiyorum"), place("şişlinde daire")].join(" | "),
);

/* 6 — kart ve başlık: ilçe karta yazılır, ek başlıkta kalmaz. */
const view = (text: string) => { const made = produceRequestView(text); return `${made.fields.city ?? ""} | ${made.title}`; };
check(
  "the card carries the district and the title drops the suffixed name",
  view("istanbul zeytinburnunda 2+1 daire arıyorum") === "İstanbul / Zeytinburnu | 2+1 daire, Zeytinburnu" && view("kuşadasında yazlık") === "Aydın / Kuşadası | Yazlık, Kuşadası" &&
    view("adapazarına nakliye") === "Sakarya / Adapazarı | Nakliye, Adapazarı" && view("beyoğlunda kiralık daire") === "İstanbul / Beyoğlu | Kiralık daire, Beyoğlu",
  [view("istanbul zeytinburnunda 2+1 daire arıyorum"), view("kuşadasında yazlık"), view("adapazarına nakliye"), view("beyoğlunda kiralık daire")].join(" || "),
);

/* 7 — il biliniyorsa emlakta yalnız ilçe sorulur. */
const draft = (value: Record<string, unknown>) => JSON.stringify(value);
check(
  "a known province is not asked again where a district is required",
  knownProvinceOfLocationDraft(draft({ ils: ["İstanbul"], all: false, ilce: "__all__", filter: "" }), true) === "İstanbul" &&
    knownProvinceOfLocationDraft(draft({ ils: ["İstanbul"], all: false, ilce: "Kadıköy", filter: "" }), true) === "İstanbul" &&
    knownProvinceOfLocationDraft(draft({ ils: ["İstanbul"], all: false, ilce: "__all__", filter: "", pickIl: true }), true) === null &&
    knownProvinceOfLocationDraft(draft({ ils: ["İstanbul"], all: false, ilce: "__all__", filter: "" }), false) === null &&
    knownProvinceOfLocationDraft(draft({ ils: [], all: false, ilce: "__all__", filter: "" }), true) === null &&
    knownProvinceOfLocationDraft(draft({ ils: ["İstanbul", "Ankara"], all: false, ilce: "__all__", filter: "" }), true) === null &&
    knownProvinceOfLocationDraft("", true) === null && parseLocationDraft("bozuk").filter === "bozuk" && parseLocationDraft("bozuk").pickIl === false,
);
const panel = readFileSync(join(process.cwd(), "src/components/request/v2/FocusedQuestionsPanel.tsx"), "utf8");
const picker = panel.slice(panel.indexOf("function LocationPickerControl("), panel.indexOf("function LocationPickerControl(") + 12000);
check(
  "the screen shows the province on one line with a change button and asks for the district",
  picker.includes('data-testid="location-il-known"') && picker.includes('data-testid="location-il-change"') && picker.includes("patchDraft({ pickIl: true })") &&
    picker.indexOf("{knownIl ? (") < picker.indexOf('htmlFor="composer-il-filter"') && picker.includes("pickIl: requireDistrict ? selectedIls.includes(name) : false") &&
    panel.includes("`${askedProvince} içinde hangi ilçede arıyorsunuz?`") && panel.includes("knownProvinceOfLocationDraft(draftByKey[active.fieldKey] ?? \"\", control.requireDistrict === true)"),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
