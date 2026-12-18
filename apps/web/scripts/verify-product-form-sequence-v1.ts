import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RequestAssistantStatus } from "@/components/request/RequestAssistantStatus";
import type { AssistantView } from "@/lib/request-assistant-contract";
import { assistantQuestionStage } from "@/lib/request-composer/product-question-routing";
import { scheduleComposerQuestions, scheduledToFocusedQuestion } from "@/lib/request-composer/v2/focused-questions";
import { computeComposerPublishReadiness } from "@/lib/request-composer/v2/publish-readiness";

let checked = 0;
function check(name: string, run: () => void) { run(); checked++; console.log(`PASS ${name}`); }
const replies = [
  { question: "Fırça başlığında silikon mu, kıllı tip mi tercih edersiniz?", answer: "silikon başlı", skipped: false },
  { question: "Duvara monte edilen bir model mi, yoksa yerde duran bir model mi tercih edersiniz?", answer: "Bilmiyorum, bu konuyu geçiyorum.", skipped: true },
];
const completed: AssistantView = {
  id: "fixture", revision: 2, buyerText: "hijyenik tuvalet fırçası arıyom",
  questionsManagedByApp: false, status: "done", question: null,
  product: "hijyenik tuvalet fırçası", attributes: { "başlık türü": "silikon" },
  extraction: { request_kind: "product" }, remaining: 0, closedCount: 2,
  message: "İki ürün konusu sınırına ulaşıldı.",
  turns: replies, replies,
};
const question = { id: "head_type", text: completed.turns[0].question, reason: "Başlık tercihini belirler.", example: "Silikon başlı" };
const essentials = { budget: "500 TL", city: "Ankara / Çankaya" };
const keys = (result: ReturnType<typeof scheduleComposerQuestions>) => result.visible.map(q => q.fieldKey);
function external(conversation: AssistantView | null, values: Record<string, string> = {}, busy = false) {
  const stage = assistantQuestionStage({ managedExternally: true, busy, conversation });
  return scheduleComposerQuestions({ categoryId: "", candidates: [], values,
    optionalProductQuestionsManagedExternally: true, assistantQuestionsPending: stage.pending,
    verifiedOutsideProduct: stage.verifiedOutsideProduct });
}

check("head material is labelled separately from the unchanged product", () => {
  const html = renderToStaticMarkup(createElement(RequestAssistantStatus, {
    current: completed, busy: false, error: "", canStart: true, questionsManagedByApp: false,
    onStart() {}, onRetry() {}, onShowQuestion() {},
  }));
  const product = html.match(/<div data-testid="assistant-product">(.*?)<\/div>/)?.[1] ?? "";
  assert(product.includes("hijyenik tuvalet fırçası"));
  assert(!product.includes("silikon"));
  assert.match(html, /Başlık türü<\/dt><dd>silikon<\/dd>/);
  assert(html.includes("İlk talebin ve sonradan verdiğin cevaplar birlikte değerlendirilir."));
});

// A stale understanding pauses the whole form. A pending assistant pauses
// only optional details (same flags as TalepOlusturForm).
check("stale understanding pauses even a completed application form", () => {
  for (const values of [{}, essentials]) {
    const stale = scheduleComposerQuestions({ categoryId: "", candidates: [], values, productQuestionsPending: true });
    assert.deepEqual(keys(stale), []);
    assert.equal(stale.canEnterReview, false);
    assert.deepEqual(stale.blockingFieldKeys, values === essentials ? [] : ["budget", "city"]);
  }
});
const pendingCases: [string, AssistantView | null, boolean][] = [
  ["before start", null, false],
  ["first question", { ...completed, status: "ready", question, closedCount: 0, remaining: 2 }, false],
  ["second question", { ...completed, status: "ready", question, closedCount: 1, remaining: 1 }, false],
  ["working", { ...completed, status: "working" }, false],
  ["error", { ...completed, status: "error" }, false],
  ["reply being saved", completed, true],
];
for (const [name, conversation, busy] of pendingCases) check(`pending assistant yields to required fields: ${name}`, () => {
  assert(assistantQuestionStage({ managedExternally: true, busy, conversation }).pending);
  const result = external(conversation, {}, busy);
  assert.deepEqual(keys(result), ["budget", "city"]);
  assert.equal(result.canEnterReview, false);
  assert.deepEqual(result.blockingFieldKeys, ["budget", "city"]);
  const ready = external(conversation, essentials, busy);
  assert.deepEqual(keys(ready), []);
  assert.equal(ready.canEnterReview, true);
});

// 2026-12-02: quantity is useful for a quote but no longer blocks publication.
check("budget and location precede optional outside-product quantity", () => {
  for (const [values, expected] of [
    [{}, ["budget", "city"]], [{ budget: essentials.budget }, ["city"]], [{ city: essentials.city }, ["budget"]],
  ] as const) {
    const result = external(completed, values);
    assert.deepEqual(keys(result), expected);
    assert.deepEqual(result.blockingFieldKeys, expected);
    assert.equal(result.phase, "essentials");
    assert.equal(result.canEnterReview, false);
  }
  const result = external(completed, essentials);
  assert.deepEqual(keys(result), ["quantity"]);
  assert.equal(result.phase, "detail");
  assert.equal(result.visible[0].importance, "quote_critical");
  assert.equal(scheduledToFocusedQuestion(result.visible[0]).control?.controlType, "purchase_quantity");
  assert.deepEqual(result.blockingFieldKeys, []);
  assert.equal(result.canEnterReview, true);
});
check("provided application values are not asked again", () => {
  assert.deepEqual(keys(external(completed, { quantity: "2 adet", budget: "500 TL" })), ["city"]);
  const result = external(completed, { ...essentials, quantity: "2 adet" });
  assert.deepEqual(keys(result), []);
  assert.equal(result.canEnterReview, true);
});
check("a useful early stop can proceed without forcing two product questions", () => {
  const early = { ...completed, closedCount: 0, remaining: 2, turns: [], replies: [] };
  assert.deepEqual(keys(external(early)), ["budget", "city"]);
  assert.deepEqual(keys(external(early, essentials)), ["quantity"]);
});
for (const kind of ["service", "uncertain", "unsupported"]) check(`no physical quantity obligation for ${kind}`, () => {
  const result = external({ ...completed, extraction: { request_kind: kind } }, essentials);
  assert.deepEqual(keys(result), []);
  assert.deepEqual(result.blockingFieldKeys, []);
});
check("missing product identity does not establish an outside physical product", () => {
  const result = external({ ...completed, product: null }, essentials);
  assert.deepEqual(keys(result), []);
  assert.deepEqual(result.blockingFieldKeys, []);
});
check("independent readiness still requires a subject, budget and location", () => {
  const input = { hasUsableText: true, categoryId: "", verifiedOutsideProduct: true,
    schedule: external(completed, essentials), budgetValue: essentials.budget, cityValue: essentials.city,
    rawText: completed.buyerText };
  for (const quantityValue of [undefined, "2", "2 adet"]) {
    assert.equal(computeComposerPublishReadiness({ ...input, quantityValue }).canPublish, true);
  }
  for (const missing of [{ rawText: "" }, { budgetValue: "" }, { cityValue: "" }]) {
    assert.equal(computeComposerPublishReadiness({ ...input, ...missing, quantityValue: "2 adet" }).canPublish, false);
  }
});
check("prepared product details can be skipped after required fields", () => {
  const input = { categoryId: "furniture", candidates: [], values: { furnitureType: "sofa" } };
  const first = scheduleComposerQuestions(input);
  assert.deepEqual(keys(first), ["budget", "city"]);
  assert.deepEqual(first.blockingFieldKeys, ["budget", "city"]);
  assert.equal(first.canEnterReview, false);
  const skipped: string[] = [];
  for (const expected of [["quantity", "brand", "delivery"], ["brand", "delivery", "condition"],
    ["delivery", "condition"], ["condition"]]) {
    const result = scheduleComposerQuestions({ ...input, values: { ...input.values, ...essentials }, optionalSkippedKeys: skipped });
    assert.deepEqual(keys(result), expected);
    assert.equal(result.visible[0].consumesProductTopic, expected[0] !== "quantity");
    assert.equal(result.phase, "detail");
    assert.deepEqual(result.blockingFieldKeys, []);
    assert.equal(result.canEnterReview, true);
    skipped.push(result.visible[0].fieldKey);
  }
});
check("catalog routing identity still precedes its product questions", () => {
  const input = { categoryId: "machinery", candidates: [] };
  assert.deepEqual(keys(scheduleComposerQuestions({ ...input, values: {} })), ["budget", "city"]);
  const result = scheduleComposerQuestions({ ...input, values: essentials });
  assert.deepEqual(keys(result), ["needType", "quantity", "brand"]);
  assert.equal(result.visible[0].consumesProductTopic, false);
});
console.log(JSON.stringify({ ok: true, checks: checked, inferenceCalls: 0, databaseWrites: 0 }));
