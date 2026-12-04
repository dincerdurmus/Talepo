/**
 * EMLAKTA MAHALLE (kurucu, 2026-12-04).
 *
 * "İl/ilçeyi anlasa bile mahalle ya da caddelerini sormuyor. Bunu da yapay
 * zekaya mı bağlasak?" Ölçüm: yapay zeka gerekmiyor; 973 ilçenin 31.922
 * mahallesi depoda duruyordu ve yalnız eski forma bağlıydı. Karar: ilçe
 * biliniyorsa zorunlu olmayan bir mahalle sorusu sorulur. Cadde ve sokak için
 * veri yoktur; kişi onu notuna yazar.
 *
 * Bu doğrulayıcı sorunun ne zaman sorulduğunu, cevabın nasıl saklandığını,
 * ilçe değişince düşmesini, cümlede yazılan mahallenin okunmasını ve yayın
 * kapısının uyuşmayan mahalle yüzünden talebi durdurmamasını tutar. Ekran
 * kaynak dosyadan ölçülür, tarayıcıda ayrıca canlıda bakılır.
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-real-estate-neighborhoods-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import neighborhoodsByDistrict from "../src/lib/geo/data/neighborhoods-by-district.json";
import { parseNeighborhoods } from "../src/lib/geo/neighborhoods";
import { findPlaceEvidenceInText, matchStatedNeighborhoods, singleDistrictOf, statedNeighborhoodCandidates } from "../src/lib/geo/turkey-districts";
import { getNeighborhoodsForDistrict, keepValidNeighborhoodsValue } from "../src/lib/geo/turkey-neighborhoods";
import { classifyAnswerAuthority, isDeliberateNonValueAnswer, mayCloseQuestion } from "../src/lib/request-composer/answer-authority";
import { toResolverFieldBag } from "../src/lib/request-composer/build-state";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { syncFromBrowse, syncFromText, withoutStaleNeighborhoods } from "../src/lib/request-composer/sync";
import type { CanonicalRequestState } from "../src/lib/request-composer/types";
import { formatBudgetNumbersInText, projectUserAnswers } from "../src/lib/request-composer/v2/answer-apply-plan";
import { mergeAnswersIntoUnderstoodFacts } from "../src/app/talep/ui-helpers";
import { scheduleComposerQuestions, scheduledToFocusedQuestion } from "../src/lib/request-composer/v2/focused-questions";
import { buildUnderstoodFacts } from "../src/lib/request-composer/ui-helpers";
import { buildRequestCardModel } from "../src/lib/request-composer/v2/request-card-model";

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
const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const start = (text: string) => syncFromText(null, formatBudgetNumbersInText(text)).state;
function plan(state: CanonicalRequestState, skipped: string[] = []) {
  const bag = toResolverFieldBag(state);
  return scheduleComposerQuestions({
    categoryId: state.categoryId ?? "", needType: bag.needType, values: bag,
    candidates: resolveHybridQuestions(state).candidates, fieldStates: state.fields, optionalSkippedKeys: skipped,
    answeredKeys: [...skipped, ...Object.entries(state.fields).filter(([, f]) => isDeliberateNonValueAnswer(f) || mayCloseQuestion(classifyAnswerAuthority(f))).map(([key]) => key)],
    realEstateLocationComplete: state.categoryId === "real-estate" ? Boolean(singleDistrictOf(String(bag.city ?? "")) || String(bag.city ?? "").includes("/")) : undefined,
  });
}
/** Sırayla sorulan bütün sorular; her soru geçilir. */
function asked(state: CanonicalRequestState): string[] {
  const out: string[] = [];
  for (let step = 0; step < 24; step += 1) {
    const next = plan(state, out).visible.map((q) => q.fieldKey).find((key) => !out.includes(key));
    if (!next) break;
    out.push(next);
  }
  return out;
}
const answer = (state: CanonicalRequestState, key: string, value: string) => syncFromBrowse(state, { key, value } as Parameters<typeof syncFromBrowse>[1]).state;
const neighborhoodsOf = (state: CanonicalRequestState) => { const field = state.fields.neighborhoods; return field?.kind === "VALUE" ? String(field.value) : field ? field.kind : ""; };

/* 1 — tek ilçe biliniyorsa emlağın her ailesinde sorulur. */
const FAMILIES = ["istanbul zeytinburnunda 2+1 kiralık daire 35000 tl", "ankara çankayada satılık villa 20 milyon tl", "ankara çankayada satılık arsa 3 milyon tl", "izmir bornovada kiralık dükkan 40000 tl", "istanbul şişlide kiralık ofis 60000 tl"];
const notAsked = FAMILIES.filter((text) => !asked(start(text)).includes("neighborhoods"));
check("the neighbourhood question is asked in every real-estate family once one district is known", notAsked.length === 0, notAsked.map((text) => `${text} → ${asked(start(text)).join(",")}`).join(" | "));

/* 2 — zorunlu değildir ve isteğe bağlı soruların ilkidir. */
const flat = start(FAMILIES[0]!);
const order = asked(flat);
check(
  "it does not block publishing and comes before the other optional questions",
  !plan(flat).blockingFieldKeys.includes("neighborhoods") && order.includes("floor") && order.indexOf("neighborhoods") < order.indexOf("floor") && order.indexOf("neighborhoods") < order.indexOf("buildingAge"),
  order.join(","),
);

/* 3 — ilçe yoksa, birden çok ilçe ya da il geneli seçildiyse, emlak dışında sorulmaz. */
const multi = answer(start("istanbul 2+1 kiralık daire 35000 tl"), "city", "İstanbul / Kadıköy, Üsküdar");
const whole = answer(start("istanbul 2+1 kiralık daire 35000 tl"), "city", "İstanbul / Tümü");
check(
  "it is not asked without a single district, and never outside real estate",
  !asked(start("istanbul 2+1 kiralık daire 35000 tl")).includes("neighborhoods") && !asked(multi).includes("neighborhoods") && !asked(whole).includes("neighborhoods") &&
    !asked(start("istanbul kadıköyde buzdolabı arıyorum 30000 tl")).includes("neighborhoods") && !asked(start("istanbul kadıköyde boya badana yaptırmak istiyorum 20000 tl")).includes("neighborhoods"),
  [asked(multi).join(","), asked(whole).join(",")].join(" | "),
);
check(
  "one district is one district",
  JSON.stringify(singleDistrictOf("İstanbul / Zeytinburnu")) === '{"il":"İstanbul","ilce":"Zeytinburnu"}' && singleDistrictOf("İstanbul") === null && singleDistrictOf("İstanbul / Kadıköy, Üsküdar") === null &&
    singleDistrictOf("İstanbul / Tümü") === null && singleDistrictOf("") === null && singleDistrictOf("İstanbul / Olmayan") === null && singleDistrictOf(null) === null,
);

/* 4 — kontrol: ilçenin listesinden çoklu seçim, "Fark etmez" ve "Şimdilik geç" çıkışları. */
const scheduled = plan(flat, order.slice(0, order.indexOf("neighborhoods"))).visible.find((q) => q.fieldKey === "neighborhoods");
const focused = scheduled ? scheduledToFocusedQuestion(scheduled) : null;
const exits = [...(focused?.control?.softOptions ?? []).map((o) => o.value), ...(focused?.escapeChoices ?? []).map((o) => o.value)];
check(
  "the control is the neighbourhood picker with a no-preference and a skip exit",
  focused?.control?.controlType === "neighborhood_picker" && focused.control.options.length === 0 && exits.includes("no_preference") && exits.includes("skip") && focused.humanPrompt === "Mahalle tercihiniz var mı?",
  `${focused?.control?.controlType} / ${exits.join(",")} / ${focused?.humanPrompt}`,
);

/* 5 — cevap saklanır, kartta "Mahalle" satırı olur, soru kapanır; "Fark etmez" de kapatır. */
const answered = answer(flat, "neighborhoods", "Merkezefendi, Telsiz");
/* Kart satırı sayfadaki ortak yoldan gelir: cevaplanan sorunun etiketi ve değeri olgulara eklenir. */
const answerRows = projectUserAnswers({ fields: answered.fields, commonDraft: {}, touchedCommonKeys: [], categoryId: answered.categoryId ?? null, rawInput: FAMILIES[0] });
const facts = mergeAnswersIntoUnderstoodFacts({ facts: buildUnderstoodFacts(answered), answers: answerRows });
const row = buildRequestCardModel({ facts, questions: [], rawText: FAMILIES[0] }).rows.find((r) => r.key === "neighborhoods");
check(
  "the answer is kept, shown on the card as Mahalle, and closes the question",
  neighborhoodsOf(answered) === "Merkezefendi, Telsiz" && row?.label === "Mahalle" && row.value === "Merkezefendi, Telsiz" && !asked(answered).includes("neighborhoods") &&
    parseNeighborhoods(neighborhoodsOf(answered)).join("|") === "Merkezefendi|Telsiz",
  `${neighborhoodsOf(answered)} / ${row?.label}: ${row?.value} / ${facts.map((fact) => fact.key).join(",")}`,
);
check(
  "the question opens on its own in real estate, after the room or area question",
  plan(flat).recommended.map((q) => q.fieldKey).includes("neighborhoods") && plan(start(FAMILIES[2]!)).recommended.map((q) => q.fieldKey).includes("neighborhoods") &&
    !plan(start("istanbul 2+1 kiralık daire 35000 tl")).recommended.map((q) => q.fieldKey).includes("neighborhoods"),
  [plan(flat).recommended.map((q) => q.fieldKey).join(","), plan(start(FAMILIES[2]!)).recommended.map((q) => q.fieldKey).join(",")].join(" | "),
);
/* Ekran "Fark etmez"i cevap planından geçirir ve kayda değer değil "fark etmez" modu yazılır. */
const noPreference = syncFromBrowse(flat, { key: "neighborhoods", value: "", kind: "ANY" } as Parameters<typeof syncFromBrowse>[1]).state;
check("a no-preference answer closes the question without a neighbourhood", !asked(noPreference).includes("neighborhoods") && noPreference.fields.neighborhoods?.kind !== "VALUE", neighborhoodsOf(noPreference));
check(
  "the answer survives a re-read of the same sentence",
  neighborhoodsOf(syncFromText(answered, answered.lastComposedText ?? "", { force: true }).state) === "Merkezefendi, Telsiz" && neighborhoodsOf(answer(answered, "floor", "Ara kat")) === "Merkezefendi, Telsiz",
);

/* 6 — mahalle ilçesine bağlıdır: ilçe değişince cevap düşer. */
const moved = answer(answered, "city", "İstanbul / Kadıköy");
const widened = answer(answered, "city", "İstanbul / Tümü");
const sameAgain = answer(answered, "city", "İstanbul / Zeytinburnu");
const retyped = syncFromText(answered, "istanbul kadıköyde 2+1 kiralık daire 35.000 TL").state;
check(
  "the answer is dropped when the district changes and kept when it does not",
  neighborhoodsOf(moved) === "" && neighborhoodsOf(widened) === "" && neighborhoodsOf(sameAgain) === "Merkezefendi, Telsiz" && neighborhoodsOf(retyped) === "" &&
    asked(moved).includes("neighborhoods") && neighborhoodsOf(answer(noPreference, "city", "İstanbul / Kadıköy")) === "",
  [neighborhoodsOf(moved), neighborhoodsOf(widened), neighborhoodsOf(sameAgain), neighborhoodsOf(retyped)].join(" | "),
);
check(
  "the rule keeps a fresh answer and a state without the field untouched",
  withoutStaleNeighborhoods(flat, answered) === answered && withoutStaleNeighborhoods(null, flat) === flat && withoutStaleNeighborhoods(answered, flat) === flat,
);

/* 7 — cümlede yazılan mahalle: aday çıkar, ilçenin listesiyle eşleşir, ilçe sanılmaz. */
const stated = (text: string) => {
  const place = findPlaceEvidenceInText(text);
  const names = place?.il && place.ilce ? getNeighborhoodsForDistrict(place.il, place.ilce) : [];
  return `${place ? `${place.il}/${place.ilce}` : "yok"} → ${matchStatedNeighborhoods(names, statedNeighborhoodCandidates(text)).join(",")}`;
};
const STATED: [string, string][] = [
  ["zeytinburnu merkezefendi mahallesinde daire", "İstanbul/Zeytinburnu → Merkezefendi"],
  ["istanbul zeytinburnu merkezefendi mahallesi kiralık daire", "İstanbul/Zeytinburnu → Merkezefendi"],
  ["Kadıköy Caferağa Mahallesi'nde ofis", "İstanbul/Kadıköy → Caferağa"],
  ["ankara çankaya kızılay mahallesinde daire", "Ankara/Çankaya → Kızılay"],
  ["istanbul zeytinburnunda daire", "İstanbul/Zeytinburnu → "],
];
const statedWrong = STATED.filter(([text, want]) => stated(text) !== want);
check("a neighbourhood written in the sentence is matched against its district's own list", statedWrong.length === 0, statedWrong.map(([text]) => `${text} → ${stated(text)}`).join(" | "));
const districtOf = (text: string) => { const place = findPlaceEvidenceInText(text); return place ? `${place.il}/${place.ilce}` : "yok"; };
check(
  "a neighbourhood phrase is not read as a district, a district phrase still is",
  districtOf("zeytinburnu merkezefendi mahallesinde daire") === "İstanbul/Zeytinburnu" && districtOf("merkezefendi mahallesinde daire") === "yok" && districtOf("bahçelievler mahallesinde ev") === "yok" &&
    districtOf("merkezefendi ilçesinde daire") === "Denizli/Merkezefendi" && districtOf("denizli merkezefendide daire") === "Denizli/Merkezefendi" && districtOf("istanbul bahçelievlerde ev") === "İstanbul/Bahçelievler",
  [districtOf("zeytinburnu merkezefendi mahallesinde daire"), districtOf("merkezefendi mahallesinde daire"), districtOf("bahçelievler mahallesinde ev"), districtOf("merkezefendi ilçesinde daire")].join(" | "),
);
check(
  "candidates are the phrase and its last word, and matching uses the list's own spelling",
  statedNeighborhoodCandidates("zeytinburnu merkezefendi mahallesinde daire").join("|") === "zeytinburnu merkezefendi|merkezefendi" && statedNeighborhoodCandidates("daire arıyorum").length === 0 &&
    matchStatedNeighborhoods(["Merkezefendi", "Telsiz"], ["MERKEZEFENDİ", "olmayan"]).join("|") === "Merkezefendi" && matchStatedNeighborhoods(["Merkezefendi"], []).length === 0,
);

/* 8 — yayın kapısı: uyuşmayan mahalle talebi durdurmaz, düşer. */
check(
  "the publish gate drops a neighbourhood that is not in the district and keeps the rest",
  keepValidNeighborhoodsValue("İstanbul", "Zeytinburnu", "Merkezefendi, Telsiz") === '["Merkezefendi","Telsiz"]' && keepValidNeighborhoodsValue("İstanbul", "Zeytinburnu", '["Merkezefendi","Caferağa"]') === '["Merkezefendi"]' &&
    keepValidNeighborhoodsValue("İstanbul", "Kadıköy", "Merkezefendi, Telsiz") === "" && keepValidNeighborhoodsValue("İstanbul", "Kadıköy, Üsküdar", "Caferağa") === "" && keepValidNeighborhoodsValue("İstanbul", "Tümü", "Caferağa") === "" &&
    keepValidNeighborhoodsValue("İstanbul", "Zeytinburnu", "") === "" && keepValidNeighborhoodsValue("İstanbul", "Zeytinburnu", null) === "",
  [keepValidNeighborhoodsValue("İstanbul", "Zeytinburnu", "Merkezefendi, Telsiz"), keepValidNeighborhoodsValue("İstanbul", "Zeytinburnu", '["Merkezefendi","Caferağa"]'), keepValidNeighborhoodsValue("İstanbul", "Kadıköy", "Merkezefendi, Telsiz")].join(" | "),
);
const schema = read("src/server/request/request-schema.ts");
check(
  "the server uses that rule and no longer rejects the request for a neighbourhood",
  schema.includes("neighborhoodsField.value = keepValidNeighborhoodsValue(il, ilce, neighborhoodsField.value);") && !schema.includes('issues.push("Seçilen mahalleler ilçe ile uyumlu değil.")'),
);

/* 9 — veri: cevap "A, B" biçiminde saklanır; hiçbir mahalle adı virgül taşımamalı. */
const all = Object.values(neighborhoodsByDistrict as Record<string, string[]>);
const withComma = all.flat().filter((name) => /[,|]/u.test(name));
check(
  "the data holds 973 districts and no neighbourhood name carries a separator",
  all.length === 973 && all.flat().length === 31922 && withComma.length === 0 && getNeighborhoodsForDistrict("İstanbul", "Zeytinburnu").includes("Merkezefendi"),
  `${all.length} ilçe, ${all.flat().length} mahalle, ayraçlı ${withComma.slice(0, 3).join(" / ")}`,
);

/* 10 — ekran: liste sunucudan okunur, yalnız listedeki ad seçilir, yazılan mahalle işaretli gelir. */
const panel = read("src/components/request/v2/FocusedQuestionsPanel.tsx");
const picker = panel.slice(panel.indexOf("function NeighborhoodPickerControl("), panel.indexOf("function LocationPickerControl("));
check(
  "the picker reads the district's list from the server and only lets listed names be chosen",
  picker.includes("`/api/geo/neighborhoods?${new URLSearchParams({ il, ilce }).toString()}`") && picker.includes(".filter(\n    (name) => names.includes(name),\n  )") &&
    ['data-testid="control-neighborhood-picker"', 'data-testid="neighborhood-option"', 'data-testid="neighborhood-save"', 'data-testid="neighborhood-loading"', 'data-testid="neighborhood-unavailable"', 'data-testid="neighborhood-filter"'].every((needle) => picker.includes(needle)) &&
    picker.includes("disabled={chosen.length === 0}") && picker.includes("props.onAnswer(formatNeighborhoodsLabel(chosen))"),
);
check(
  "a neighbourhood written in the sentence comes ticked until the person touches the list",
  picker.includes('props.draft === "" ? matchStatedNeighborhoods(names, props.stated) : parseNeighborhoods(props.draft)') && picker.includes("JSON.stringify(chosen.includes(name) ? chosen.filter((item) => item !== name) : [...chosen, name])"),
);
const page = read("src/app/talep/page.tsx");
check(
  "the page gives the panel the request's single district and feeds the answer into the published location",
  page.includes("? singleDistrictOf(`${realEstateLocation.il} / ${realEstateLocation.ilce}`)") && page.includes("statedNeighborhoods={isRealEstate ? statedNeighborhoodCandidates(requestText) : []}") &&
    page.includes("parsedNeighborhoods: manualValues.neighborhoods || answeredNeighborhoods,") && page.includes('neighborhoodsAnswer?.kind === "VALUE" ? String(neighborhoodsAnswer.value ?? "") : "";') &&
    panel.includes('control?.controlType === "neighborhood_picker"'),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
