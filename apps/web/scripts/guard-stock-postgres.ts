// Only for the disposable PostgreSQL service in the QA workflow.
import {changeContentVisibility, canInspectCommerce} from "../src/server/admin/content-visibility";
import {mock} from "node:test";
import nextHeaders from "next/headers";
import assert from "node:assert/strict";
import {prisma as db} from "../src/lib/prisma";
import {createTextOnlyState} from "../src/lib/request-composer";
import {buildDiscoveryProjectionFromState} from "../src/lib/discovery/build-projection";
import {buildInventoryAttributesForWrite} from "../src/server/monetization/inventory-projection";
import {stockSummary,onPublishedDemand,onStockSaved,openStockOffers,deliverDueStock,deliverStockPage} from "../src/server/monetization/stock-signals";
import { preferenceKey } from "../src/server/company/matching-preferences";
import {hasStockAccess} from "../src/server/billing/stock-access";
import {registerUserWithPassword} from "../src/server/auth/register-user";
import {issuePasswordResetToken,completePasswordReset} from "../src/server/auth/password-reset";
import {verifyPassword} from "../src/lib/auth/password";
import {proposeOfferNegotiation,acceptPendingNegotiation} from "../src/server/offer/offer-negotiation-service";
import {sendMessage} from "../src/server/message/send-message";
import {GET} from "../src/app/api/cron/stock-release/route";

async function main(){
  assert.equal(process.env.NODE_ENV,"test");
  const url=new URL(process.env.DIRECT_URL!);
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.pathname,"/talepo_guard_test");
  assert.equal(url.search,"");
  assert.equal(process.env.DATABASE_URL,process.env.DIRECT_URL);
  assert.equal(await db.user.count(),0,"Requires an empty disposable database");
  Object.assign(process.env,{TALEPO_STOCK_TEST:"true",ALLOW_MOCK_BILLING:"true",
    TALEPO_PAYMENT_PROVIDER:"mock",CRON_SECRET:"local-stock-guard",EMAIL_PROVIDER:"none"});
  const day=86400000;
  const now=Date.now();
  // db push omits the registration sequence from 20260810160000_user_membership_number.
  await db.$executeRaw`CREATE SEQUENCE IF NOT EXISTS "User_membershipNumber_seq" START WITH 100001`;
  const password="QA-Old-"+crypto.randomUUID();
  const account={name:"QA Test",email:"qa@example.invalid",password,confirmPassword:password};
  const user=await registerUserWithPassword(account);
  await assert.rejects(registerUserWithPassword({...account,email:"QA@example.invalid"}));
  const where={id:user.id};
  const passwordHash=(await db.user.findUniqueOrThrow({where})).passwordHash!;
  const token=issuePasswordResetToken({userId:user.id,passwordHash});
  assert.ok(token);
  const newPassword="QA-New-"+crypto.randomUUID();
  const reset={token,newPassword,confirmPassword:newPassword};
  await assert.rejects(completePasswordReset({...reset,token:issuePasswordResetToken({userId:user.id,passwordHash,now:now-day})!}));
  await completePasswordReset(reset);
  await assert.rejects(completePasswordReset(reset));
  const hash=(await db.user.findUniqueOrThrow({where})).passwordHash!;
  assert.ok(verifyPassword(newPassword,hash) && !verifyPassword(password,hash));
  console.log("PASS register and single-use password reset");
  const photo="data:image/webp;base64,UklGRg==";
  const title="Samsung Galaxy S24 telefon arıyorum";
  const projection=JSON.parse(JSON.stringify(buildDiscoveryProjectionFromState(createTextOnlyState(title))));
  for(const id of ["buyer","seller","other"]) await db.user.create({data:{
    id,membershipNumber:"qa-"+id,planTier:id==="seller"?"PROFESSIONAL":"STANDARD"}});
  await db.company.create({data:{id:"co",name:"QA",slug:"qa",status:"ACTIVE",createdById:"seller",
    members:{create:{userId:"seller",role:"OWNER",status:"ACTIVE"}},
    addonEntitlement:{create:{hiddenInventoryEnabled:true}}}});
  await db.category.create({data:{id:"cat",name:"Teknoloji",slug:"technology"}});
  await db.requestForm.create({data:{id:"form",categoryId:"cat",name:"QA",
    fields:{create:{id:"qty",key:"quantity",label:"Adet",type:"SHORT_TEXT"}}}});
  async function demand(id:string,published:number){
    await db.request.create({data:{id,title,description:title,categoryId:"cat",createdById:"buyer",
      publishedAt:new Date(published),expiresAt:new Date(now+3*day),budgetMax:100,currency:"TRY",
      discoveryProjection:projection,status:"PUBLISHED",formId:"form",
      fieldValues:{create:{fieldId:"qty",textValue:"2 adet"}}}});
  }
  const attrs=buildInventoryAttributesForWrite({name:"telefon",brand:"Samsung",model:"Galaxy S24",quantity:5}).attributes;
  const item={companyId:"co",name:"telefon",quantity:5,unit:"adet",isActive:true,
    attributes:JSON.parse(JSON.stringify({...attrs,stockAuthor:"seller",stockPreview:true,stockPhoto:photo,
      autoTerms:{author:"seller",since:now-2*day,cents:5500,days:3}}))};
  await demand("early",now);
  assert.equal(await onPublishedDemand("early"),false);
  assert.equal(await stockSummary("early","buyer"),null);
  assert.equal(await db.notification.count(),0);
  await db.companyInventoryItem.create({data:{id:"item",...item}});
  await onStockSaved("co",["item"]);
  assert.equal(await db.notification.count(),2);
  await Promise.all([onPublishedDemand("early"),onStockSaved("co",["item"])]);
  assert.equal(await db.notification.count(),2);
  const notice=await db.notification.findFirstOrThrow({where:{userId:"buyer"}});
  assert.equal(notice.companyId,null);
  assert.doesNotMatch(JSON.stringify(notice),/seller|Samsung|Galaxy|base64|5500/);
  await db.companyInventoryItem.create({data:{id:"second",...item}});
  assert.equal(await stockSummary("early","other"),null);
  const summary=await stockSummary("early","buyer");
  assert.ok(summary);
  assert.deepEqual(Object.keys(summary).sort(),["enabled","freeAt","freeCount","matched","missing","near","paid","percent","within"]);
  for(const v of Object.values(summary)) assert.ok(typeof v==="boolean" || Number.isFinite(v));
  assert.equal(summary.near,1);
  assert.equal(summary.freeAt,now+day);
  assert.equal(await openStockOffers("early","other","instant"),0);
  assert.equal(await openStockOffers("early","buyer"),0);
  assert.equal(await db.billingEvent.count(),0);
  assert.equal(await db.offerMedia.count(),0);
  async function verify(id:string){
    const rows=await db.offer.findMany({where:{requestId:id}});
    assert.equal(rows.length,1,id);
    const offerId=rows[0].id;
    assert.equal(Number(rows[0].amount),110);
    assert.equal(rows[0].submittedById,"seller");
    assert.equal(await db.offerMedia.count({where:{offerId,storageKey:photo}}),1);
    for(const userId of ["buyer","seller"]) assert.equal(await db.notification.count({where:{offerId,userId}}),1);
  }
  const results=await Promise.all([0,1].map(()=>openStockOffers("early","buyer","instant")));
  assert.equal(results[0]+results[1],1);
  await verify("early");
  await demand("due",now-day-1000);
  assert.equal(await hasStockAccess("buyer","early"),true);
  assert.equal(await hasStockAccess("buyer","due"),false);
  assert.equal(await hasStockAccess("other","early"),false);
  const cron="http://localhost/api/cron/stock-release";
  assert.equal((await GET(new Request(cron))).status,401);
  assert.equal(await db.offer.count(),1);
  await Promise.all([deliverDueStock(),openStockOffers("due","buyer")]);
  await verify("due");
  const resp=await GET(new Request(cron,{headers:{authorization:"Bearer local-stock-guard"}}));
  assert.equal(resp.status,200);
  assert.equal((await resp.json()).sent,0);
  assert.equal(await db.billingEvent.count(),1);
  const event=await db.billingEvent.findFirstOrThrow();
  assert.deepEqual(event.safeMetadata,{requestId:"early",amountMinor:4900,currency:"TRY",simulation:true});
  const {id:offerId}=await db.offer.findFirstOrThrow({where:{requestId:"early"}});
  // Simulate only the Next cookie jar, leaving membership and role checks intact.
  let workspace="";
  mock.method(nextHeaders,"cookies",async()=>({get:(key:string)=>
    key==="talepo_company_id" && workspace ? {value:workspace} : undefined}));
  await assert.rejects(proposeOfferNegotiation("other",offerId,95),/Firma üyeliğiniz aktif değil/);
  workspace="co";
  await assert.rejects(proposeOfferNegotiation("seller",offerId,95),/İlk karşı teklifi/);
  workspace="";
  await proposeOfferNegotiation("buyer",offerId,95);
  await assert.rejects(acceptPendingNegotiation("buyer",offerId),/Sıra karşı tarafta/);
  workspace="co";
  const result=await acceptPendingNegotiation("seller",offerId);
  assert.ok(result.conversationId);
  assert.equal(await db.conversation.count({where:{offerId}}),1);
  await sendMessage("seller",result.conversationId,"Teslimat saatini belirleyelim.");
  workspace="";
  await sendMessage("buyer",result.conversationId,"Yarın öğleden sonra uygundur.");
  await assert.rejects(sendMessage("other",result.conversationId,"Merhaba"),/erişiminiz yok/);
  assert.equal(await db.message.count({where:{conversationId:result.conversationId,type:"TEXT"}}),2);
  console.log("PASS negotiation, unique conversation and participant-only messages");
  await demand("empty",now-day-1000);
  await db.companyInventoryItem.updateMany({where:{companyId:"co"},data:{quantity:0}});
  assert.equal((await deliverDueStock()).sent,0);
  assert.equal(await stockSummary("empty","buyer"),null);
  assert.equal(await db.offer.count(),2);
  for (const role of ["USER","SUPPORT","MODERATOR","ANALYST"] as const) assert.equal(canInspectCommerce(role),false);
  const actor={id:"other",platformRole:"ADMIN" as const};
  const sample=await db.offer.findFirstOrThrow({where:{requestId:"early"}});
  const reason="İzole görünürlük kontrolü";
  assert.equal(await changeContentVisibility({...actor,platformRole:"SUPPORT"},"early",sample.id,true,reason),false);
  assert.equal(await changeContentVisibility(actor,"due",sample.id,true,reason),false);
  assert.equal(await changeContentVisibility(actor,"early",null,true,"  "),false);
  for (const target of [null,sample.id]) {
    assert(await changeContentVisibility(actor,"early",target,true,reason));
    assert.equal(await changeContentVisibility(actor,"early",target,true,reason),false);
    assert(await changeContentVisibility(actor,"early",target,false,reason));
  }
  const after=await db.offer.findUniqueOrThrow({where:{id:sample.id}});
  assert.equal(after.status,sample.status);
  assert.equal(after.description,sample.description);
  assert.equal(after.isModerationHidden,false);
  assert.equal(await db.adminAuditLog.count({where:{actorId:actor.id,reason}}),4);
  await db.request.update({where:{id:"empty"},data:{status:"PENDING_REVIEW"}});
  assert.equal(await changeContentVisibility(actor,"empty",null,true,reason),false);
  console.log("PASS admin access, ownership, hide/restore, audit and review hold");
  await demand("scheduled",now-day-1000);
  await demand("fresh",now);
  await demand("declined",now-day-1000);
  const match = await db.requestMatch.create({data:{companyId:"co",requestId:"declined"}});
  await db.idempotencyRecord.create({data:{id:"decline-"+match.id,userId:"seller",scope:"request.decline",
    key:"CAPACITY:"+match.id,resourceId:"declined"}});
  await db.companyInventoryItem.updateMany({where:{companyId:"co"},data:{quantity:5,
    attributes:{...item.attributes,autoTerms:{...item.attributes.autoTerms,since:now}}}});
  assert.equal((await deliverStockPage()).sent,0);
  await db.companyInventoryItem.updateMany({where:{companyId:"co"},data:{attributes:item.attributes}});
  assert.equal(await stockSummary("declined","buyer"),null);
  const prefId = preferenceKey("co","cat");
  await db.idempotencyRecord.create({data:{id:prefId,userId:"seller",scope:"company.matching-preference",
    key:"stock-test",resourceId:JSON.stringify({minUnits:3,cities:[],specialties:[],paused:false})}});
  assert.equal((await deliverStockPage()).sent,0);
  assert.equal(await stockSummary("scheduled","buyer"),null);
  await db.idempotencyRecord.delete({where:{id:prefId}});
  const pages = await Promise.all([deliverStockPage(),deliverStockPage()]);
  assert.equal(pages.reduce((n,p)=>n+p.sent,0),1);
  assert(pages.every(p=>!p.failed && !p.nextCursor));
  await verify("scheduled");
  assert.equal((await deliverStockPage()).sent,0);
  assert.equal(await db.offer.count({where:{requestId:{in:["empty","declined","fresh"]}}}),0);
  assert.equal(await db.billingEvent.count(),1);
  console.log("PASS unattended stock release, both clocks, decline, review hold and duplicate workers");
  console.log("PASS stock lock, notices, simulated checkout, free delivery, retries and races");
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{mock.restoreAll();return db.$disconnect()});
