import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PurchaseQuantityControl } from "@/components/request/v2/FocusedQuestionsPanel";
import assert from "node:assert/strict";
import { understandRequest } from "@/lib/request-understanding/understand-request";
import { mapUnderstandingToFields } from "@/lib/request-composer/build-state";
import { budgetDisplayFromUnderstanding, seedFieldValuesFromUnderstanding } from "@/lib/request-understanding/activation-bridge";
import { isPurchaseQuantityComplete, requiresPurchaseQuantity, splitPurchaseQuantity, statedQuantityText } from "@/lib/request-composer/application-fields";
import { scheduleNextQuestions } from "@/lib/request-composer/v2/question-scheduler";
import { scheduledToFocusedQuestion } from "@/lib/request-composer/v2/focused-questions";
import { computeComposerPublishReadiness } from "@/lib/request-composer/v2/publish-readiness";
import { parseCreateRequestInput } from "@/server/request/request-schema";

let checked = 0;
function check(name: string, run: () => void) { run(); checked++; console.log(`PASS ${name}`); }
const roots = ["appliances", "technology", "health", "furniture", "machinery", "home-kitchen", "printing", "baby"];
for (const categoryId of roots) check(`${categoryId}: application quantity required`, () => {
  const schedule = scheduleNextQuestions({ categoryId, hybridCandidates: [], optionalProductQuestionsManagedExternally: true, values: { needType: categoryId === "machinery" ? "machine" : "product", budget: "50000 TL", city: "Ankara / Çankaya" } });
  assert(schedule.blockingFieldKeys.includes("quantity"));
  assert.equal(schedule.visible[0]?.fieldKey, "quantity");
  assert.equal(scheduledToFocusedQuestion(schedule.visible[0]).control?.controlType, "purchase_quantity");
});
for (const categoryId of ["automotive", "real-estate", "services", ""]) check(`${categoryId || "unresolved"}: no invented quantity obligation`, () => assert.equal(requiresPurchaseQuantity(categoryId), false));
check("verified outside differs from unresolved", () => assert.equal(requiresPurchaseQuantity("", true), true));
for (const text of ["3 adet", "yaklaşık 10 paket", "5–10 metre", "2,5 kg", "üç koli"]) check(`complete ${text}`, () => assert(isPurchaseQuantityComplete(text)));
for (const text of ["", "10", "adet", "0 adet", "unknown", "bilmiyorum", "10 cm"]) check(`incomplete ${text}`, () => assert(!isPurchaseQuantityComplete(text)));
check("partial amount stays in the application control", () => {
  const schedule = scheduleNextQuestions({ categoryId: "furniture", hybridCandidates: [], optionalProductQuestionsManagedExternally: true, values: { quantity: "10", budget: "20000 TL", city: "Ankara" }, answeredKeys: ["quantity"] });
  assert(schedule.blockingFieldKeys.includes("quantity"));
  assert.equal(scheduledToFocusedQuestion(schedule.visible[0]).initialValue, "10");
});
check("unit split preserves approximation", () => assert.deepEqual(splitPurchaseQuantity("yaklaşık 10 paket"), { amount: "yaklaşık 10", unit: "paket" }));
for (const [raw, expected] of [
  ["Yaklaşık 10 adet ofis sandalyesi arıyorum.", "Yaklaşık 10 adet"],
  ["5–10 adet ofis sandalyesi arıyorum.", "5–10 adet"],
  ["Yaklaşık üç adet ofis sandalyesi arıyorum.", "Yaklaşık üç adet"],
  ["50 metrelik rulodan toplam 5–10 metre alacağım.", "5–10 metre"],
]) check(`lossless quantity: ${expected}`, () => {
  const result = understandRequest({ rawInput: raw });
  assert.equal(statedQuantityText(raw, result.quantity?.value), expected);
  assert.equal(seedFieldValuesFromUnderstanding(result).quantity, expected);
  assert.equal(mapUnderstandingToFields(result).quantity?.value, expected);
});
/* Kurucu, 2026-12-04: bütçe kartta noktalı yazılır. Çekince ("yaklaşık") kaybolmaz; tutarın yazımı tek biçime iner. */
for (const [written, expected] of [["yaklaşık 50.000 TL", "yaklaşık 50.000 TL"], ["40–60 bin TL", "40.000–60.000 TL"], ["yaklaşık 50 bin", "yaklaşık 50.000 TL"]]) check(`hedged budget in dotted form: ${written}`, () => {
  const result = understandRequest({ rawInput: `10 adet sandalye arıyorum. Bütçem ${written}. Ankara Çankaya.` });
  assert.equal(budgetDisplayFromUnderstanding(result), expected);
  assert.equal(mapUnderstandingToFields(result).budget?.value, expected);
});
for (const [raw, expected] of [
  ["10 adet sandalye arıyorum Ankara Çankaya bütçem 50000 TL", "Ankara / Çankaya"],
  ["10 adet sandalye arıyorum, Türkiye geneli, bütçem 50000 TL", "Türkiye geneli"],
]) check(`canonical location ${expected}`, () => {
  const result = understandRequest({ rawInput: raw });
  const fields = mapUnderstandingToFields(result);
  assert.equal(fields.city?.value, expected);
  const schedule = scheduleNextQuestions({ categoryId: "furniture", hybridCandidates: [], values: {}, fieldStates: fields });
  assert(!schedule.blockingFieldKeys.includes("city"));
});
check("explicit required values suppress repeat questions", () => {
  const schedule = scheduleNextQuestions({ categoryId: "furniture", hybridCandidates: [], values: { quantity: "yaklaşık 10 adet", budget: "yaklaşık 50.000 TL", city: "Ankara / Çankaya" } });
  assert(!schedule.blockingFieldKeys.includes("quantity"));
  assert(!schedule.blockingFieldKeys.includes("budget"));
  assert(!schedule.blockingFieldKeys.includes("city"));
});
check("unknown is not complete", () => {
  const schedule = scheduleNextQuestions({ categoryId: "furniture", hybridCandidates: [], values: {}, fieldStates: { budget: { kind: "UNKNOWN", provenance: "EXPLICIT_BROWSE" }, city: { kind: "UNKNOWN", provenance: "EXPLICIT_BROWSE" } } });
  assert(schedule.blockingFieldKeys.includes("budget"));
  assert(schedule.blockingFieldKeys.includes("city"));
});
check("required fields do not consume product-topic slots; skips do", () => {
  const input = { categoryId: "furniture", hybridCandidates: [], values: { quantity: "10 adet", budget: "20000 TL", city: "Ankara" } };
  const schedule = scheduleNextQuestions({ ...input, answeredKeys: ["budget", "city", "quantity"] });
  assert.equal(schedule.visible.length, 1);
  const first = schedule.visible[0].fieldKey;
  const second = scheduleNextQuestions({ ...input, optionalSkippedKeys: [first] });
  assert.equal(second.visible.length, 1);
  assert.equal(scheduleNextQuestions({ ...input, optionalSkippedKeys: [first, second.visible[0].fieldKey] }).visible.length, 0);
});
check("readiness independently rejects missing unit", () => {
  const schedule = { visible: [], remainingCriticalCount: 0, remainingOptionalCount: 0, canEnterReview: true, blockingFieldKeys: [], blockingLabels: [], phase: "detail" as const, phaseHeading: "" };
  assert.equal(computeComposerPublishReadiness({ hasUsableText: true, categoryId: "furniture", budgetValue: "5000 TL", cityValue: "Ankara", quantityValue: "10", schedule }).canPublish, false);
});
const payload = { title: "Ofis sandalyesi talebi", description: "Ofis için sandalye satın almak istiyorum.", category: { slug: "furniture", name: "Mobilya ve Ofis" }, quantity: "yaklaşık 10 adet", budget: "40–60 bin TL", city: "Ankara", district: "Çankaya", fields: [] };
check("server preserves the full answer strings", () => {
  const parsed = parseCreateRequestInput(payload);
  assert.equal(parsed.quantity, payload.quantity);
  assert.equal(parsed.budget, payload.budget);
  assert.equal(parsed.fields.find((f) => f.key === "quantity")?.value, payload.quantity);
  assert.equal(parsed.fields.find((f) => f.key === "budget")?.value, payload.budget);
});
for (const field of ["quantity", "budget"]) check(`server rejects omitted ${field}`, () => assert.throws(() => parseCreateRequestInput({ ...payload, [field]: "" })));
check("server rejects missing location only when no district supplies it", () => assert.throws(() => parseCreateRequestInput({ ...payload, city: "", district: "" })));
check("server rejects number without unit", () => assert.throws(() => parseCreateRequestInput({ ...payload, quantity: "10" })));


check("server rejects conflicting form quantity", () => assert.throws(() => parseCreateRequestInput({ ...payload, fields: [{ key: "quantity", label: "Miktar", value: "5 adet" }] })));

check("server allows equivalent budget display formatting", () => {
  parseCreateRequestInput({ ...payload, budget: "40.000 TL", fields: [{ key: "budget", label: "Bütçe", value: "40000 tl" }] });
});
check("quantity form keeps the supplied amount and asks for its missing unit", () => {
  const html = renderToStaticMarkup(createElement(PurchaseQuantityControl, { value: "10", onAnswer: () => {} }));
  assert(html.includes('aria-label="Satın alma miktarı"'));
  assert(html.includes('value="10"'));
  assert(html.includes('disabled=""'));
});
console.log(`${checked} application-field checks passed (CPU only; no model or database).`);
