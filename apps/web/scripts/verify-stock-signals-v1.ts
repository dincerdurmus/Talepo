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
const buyer={...demand,publishedAt:new Date(5000),expiresAt:null,deadlineAt:null,currency:"TRY" as const,budgetMax:new Prisma.Decimal(100),
  fieldValues:[{field:{key:"quantity"},textValue:"2 adet",numberValue:null}]};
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
console.log("verify-stock-signals-v1: PASS");
