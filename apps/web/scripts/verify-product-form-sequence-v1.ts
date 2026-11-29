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
const completed: AssistantView = {
  id: "fixture", revision: 2, buyerText: "hijyenik tuvalet fırçası arıyom",
  questionsManagedByApp: false, status: "done", question: null,
  product: "hijyenik tuvalet fırçası", attributes: { "başlık türü": "silikon" },
  extraction: { request_kind: "product" }, remaining: 0, closedCount: 2,
  message: "İki ürün konusu sınırına ulaşıldı.",
  turns: [
    { question: "Fırça başlığında silikon mu, kıllı tip mi tercih edersiniz?", answer: "silikon başlı", skipped: false },
    { question: "Duvara monte edilen bir model mi, yoksa yerde duran bir model mi tercih edersiniz?", answer: "Bilmiyorum, bu konuyu geçiyorum.", skipped: true },
  ],
};
const question = { id: "head_type", text: completed.turns[0].question, reason: "Başlık tercihini belirler.", example: "Silikon başlı" };
function external(conversation: AssistantView | null, values: Record<string, string> = {}, busy = false) {
  const stage = assistantQuestionStage({ managedExternally: true, busy, conversation });
  return scheduleComposerQuestions({ categoryId: "", candidates: [], values,
    optionalProductQuestionsManagedExternally: true, productQuestionsPending: stage.pending,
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

for (const [name, conversation, busy] of [
  ["before start", null, false],
  ["first question", { ...completed, status: "ready", question, closedCount: 0, remaining: 2 }, false],
  ["second question", { ...completed, status: "ready", question, closedCount: 1, remaining: 1 }, false],
  ["working", { ...completed, status: "working" }, false],
  ["error", { ...completed, status: "error" }, false],
  ["reply being saved", completed, true],
] as const) check(`application form waits: ${name}`, () => {
  const result = external(conversation, {}, busy);
  assert.equal(result.visible.length, 0);
  assert.equal(result.canEnterReview, false);
  assert(result.blockingFieldKeys.includes("budget"));
  assert(result.blockingFieldKeys.includes("city"));
});

check("completed product stage releases quantity, then budget, then location", () => {
  const values: Record<string, string> = {};
  for (const [key, answer] of [["quantity", "2 adet"], ["budget", "500 TL"], ["city", "Ankara / Çankaya"]]) {
    const result = external(completed, values);
    assert.equal(result.visible.length, 1);
    assert.equal(result.visible[0].fieldKey, key);
    assert.equal(result.phase, "essentials");
    assert.equal(result.canEnterReview, false);
    if (key === "quantity") assert.equal(scheduledToFocusedQuestion(result.visible[0]).control.controlType, "purchase_quantity");
    values[key] = answer;
  }
  const result = external(completed, values);
  assert.equal(result.visible.length, 0);
  assert.equal(result.canEnterReview, true);
});
check("provided application values are not asked again", () => {
  assert.equal(external(completed, { quantity: "2 adet", budget: "500 TL" }).visible[0]?.fieldKey, "city");
});
check("a useful early stop can proceed without forcing two product questions", () => {
  assert.equal(external({ ...completed, closedCount: 0, remaining: 2, turns: [] }).visible[0]?.fieldKey, "quantity");
});
for (const kind of ["service", "uncertain", "unsupported"]) check(`no physical quantity obligation for ${kind}`, () => {
  assert(!external({ ...completed, extraction: { request_kind: kind } }).blockingFieldKeys.includes("quantity"));
});
check("missing product identity does not establish an outside physical product", () => {
  assert(!external({ ...completed, product: null }).blockingFieldKeys.includes("quantity"));
});
check("independent readiness keeps the outside-product quantity requirement", () => {
  const schedule = external(completed, { quantity: "2 adet", budget: "500 TL", city: "Ankara" });
  const result = computeComposerPublishReadiness({ hasUsableText: true, categoryId: "", verifiedOutsideProduct: true,
    schedule, quantityValue: "2", budgetValue: "500 TL", cityValue: "Ankara" });
  assert.equal(result.canPublish, false);
});
check("prepared product questions also precede missing application fields", () => {
  const skipped: string[] = [];
  const input = { categoryId: "furniture", candidates: [], values: { furnitureType: "sofa" } };
  for (let i = 0; i < 2; i++) {
    const result = scheduleComposerQuestions({ ...input, optionalSkippedKeys: skipped });
    assert.equal(result.visible.length, 1);
    assert.equal(result.visible[0].consumesProductTopic, true);
    assert.equal(result.phase, "detail");
    assert(result.blockingFieldKeys.includes("quantity"));
    assert(result.blockingFieldKeys.includes("budget"));
    assert(result.blockingFieldKeys.includes("city"));
    assert.equal(result.canEnterReview, false);
    skipped.push(result.visible[0].fieldKey);
  }
  assert.equal(scheduleComposerQuestions({ ...input, optionalSkippedKeys: skipped }).visible[0]?.fieldKey, "quantity");
});
check("catalog routing identity still precedes its product questions", () => {
  const result = scheduleComposerQuestions({ categoryId: "machinery", candidates: [], values: {} });
  assert.equal(result.visible[0]?.fieldKey, "needType");
});
console.log(JSON.stringify({ ok: true, checks: checked, inferenceCalls: 0, databaseWrites: 0 }));
