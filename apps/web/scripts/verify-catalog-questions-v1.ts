/** Every named product contract must expose its shared details to the stock form. */
import assert from "node:assert/strict";
import { REQUEST_CATEGORIES, resolveCategoryQuestionContract } from "../src/lib/request-category-engine";
import { stockQuestions } from "../src/server/monetization/stock-questions";
import { listProfilesForCategory } from "../src/lib/request-composer/v2/question-profiles";

let names=0, fields=0;
for(const category of REQUEST_CATEGORIES) {
  let count=0;
  for(const contract of category.questionContracts??[]) {
    for(const productType of contract.whenProductTypes??[""]) {
      const context={categoryId:category.id, productType, needType:contract.whenNeedTypes?.[0]??"",
        categoryName:category.label, detected:{}, leaf:null};
      const label=category.id+" "+productType;
      assert.ok(resolveCategoryQuestionContract(context),label);
      const stock=stockQuestions(context);
      for(const p of listProfilesForCategory(context)) {
        if(!p.contractScope) continue;
        const separate=(p.fieldKey==="brand"||p.fieldKey==="model") && stock.showBrandModel;
        assert.ok(separate || stock.list.some(q=>q.key===p.fieldKey||q.label===p.summaryLabel),label+" "+p.fieldKey);
        fields++;
      }
      names++;
      count++;
    }
  }
  assert.ok(count,category.id);
}
console.log({roots:REQUEST_CATEGORIES.length,names,fields});
