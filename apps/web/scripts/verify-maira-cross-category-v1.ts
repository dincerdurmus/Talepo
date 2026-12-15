import assert from "node:assert/strict";
import {produceRequestView, REQUEST_VIEW_CORPUS} from "./lib/request-view-v1";
import {resolveHybridQuestions} from "../src/lib/request-composer/questions";
import {scheduleComposerQuestions} from "../src/lib/request-composer/v2/focused-questions";
import {stockContext, stockQuestions} from "../src/server/monetization/stock-questions";

// Run the offline composer with no model or network. Preserve the original
// corpus, then vary quantity and wording independently of the category engine.
const cases = new Map<string,string>();
for (const name of REQUEST_VIEW_CORPUS) cases.set(name,"");
for (const [product,key] of Object.entries({
  "kraft kutu":"boxType", "karton çanta":"bagDimensions","kraft çanta":"bagDimensions",
  "karton kutu":"boxDimensions","kraft torba":"bagHandle","karton çanta baskı":"bagPrint",
  "kağıt çanta":"bagPaperWeight","sticker":"labelDimensions","branda":"largeFormatDimensions",
  "katalog":"publicationBinding","oluklu kutu":"boxDimensions","kargo kutusu":"boxDimensions",
})) {
  for (const qty of ["25","100","500","2.000","10000"]) {
    for (const text of [qty+" adet "+product, product+" "+qty+" adet",
      qty+" adet "+product+" arıyorum",qty+" adet "+product+" istiyorum"]) cases.set(text,key);
  }
}
const failures:string[]=[];
const roots=new Set<string>();
for(const [input,expected] of cases){
  const {root,state,fields,rawText,title}=produceRequestView(input);
  if(root) roots.add(root);
  const plan=scheduleComposerQuestions({rawText,categoryId:root,needType:fields.needType,fieldStates:Object.fromEntries(Object.entries(state.fields).map(([k,v])=>[k,{kind:v?.kind,value:fields[k]}])),
    values:{...fields,title,city:"İstanbul",budget:"44444 TL",...(expected?{designReady:"Tasarım hazır"}:{})},
    candidates:resolveHybridQuestions(state).candidates});
  const keys=plan.visible.map(q=>q.fieldKey);
  if(keys.length!==new Set(keys).size || keys.some(k=>!k)) failures.push(input+" duplicate "+keys);
  if(expected){
    const context=stockContext(input);
    const menu=stockQuestions(context);
    if(root!=="printing" || context.categoryId!=="printing" || menu.showBrandModel ||
      keys.some(k=>/^(brand|model|brandPreference)$/.test(k)) ||
      !menu.list.some(q=>q.key===expected) ||
      !plan.recommended.some(q=>q.fieldKey===expected))
      failures.push(input+" / "+root+" / "+context.categoryId+" / "+expected+" / "+plan.recommended.map(q=>q.fieldKey));
  }
}
console.log({cases:cases.size,roots:roots.size,failures:failures.length});
assert.ok(cases.size>=1000 && roots.size>=11);
if(failures.length) throw Error(failures.join("\n"));
