import assert from "node:assert/strict";
import { syncFromText } from "../src/lib/request-composer/sync";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import { listProfilesForCategory } from "../src/lib/request-composer/v2/question-profiles";
import { stockContext, stockQuestions } from "../src/server/monetization/stock-questions";

const phone = stockContext("cep telefonu");
const phoneCandidates = resolveHybridQuestions(syncFromText(null, "cep telefonu").state).candidates;
const brand = phoneCandidates.find(q => q.fieldKey === "brand");
assert.ok(brand);
assert.ok(listProfilesForCategory(phone).some(q => q.fieldKey === "brand"));
assert.equal(stockQuestions(phone).showBrandModel, true);

for (const title of ["10.000 adet kraft kutu", "kraft kutu", "karton kutu", "kartvizit"]) {
  const { state } = syncFromText(null, title);
  const context = stockContext(title);
  assert.equal(context.categoryId, "printing", title);
  const menu = stockQuestions(context);
  assert.equal(menu.showBrandModel, false);
  assert.ok(!menu.list.some(q => /marka|model/iu.test(q.label)));
  const profiles = listProfilesForCategory(context);
  assert.ok(!profiles.some(q => q.fieldKey === "brand"));
  if (title.includes("kraft")) {
    for (const key of ["dimensions", "designReady", "material"]) {
      assert.ok(profiles.some(q => q.fieldKey === key) && menu.list.some(q => q.key === key), key);
    }
  }
  const candidates = resolveHybridQuestions(state).candidates;
  for (const pool of [candidates, [...candidates, brand]]) {
    const result = scheduleComposerQuestions({
      categoryId: "printing", needType: context.needType, rawText: title, candidates: pool,
      values: { title, city: "Türkiye geneli", budget: "44444 TL", quantity: "10000",
        productType: context.productType, designReady: "Tasarım hazır", material: "Kraft" },
    });
    assert.ok(!result.visible.some(q => /^(brand|brandPreference|model)$/.test(q.fieldKey)), title);
    if (title.includes("kraft")) assert.ok(result.visible.some(q => q.fieldKey === "dimensions"), title);
  }
}
console.log("verify-printing-questions-v1: PASS");
