import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { compareFacts, compareWith, parseComparison, ownedComparisonWhere } from "../src/server/maira-advisor/offer-compare";

const now = new Date();
const body = {id:randomUUID(),requestId:"req-1",offerIds:["bid-B","bid-A"],maxCost:10};
const a = parseComparison(body,"user1");
assert(a);
assert.equal(a.reservation,parseComparison(body,"user1")?.reservation);
assert.notEqual(a.reservation,parseComparison(body,"user2")?.reservation);
assert.equal(ownedComparisonWhere("buyer","req",now).createdById,"buyer");
for(const patch of [{maxCost:null},{maxCost:0},{offerIds:[]},{offerIds:["a","a"]},{offerIds:["a","b","c","d","e"]},{id:"x"},{offerIds:["a",null]}]) {
  assert.equal(parseComparison({...body,...patch},"user1"),null);
}
const offer=(id:string,amount:number)=>({
  id, amount, currency:"TRY",deliveryDays:amount===500?5:7,validUntil:null,status:"SUBMITTED",isModerationHidden:false,
  negotiations:[],priceObservations:[{metadata:{offerCostV1:{currency:"TRY",basis:"TOTAL",amountCents:amount*100,quantity:1,
    unit:"adet",scope:"FULL",vat:"INCLUDED",vatRateBps:null,shipping:"INCLUDED",shippingCents:null},hidden:"private"}}],
  description:"private offer",contact:"private",
});
const first=offer("bid-A",500), second=offer("bid-B",700);
const data=compareFacts(body.offerIds,[first,second],"1 adet",false,now)!;
assert.equal(data.warning,null);
assert.equal(data.facts[1].label,"B");
assert.equal(data.facts[1].bestTotal,true);
for (const patch of [{status:"WITHDRAWN"},{isModerationHidden:true},{validUntil:now},{currency:"EUR"},{id:"bad"}]) {
  assert.equal(compareFacts(body.offerIds,[{...first,...patch},second],null,false,now),null);
}
const unclear=compareFacts(body.offerIds,[{...first,negotiations:[{status:"PENDING"}]},second],null,true,now)!;
assert(unclear.warning);
assert(unclear.facts.every(f=>!f.bestTotal));
assert(!unclear.facts[1].vatKnown);
assert.equal(unclear.time,"Dönüş süresi");
const config={enabled:true,apiKey:"fixture-example"};
let count=0;
function mock(summary:string):typeof fetch {
  return async (_url,init)=>{
    count++;
    const req = JSON.parse(String(init?.body));
    assert.equal(req.model,"gpt-6.1-terra");
    assert.equal(req.max_completion_tokens,800);
    assert.equal(req.response_format.json_schema.name,"talepo_offer_compare");
    assert.doesNotMatch(req.messages[1].content,/private|bid-|500|700/);
    const report={summary,risks:["Teslimat kapsamını teyit edin."],question:"Nakliye bedeli dâhil mi?"};
    return Response.json({choices:[{message:{content:JSON.stringify(report)}}]});
  };
}
async function run(){
  const output=await compareWith(config,data,mock("Teslim sürelerini karşılaştırın."));
  assert.match(output.summary,/B teklifinde/);
  assert.equal(count,1);
  const four=compareFacts(["a","b","c","d"],["a","b","c","d"].map(id=>offer(id,500)),null,false,now)!;
  assert((await compareWith(config,four,mock("Teslimatı teyit edin."))).summary.includes("A, B, C, D"));
  const warn=await compareWith(config,unclear,mock("Kapsamı teyit edin."));
  assert.doesNotMatch(warn.summary,/en düşük/);
  assert(warn.risks.some(t=>t.includes("B için KDV")));
  await assert.rejects(compareWith(config,data,mock("Toplam 500 TL.")),/invalid/);
  await assert.rejects(compareWith(config,data,mock("https://example.com")),/invalid/);
  console.log("PASS buyer scope, consent and idempotency, currency, order, deadline, terms, provider privacy and price guards.");
}
void run().catch(e=>{console.error(e);process.exitCode=1});
