import assert from "node:assert/strict";
import { begin, nextTurn, saveReply, toDraft, type ChatAnswer } from "../src/lib/printing/chat";
import { planGeneralHandoff, readSelectedCategory } from "../src/lib/printing/general-handoff";
import { draftAnswersFromFields, parseRequestDraft } from "../src/lib/request-composer/request-draft";
import { syncFromBrowse } from "../src/lib/request-composer/sync";
import { isFieldValueKind } from "../src/lib/request-composer/types";

const examples = {
  technology: "iPhone 16 Pro almak istiyorum.",
  appliances: "Yeni bir buzdolabı almak istiyorum.",
  "real-estate": "Kiralık daire arıyorum.",
  services: "Ev temizliği hizmeti arıyorum.",
  automotive: "BMW 320d arıyorum.",
  furniture: "Oturma odası için koltuk takımı arıyorum.",
  health: "Tekerlekli sandalye arıyorum.",
  machinery: "CNC torna makinesi satın almak istiyorum.",
  baby: "Bebek arabası almak istiyorum.",
  "home-kitchen": "Çelik tencere seti arıyorum.",
};

for (const [categoryId, text] of Object.entries(examples)) {
  let conversation = begin(text);
  for (let i = 0; i < 20; i++) {
    const next = nextTurn(conversation);
    if (!next) break;
    assert.notEqual(next.kind, "product", text);
    const value = next.kind === "location" ? "İstanbul / Kadıköy" :
      next.kind === "budget" ? "30000" : next.choices[0] ?? "Standart ölçü";
    conversation = saveReply(conversation, next, value);
  }
  const draft = toDraft(conversation);
  assert(draft && !draft.job, text);
  const plan = planGeneralHandoff(draft);
  assert(plan, text);
  assert.equal(plan.selection, undefined);
  assert.equal(plan.state.categoryId, categoryId);
  assert.equal(plan.state.understanding.rawInput, text);
  assert.equal(plan.common.city, "İstanbul / Kadıköy");
  assert.equal(plan.common.budget, "30.000 TL");
  assert.equal(plan.realEstate?.ilce, categoryId === "real-estate" ? "Kadıköy" : undefined);
  for (const answer of draft.answers ?? []) {
    const key = answer.key;
    if (answer.value === "skip_optional") assert(plan.skipped.includes(key), key);
    else {
      assert(plan.answered.includes(key), key);
      assert.equal(plan.state.fields[key]?.provenance, "EXPLICIT_BROWSE", key);
    }
  }
}

function answer(key: string, value: string): ChatAnswer {
  return { key, value, label: key, display: value };
}
const phone = planGeneralHandoff({
  text: examples.technology, details: "", categoryId: "furniture", quantity: "2", delivery: "7",
  city: "İstanbul", district: "Zeytinburnu", budget: "open_to_offers",
  answers: [answer("warranty", "__ANY__"), answer("condition", "unknown"),
    answer("specs", "skip_optional"), answer("storageCapacity", "128 GB"), answer("storageCapacity", "256 GB")],
});
assert(phone);
assert.equal(phone.state.categoryId, "technology", "a hint cannot override the existing engine");
assert.deepEqual(phone.common, {
  quantity: "2 adet", delivery: "7 gün", city: "İstanbul / Zeytinburnu", budget: "Teklifleri görmek istiyorum",
});
assert.equal(phone.state.fields.warranty?.kind, "ANY");
assert.equal(phone.state.fields.condition?.kind, "UNKNOWN");
assert.deepEqual(phone.skipped, ["specs"]);
assert.equal(phone.state.fields.storageCapacity?.value, "256 GB");
assert.deepEqual(phone.answered.filter(k => k === "storageCapacity"), ["storageCapacity"]);
const revised = syncFromBrowse(phone.state, {key: "storageCapacity", value: "512 GB"}).state;
assert.equal(revised.fields.storageCapacity?.value, "512 GB");
assert.equal(revised.fields.city?.value, "İstanbul / Zeytinburnu");

const options = { details: "", city: "Uzaktan", answers: [answer("delivery", "skip_optional")] };
const web = planGeneralHandoff({ ...options, text: "Web sitesi yaptırmak istiyorum." });
assert.equal(web?.common.city, "Uzaktan");
assert.equal(web?.state.fields.locationMode?.value, "remote");
assert.deepEqual(web?.skipped, ["delivery"]);
assert.equal(planGeneralHandoff({ ...options, text: examples.technology })?.common.city, undefined);

for (const text of [
  "İstanbul Zeytinburnu semtinde 2+1 evime 100 metrekare için ev temizliği istiyorum.",
  "İstanbul Kadıköy’de 2+1 kiralık daire arıyorum. Bütçem 35.000 TL.",
]) {
  const edited = planGeneralHandoff({
    text, details: "", city: "Ankara", district: "Çankaya", budget: "40000", answers: [],
  });
  assert(edited);
  assert.equal(edited.state.understanding.rawInput, text);
  assert.equal(edited.common.city, "Ankara / Çankaya");
  assert.equal(edited.state.fields.city?.value, "Ankara / Çankaya");
  assert.equal(edited.common.budget, "40.000 TL");
  assert.equal(edited.state.fields.budget?.value, "40.000 TL");
  if (text.includes("kiralık")) assert.equal(edited.realEstate?.ilce, "Çankaya");
}

const flat = planGeneralHandoff({
  text: examples["real-estate"], details: "", categoryId: "real-estate", subcategorySlug: "kiralik-konut",
  categorySelected: true, city: "İstanbul", district: "Kadıköy",
  answers: [answer("roomCount", "2+1"), answer("neighborhoods", '["Caddebostan"]')],
});
assert(flat && flat.selection);
assert.deepEqual(flat.realEstate, { il: "İstanbul", ilce: "Kadıköy", mahalleler: ["Caddebostan"] });
const now = Date.now();
const saved = parseRequestDraft(JSON.stringify({
  v: 1, savedAt: now, text: examples["real-estate"], canonicalAnswers: draftAnswersFromFields(flat.state.fields),
  categoryOverride: flat.selection, chatSubcategory: flat.state.subcategorySlug,
}), now + 1);
assert(saved?.categoryOverride && "chatSubcategory" in saved && typeof saved.chatSubcategory === "string");
let restored = readSelectedCategory(saved.text, saved.categoryOverride, saved.chatSubcategory);
for (const item of saved.canonicalAnswers ?? []) {
  assert(isFieldValueKind(item.kind));
  restored = syncFromBrowse(restored, { key: item.key, value: item.value, kind: item.kind }).state;
}
assert.equal(restored.subcategorySlug, "kiralik-konut");
assert.equal(restored.fields.roomCount?.value, "2+1");
assert.equal(restored.fields.city?.value, "İstanbul / Kadıköy");
assert.equal(planGeneralHandoff(undefined), null);
console.log("General handoff passed. 10 roots, editing, explicit selection, location, remote, skip, answer modes and draft replay.");
