import assert from "node:assert/strict";
import { groupChatBudget } from "../src/components/request/talep/budgetTyping";
import { begin, chatReview, normalizedReply, requestFormDraft, saveReply } from "../src/lib/printing/chat";

const cases = [
  ["", ""], ["350", "350"], ["3500", "3.500"], ["3.5000", "35.000"],
  ["1250000", "1.250.000"], ["35000,", "35.000,"], ["35000,50", "35.000,50"],
  ["35 000 TL", "35.000 TL"], ["₺35000", "₺35.000"], ["35000TL", "35.000TL"],
  ["35000-42000", "35.000-42.000"], ["35000,30 – 42000 TL", "35.000,30 – 42.000 TL"],
  ["50 bin", "50 bin"], ["Teklifleri görmek istiyorum", "Teklifleri görmek istiyorum"],
  ["2026 model, 5000 km", "2026 model, 5000 km"], ["35 USD", "35 USD"],
] as const;
for (const [input, expected] of cases) {
  assert.equal(groupChatBudget(input), expected);
  assert.equal(groupChatBudget(expected), expected);
}

const initial = begin("3+1 kiralık daire arıyorum.");
const located = saveReply(initial, initial.placePrompt, "İstanbul / Bağcılar");
for (const [input, display] of [
  ["35000", "35.000 TL"], ["35000,50", "35.000,50 TL"],
  ["35000-42000 TL", "35.000-42.000 TL"], ["Teklifleri görmek istiyorum", "Teklifleri görmek istiyorum"],
] as const) {
  const typed = [...input].reduce((text, key) => groupChatBudget(text + key), "");
  const answer = normalizedReply(located.budgetPrompt, typed);
  assert.equal(answer, display);
  const { draft } = chatReview(saveReply(located, located.budgetPrompt, answer));
  assert.ok(draft);
  assert.equal(requestFormDraft(draft).budget, display);
}
console.log("Maira bütçe girişi ve önizleme geçti.");
