/** Offline contract. Uses the real composer, inventory builder and compatibility gate. */
import assert from "node:assert/strict";
import { createTextOnlyState } from "../src/lib/request-composer";
import { buildDiscoveryProjectionFromState } from "../src/lib/discovery/build-projection";
import { buildInventoryAttributesForWrite } from "../src/server/monetization/inventory-projection";
import { stockSignal,stockQuote } from "../src/server/monetization/stock-signals";

const demand = {
  id:"req", companyId:null, createdById:"buyer", offers:[],
  discoveryProjection: JSON.parse(JSON.stringify(buildDiscoveryProjectionFromState(
    createTextOnlyState("Samsung Galaxy S24 telefon arıyorum"),
  ))),
};
const owner = {role:"OWNER", userId:"owner", user:{planTier:"PROFESSIONAL",planExpiresAt:null}} as const;
const writer = {role:"MEMBER", userId:"writer", user:{planTier:"STANDARD",planExpiresAt:null}} as const;
const addon = {id:"addon",companyId:"co",hiddenInventoryEnabled:true,hiddenInventoryExpiresAt:null,
  extraSeatsPurchased:0,extraSeatsExpiresAt:null,createdAt:new Date(),updatedAt:new Date()};
const company = {
  id:"co",planTier:"STANDARD" as const,planExpiresAt:null, members:[owner,writer],addonEntitlement:addon,
};
function stock(model="Galaxy S24", stockPreview=true) {
  const {attributes} = buildInventoryAttributesForWrite({
    name:"telefon",brand:"Samsung",model,categoryLabel:"Teknoloji",sku:"secret",quantity:5,
  });
  return {id:"item",companyId:"co",company,quantity:5,
    attributes:JSON.parse(JSON.stringify({...attributes,stockAuthor:"writer",stockPreview}))};
}

const item = stock();
assert.deepEqual(stockSignal(demand,item),{seller:"writer",label:"Samsung Galaxy S24 Cep Telefonu"});
assert.deepEqual(stockSignal(demand,stock(undefined,false)),{seller:"writer",label:null});
assert.equal(stockSignal(demand,stock("Galaxy A50")),null);
assert.equal(stockSignal(demand,{...item,quantity:0}),null);
assert.equal(stockSignal({...demand,companyId:"co"},item),null);
assert.equal(stockSignal({...demand,createdById:"owner"},item),null);
assert.equal(stockSignal({...demand,offers:[{companyId:"co"}]},item),null);
assert.equal(stockSignal({...demand,discoveryProjection:null},item),null);
assert.equal(stockSignal(demand,{...item,company:{...company,addonEntitlement:null}}),null);
assert.equal(stockSignal(demand,{...item,company:{...company,addonEntitlement:{
  ...addon,hiddenInventoryExpiresAt:new Date(0),
}}}),null);
assert.equal(stockSignal(demand,{...item,company:{...company,members:[writer]}}),null);
assert.equal(stockSignal(demand,{...item,company:{...company,members:[owner,{...writer,role:"VIEWER"}]}})?.seller,"owner");
for (const [name,categoryLabel] of [["ofis sandalyesi","Mobilya"],["buzdolabı","Beyaz Eşya"]]) {
  const leaf = buildDiscoveryProjectionFromState(createTextOnlyState(name+" arıyorum")).primaryLeafId;
  assert.ok(leaf);
  assert.equal(buildInventoryAttributesForWrite({name,categoryLabel}).projection.primaryLeafId,leaf);
}

import {Prisma} from "../src/generated/prisma/client";
import {stockReceipt} from "../src/server/billing/stock-access";
const authorized={...item,unit:"adet",attributes:{...item.attributes,autoTerms:{author:"writer",since:10000,cents:5500,days:3}}};
const buyer={...demand,title:"Telefon",rawInput:null,category:{slug:"technology"},publishedAt:new Date(5000),expiresAt:null,deadlineAt:null,currency:"TRY" as const,budgetMax:new Prisma.Decimal(100),
  fieldValues:[{jsonValue:null,field:{key:"quantity"},textValue:"2 adet",numberValue:null}]};
assert.equal(stockQuote(buyer,{...item,unit:"adet"}),null);
assert.equal(stockQuote(buyer,authorized)?.total,11000);
assert.equal(stockQuote(buyer,authorized)?.near,true);
assert.equal(stockQuote({...buyer,budgetMax:new Prisma.Decimal(110)},authorized)?.near,false);
assert.equal(stockQuote({...buyer,budgetMax:new Prisma.Decimal("99.99")},authorized),null);
assert.equal(stockQuote({...buyer,budgetMax:null},authorized),null);
assert.equal(stockQuote({...buyer,fieldValues:[]},authorized),null);
assert.equal(stockQuote(buyer,{...authorized,quantity:1}),null);
assert.equal(stockQuote(buyer,{...authorized,unit:"kg"}),null);
assert.equal(stockQuote(buyer,{...authorized,company:{...company,members:[owner]}}),null);
const receipt=stockReceipt("alice","r1");
assert.notEqual(receipt.providerEventId,stockReceipt("bob","r1").providerEventId);
assert.notEqual(receipt.providerEventId,stockReceipt("alice","r2").providerEventId);
import {detailFit,releaseTime} from "../src/lib/inventory/stock-details";
assert.equal(releaseTime(5000,10000),86410000);
assert.equal(releaseTime(10000,5000),86410000);
assert.equal(stockQuote(buyer,authorized)?.freeAt,86410000);
assert.equal(detailFit({color:"Siyah"},{},true,true)?.percent,80);
assert.equal(detailFit({storage:"256 GB"},{storage:"256GB"},true,true)?.percent,100);
assert.equal(detailFit({color:"Siyah"},{color:"Beyaz"},true,true),null);
assert.equal(detailFit({color:"Fark etmez"},{color:"Beyaz"},true,true)?.percent,100);
import {REQUEST_CATEGORIES} from "../src/lib/request-category-engine";
import {stockContext,stockQuestions} from "../src/server/monetization/stock-questions";
import {listProfilesForCategory} from "../src/lib/request-composer/v2/question-profiles";
const seen=new Set<string>();
for(const name of ["telefon","biberon","ofis sandalyesi","buzdolabı","blender","kartvizit","koltuk yıkama","otomobil","satılık daire","tekerlekli sandalye","CNC torna","seramik çamur tornası","zorbik lümen tüpü","tencere","oyun bilgisayarı"]){
  const context=stockContext(name);
  const menu=stockQuestions(context);
  assert.ok(menu.list.length,name);
  for(const profile of listProfilesForCategory(context)){
    if(profile.productGuide||profile.contractScope?.whenProductTypes?.length){
      assert.ok(menu.list.some(q=>q.key===profile.fieldKey||q.label===profile.summaryLabel)||["brand","model","needType","quantity","delivery","city","budget","productType"].includes(profile.fieldKey),name+" "+profile.fieldKey);
    }
  }
  const rawInput=name+" arıyorum";
  const discoveryProjection=JSON.parse(JSON.stringify(buildDiscoveryProjectionFromState(createTextOnlyState(rawInput))));
  const common={...buyer,rawInput,discoveryProjection};
  const attributes=buildInventoryAttributesForWrite({name,quantity:5}).attributes;
  const sample={...authorized,attributes:{...attributes,stockAuthor:"writer",stockPreview:true,stockDetails:{color:"Siyah"},autoTerms:{...authorized.attributes.autoTerms,singleScope:true}}};
  const whole=["services","automotive","real-estate"].includes(context.categoryId);
  const input=whole?{...common,fieldValues:[]}:common;
  assert.ok(stockQuote(input,sample),name);
  if(whole)assert.equal(stockQuote(input,{...sample,attributes:{...sample.attributes,autoTerms:authorized.attributes.autoTerms}}),null);
  if(!discoveryProjection.primaryLeafId)assert.equal(stockQuote({...input,rawInput:"tamamen farklı ürün"},sample),null);
  seen.add(context.categoryId);
}
assert.deepEqual([...seen].sort(),[...REQUEST_CATEGORIES.map(c=>c.id),"unresolved"].sort());
for(const text of ["renk farketmez","renk fark etmez","renk önemli değil","siyah","beyaz"]){
  const state=createTextOnlyState("Samsung Galaxy S24 "+text+" telefon arıyorum");
  const discoveryProjection=JSON.parse(JSON.stringify(buildDiscoveryProjectionFromState(state)));
  const result=stockQuote({...buyer,discoveryProjection},{...authorized,attributes:{...authorized.attributes,stockDetails:{color:"Siyah"}}});
  if(text==="beyaz")assert.equal(result,null);
  else {assert.equal(result?.fit.percent,100);assert.equal(result?.fit.verified.length,text==="siyah"?5:4)}
}
console.log("PASS root coverage, outside and color preference",seen.size);
const other=stockContext("zorbik lümen tüpü");
const guide={features:[{key:"pg_cap",label:"Çap",prompt:"Çapı kaç cm?",choices:["10 cm","20 cm"]}],intents:[],brands:[]};
assert.ok(stockQuestions(other,guide).list.some(x=>x.key==="pg_cap"));
assert.ok(!stockQuestions(stockContext("telefon"),guide).list.some(x=>x.key==="pg_cap"));
assert.equal(detailFit({pg_cap:"Farketmez"},{pg_cap:"10 cm"},false,false)?.percent,100);
assert.equal(detailFit({pg_cap:"20 cm"},{pg_cap:"10 cm"},false,false),null);
console.log("verify-stock-signals-v1: PASS");
