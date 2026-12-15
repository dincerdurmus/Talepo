import {conditionOptions,printDesignReadyOptions} from "@/lib/request-composer/v2/option-providers";
import {createTextOnlyState} from "@/lib/request-composer";
import {allowsBrandModel,listProfilesForCategory} from "@/lib/request-composer/v2/question-profiles";
import {buildDiscoveryProjectionFromState} from "@/lib/discovery/build-projection";
import {getCategoryById} from "@/lib/request-category-engine";
import {getTaxonomyNode} from "@/lib/taxonomy";
import {questions,neutral,validKey,type StockQuestion} from "@/lib/inventory/stock-details";
import type {ProductGuide} from "@/lib/request-composer/v2/product-guide";

const separate=new Set(["needType","productType","serviceType","applianceType","furnitureType","machineType","solutionType","brand","model","budget","city","district","location","delivery","quantity","quantityUnit","title","description","locationMode","contact","deadline","deliveryDate"]);
export function stockContext(name:string){
  const state=createTextOnlyState(name.trim()+" arıyorum");
  const projection=buildDiscoveryProjectionFromState(state);
  const a=projection.attributes;
  const categoryId=projection.categoryId??"unresolved";
  const productType=a.productType||a.solutionType||a.applianceType||a.furnitureType||a.babyProductType||a.kitchenProductType||a.machineType||a.serviceType||getTaxonomyNode(projection.primaryLeafId??"")?.canonicalName||name.trim();
  return {categoryId,productType,detected:a,needType:a.needType,categoryName:getCategoryById(categoryId)?.label??"Diğer ürünler",leaf:projection.primaryLeafId};
}
export function stockQuestions(context:ReturnType<typeof stockContext>,guide?:ProductGuide){
  const list:StockQuestion[]=[];
  function add(key:string,label:string,choices:string[]){
    if(!validKey(key)||separate.has(key)||list.some(q=>q.key===key||q.label.toLocaleLowerCase("tr-TR")===label.toLocaleLowerCase("tr-TR")))return;
    list.push({key,label,choices:choices.filter(x=>!neutral(x)&&!x.startsWith("__"))});
  }
  for(const p of listProfilesForCategory(context)){
    const choices=p.fieldKey==="designReady"?printDesignReadyOptions():p.fieldKey==="condition"&&!p.quickChoices?.length?conditionOptions().filter(x=>!x.soft):p.quickChoices;
    add(p.fieldKey,p.summaryLabel,choices?.map(x=>x.value)??[]);
  }
  const prepared=list.some(q=>!["condition","warranty","color"].includes(q.key));
  if(!prepared)for(const f of guide?.features??[])add(f.key,f.label,f.choices);
  if(!prepared&&!guide?.features.length){
    for(const key of ["material","size","capacity"])add(key,questions[key][0],[]);
  }
  if(!["services","real-estate","printing"].includes(context.categoryId)){
    for(const key of ["condition","color","warranty"])add(key,questions[key][0],questions[key].slice(1));
  }
  return {list,showBrandModel:allowsBrandModel(context.categoryId)&&!["services","real-estate"].includes(context.categoryId),guideNeeded:!prepared&&!guide,categoryId:context.categoryId};
}
