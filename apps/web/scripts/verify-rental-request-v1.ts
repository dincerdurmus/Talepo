/**
 * KİRALAMA TALEBİ SÖZLEŞMESİ (2026-12-03).
 *
 * Canlıda görüldü: "mobil vinç kiralama" ve "forklift kiralamak istiyorum"
 * taleplerinde kartta "Talep türü: Makine (satın alma)" yazıyordu ve "sıfır
 * mı, ikinci el mi?" soruluyordu. Ölçüm (826 cümle): 56 kiralama cümlesinin
 * 31'inde durum sorusu soruluyordu, bütün köklerde ("kiralık klima", "araç
 * kiralama", "laptop kiralama").
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-rental-request-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { getCategoryById } from "../src/lib/request-category-engine";
import { isRentalRequest } from "../src/lib/request-composer/application-fields";
import { buildUnderstoodFacts } from "../src/lib/request-composer/ui-helpers";
import { scheduleNextQuestions } from "../src/lib/request-composer/v2/question-scheduler";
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

/** Yayına kadar sorulan sorular: sayfanın kullandığı zamanlayıcı, her soru sırayla geçilir. */
function flow(text: string): { root: string; need: string; asked: string[]; facts: string } {
  const view = produceRequestView(text);
  const values: Record<string, string> = { budget: "5000", city: "İstanbul / Kadıköy" };
  for (const [key, field] of Object.entries(view.state.fields as Record<string, { kind?: string; value?: unknown }>)) {
    if (field?.kind === "VALUE") values[key] = String(field.value);
  }
  const asked: string[] = [];
  for (let step = 0; step < 14; step += 1) {
    const plan = scheduleNextQuestions({ categoryId: view.root, hybridCandidates: [], values, optionalSkippedKeys: asked, rawText: text });
    const next = plan.recommended.map((question) => question.fieldKey).find((key) => !asked.includes(key));
    if (!next) break;
    asked.push(next);
  }
  return { root: view.root, need: values.needType ?? "", asked, facts: buildUnderstoodFacts(view.state).map((fact) => `${fact.label}: ${fact.displayValue}`).join(" | ") };
}

console.log("\n=== RENTAL REQUEST V1 ===\n");

/* 1. Makinede kiralama ayrı bir talep türüdür. */
const machineryNeeds = (getCategoryById("machinery")?.fields ?? []).filter((field) => field.key === "needType").flatMap((field) => field.options ?? []).map((option) => `${option.value}:${option.label}`);
check("machinery offers rental next to purchase and spare part", machineryNeeds.join("|") === "machine:Makine (satın alma)|rental:Kiralama|part:Yedek parça / ekipman", machineryNeeds.join("|"));

const MACHINE_RENTALS = ["forklift kiralamak istiyorum", "mobil vinç kiralama", "kiralık jeneratör 100 kva", "ekskavatör kiralama", "kiralık kompresör", "kiralık forklift 3 ton istanbul", "ekskavatör kiralık operatörlü"];
const rentals = MACHINE_RENTALS.map((text) => ({ text, ...flow(text) }));
check(
  "a machinery rental sentence closes on rental and the card says so",
  rentals.every((row) => row.root === "machinery" && row.need === "rental" && row.facts.includes("Talep türü: Kiralama") && !row.facts.includes("satın alma")),
  rentals.filter((row) => row.need !== "rental" || !row.facts.includes("Talep türü: Kiralama")).map((row) => `${row.text}=${row.need}/${row.facts}`).join(" ; "),
);
const forkliftRent = flow("forklift kiralamak istiyorum");
const forkliftBuy = flow("forklift arıyorum");
check(
  "a rented machine keeps its own questions and loses the purchase questions",
  forkliftRent.asked.includes("liftCapacity") && !forkliftRent.asked.some((key) => ["condition", "modelYear", "operatingHours", "inspectionAvailability", "model"].includes(key)) &&
    flow("kiralık jeneratör 100 kva").asked.includes("generatorFuel") && flow("mobil vinç kiralama").asked.includes("mobileCraneCapacity"),
  forkliftRent.asked.join(","),
);
check(
  "a machinery purchase is unchanged: still machine, still asked new or second hand",
  forkliftBuy.need === "machine" && forkliftBuy.asked.includes("condition") && forkliftBuy.asked.includes("liftCapacity") && flow("ikinci el forklift").need !== "rental",
  `${forkliftBuy.need} ${forkliftBuy.asked.join(",")}`,
);
const brandRent = produceRequestView("caterpillar ekskavatör kiralama");
check(
  "a brand written in a rental sentence stays on the request",
  String((brandRent.state.fields as Record<string, { value?: unknown }>).brand?.value ?? "") === "Caterpillar" && /caterpillar/iu.test(brandRent.title),
  brandRent.title,
);

for (const text of ["Araç kiralamak istiyorum İstanbul'da", "Şirketim için 10 araçlık filo kiralama arıyorum", "kiralık araç haftalık dizel"]) {
  const { state } = produceRequestView(text);
  const card = flow(text);
  check("vehicle rental never routes to purchase: " + text,
    state.understanding.intent.value === "RENT" && state.subcategorySlug !== "arac-satin-alma" &&
      (card.need !== "vehicle" || /Araç kiralama/u.test(card.facts)) && !/satın alma/iu.test(card.facts),
    JSON.stringify([state.subcategorySlug, card.need, card.facts]));
}

/* 2. Kiralamada sıfır / ikinci el sorulmaz; bütün kökler. */
const ALL_RENTALS = [...MACHINE_RENTALS, "kiralık klima", "klima kiralama 2 aylık", "kiralık buzdolabı", "çamaşır makinesi kiralama", "ofis mobilyası kiralama", "bebek arabası kiralama", "kiralık oto koltuğu",
  "laptop kiralama 20 adet", "araç kiralama", "kiralık araç haftalık dizel", "kiralık fotokopi makinesi", "kaynak makinesi kiralama"];
const askedCondition = ALL_RENTALS.filter((text) => flow(text).asked.includes("condition"));
check("no rental sentence is asked new or second hand", askedCondition.length === 0, askedCondition.join(" ; "));
const PURCHASES = ["klima", "buzdolabı arıyorum", "ofis koltuğu", "bebek arabası", "laptop", "forklift arıyorum"];
const notAsked = PURCHASES.filter((text) => !flow(text).asked.includes("condition"));
check("a purchase of the same products is still asked new or second hand", notAsked.length === 0, notAsked.join(" ; "));

/* 3. Kiralama okuması. */
check(
  "rental is read from the need type or from the sentence, and not from a look-alike word",
  isRentalRequest({ needType: "rental" }) && isRentalRequest({ rawText: "kiralık klima" }) && isRentalRequest({ rawText: "forklift kiralamak istiyorum" }) && isRentalRequest({ rawText: "vinç kiraya verilir" }) &&
    !isRentalRequest({ needType: "machine", rawText: "forklift arıyorum" }) && !isRentalRequest({ rawText: "kırık cam tamiri" }) && !isRentalRequest({ rawText: "kiraz ağacı fidanı" }) && !isRentalRequest(null),
);
check(
  "the scheduler drops the condition question through the single rental reading",
  readFileSync(join(process.cwd(), "src/lib/request-composer/v2/question-scheduler.ts"), "utf8").includes('if (fieldKey === "condition" && isRentalRequest({ needType: needTypeContext, rawText: input.rawText })) continue;'),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
