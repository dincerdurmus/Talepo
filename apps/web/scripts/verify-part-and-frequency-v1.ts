import assert from "node:assert/strict";
import { produceRequestView } from "./lib/request-view-v1";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";

for (const [rawText, expected] of [
  ["Ev temizliği arıyorum", undefined],
  ["Haftada bir ev temizliği", "Haftalık"],
  ["Ayda 1 kez ev temizliği", "Aylık"],
  ["Ev temizliği haftada iki kez", undefined],
  ["Ev temizliği haftada bir değil", undefined],
  ["Ev temizliği haftada bir veya ayda bir", undefined],
] as const) {
  const { state, fields, root } = produceRequestView(rawText);
  const plan = scheduleComposerQuestions({ categoryId: root, rawText,
    values: { ...fields, city: "İstanbul", budget: "2000" },
    candidates: resolveHybridQuestions(state).candidates });
  assert.equal(fields.homeCleaningFrequency, expected, rawText);
  assert.equal(plan.visible.some(q => q.fieldKey === "homeCleaningFrequency"), !expected, rawText);
}
for (const raw of ["Kürek sapı arıyorum", "Tırmık sapı", "Tahta balta sapı lazım"]) {
  const {state,fields} = produceRequestView(raw);
  assert.equal(state.understanding.requestSubject.kind.value, "PRODUCT", raw);
  assert.ok(!fields.brand && !fields.part && fields.productType?.includes("sapı"), raw);
}
for (const raw of ["Masa için özel bağlantı aparatı arıyorum", "Blender için bıçak bağlantı aparatı arıyorum"]) {
  const {state,fields} = produceRequestView(raw);
  assert.equal(state.understanding.requestSubject.kind.value, "PART", raw);
  assert.ok(fields.part?.includes("bağlantı aparatı"), raw);
}
assert.notEqual(produceRequestView("Kürek sapı üretim makinesi").fields.productType, "kürek sapı");
console.log("Parça ve temizlik sıklığı kontrolleri geçti.");
