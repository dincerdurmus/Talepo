import { simulateMairaPurchase } from "@/server/billing/maira-pack";
// Run with an isolated local Postgres schema, no provider credentials required.
// NODE_PATH=node_modules/next/dist/compiled node --conditions=react-server --import tsx scripts/verify-maira-wallet-db.ts
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {mairaBalance, MairaCreditError, withMairaCredits} from "@/server/ai/maira-credits";

async function test() {
  const url = new URL(process.env.DIRECT_URL!);
  assert(["localhost","127.0.0.1"].includes(url.hostname) && url.pathname === "/maira");
  const userId = randomUUID();
  const spendDraftCredit = () => withMairaCredits(userId, "offer_draft", async () => "ok");
  const update = (data: {planTier:"STANDARD"|"PROFESSIONAL";planExpiresAt?:Date}) =>
    prisma.user.update({where:{id:userId},data});
  await prisma.user.create({data:{id:userId,membershipNumber:userId,bonusOfferCredits:700}});
  try {
    assert.equal((await mairaBalance(userId)).extra,0);
    await assert.rejects(withMairaCredits(userId,"offer_draft",async()=>{throw Error("provider")}),/provider/);
    await withMairaCredits(userId,"request",async()=>false,v=>v);
    assert.equal((await mairaBalance(userId)).trials.request,2);
    const denyImage = async () => {
      const balance = await mairaBalance(userId);
      assert.equal(balance.trials.illustration, 0);
      let called = false;
      await assert.rejects(withMairaCredits(userId, "illustration", async () => { called = true; }), /Profesyonel/);
      assert.equal(called, false);
      assert.deepEqual(await mairaBalance(userId), balance);
    };
    await denyImage();
    const results=await Promise.allSettled(Array.from({length:8},spendDraftCredit));
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    for(const result of results) if(result.status==="rejected") assert(result.reason instanceof MairaCreditError);
    const attempt = randomUUID();
    process.env.ALLOW_MOCK_BILLING = "false";
    await assert.rejects(simulateMairaPurchase(userId,"maira_400",attempt), /disabled/);
    process.env.ALLOW_MOCK_BILLING = "true";
    process.env.TALEPO_PAYMENT_PROVIDER = "mock";
    await assert.rejects(simulateMairaPurchase(userId,"invalid",attempt), /invalid/);
    await Promise.all([1,2].map(()=>simulateMairaPurchase(userId,"maira_400",attempt)));
    assert.equal((await mairaBalance(userId)).extra,400);
    await denyImage();
    // Both standard trials must win over an existing credit balance. A stale
    // free consent in a third tab cannot spend credits once the trials run out.
    const consult = (maxCost: number) => withMairaCredits(userId, "request", async () => true, v => v, maxCost);
    for (let n = 0; n < 2; n++) {
      const free = await consult(0);
      assert.equal(free.trial, true);
      assert.equal(free.remaining, 400);
    }
    await assert.rejects(consult(0), MairaCreditError);
    await assert.rejects(consult(5), MairaCreditError);
    assert.equal((await mairaBalance(userId)).extra,400);
    // No Request has been created. The wallet charges once at consultation,
    // irrespective of whether the buyer uses the suggestion or leaves.
    const sessionId = randomUUID();
    const start = () => withMairaCredits(userId, "request", async () => {
      assert.equal((await mairaBalance(userId)).extra,382);
      return true;
    }, value => value, 18, sessionId);
    assert.equal((await start()).remaining,382);
    assert.equal(await prisma.request.count({where:{createdById:userId}}),0);
    assert.equal((await prisma.aiUsage.findUniqueOrThrow({where:{id:sessionId}})).feature,"maira:used:request:0:18");
    await assert.rejects(start(),MairaCreditError);
    await assert.rejects(withMairaCredits(userId,"request",async()=>{throw Error("provider")},undefined,18),/provider/);
    assert.equal((await mairaBalance(userId)).extra,382);
    assert.equal((await prisma.user.findUniqueOrThrow({where:{id:userId}})).bonusOfferCredits,700);
    await update({planTier:"PROFESSIONAL"});
    assert.equal((await mairaBalance(userId)).monthly,1800);
    assert.equal((await consult(18)).remaining,1782 + 382);
    assert.equal((await mairaBalance(userId)).monthly,1782);
    const previous=new Date("2020-01-01T00:00Z");
    await prisma.aiUsage.createMany({data:[
      {userId,id:randomUUID(),feature:"maira:used:request:5:0",createdAt:previous},
      {userId,id:randomUUID(),feature:"maira:hold:illustration:33:0",createdAt:previous},
      {userId,id:randomUUID(),feature:"illustration:"+randomUUID()},
      {userId,id:randomUUID(),feature:"maira:used:request:1779:0"},
    ]});
    assert.equal((await mairaBalance(userId)).monthly,3);
    await prisma.creditLedgerEntry.create({data:{subjectType:"USER",subjectId:userId,entryType:"REFUND",credits:-400,packId:"maira_400"}});
    await assert.rejects(withMairaCredits(userId,"illustration",async()=>1),MairaCreditError);
    await simulateMairaPurchase(userId,"maira_400",randomUUID());
    const grants={subjectType:"USER" as const,subjectId:userId,entryType:"PURCHASE" as const,credits:400};
    await prisma.creditLedgerEntry.createMany({data:[{...grants,packId:"offer"}]});
    const result=await withMairaCredits(userId,"illustration",async()=>123);
    assert.equal(result.value,123);
    assert.equal(result.remaining,352);
    assert.equal((await mairaBalance(userId)).monthly,0);
    await update({planTier:"PROFESSIONAL",planExpiresAt:previous});
    assert.equal((await mairaBalance(userId)).professional,false);
    await denyImage();
    assert.equal((await spendDraftCredit()).remaining,349);
    assert.equal((await mairaBalance(userId)).extra,349);
    const compareId = randomUUID();
    const compare = (limit: number) => withMairaCredits(userId, "offer_compare", async () => true, v => v, limit, compareId);
    assert.equal((await mairaBalance(userId)).trials.offer_compare, 0);
    await assert.rejects(compare(0), MairaCreditError);
    assert.equal((await compare(10)).remaining, 339);
    await assert.rejects(compare(10), MairaCreditError);
    assert.equal((await mairaBalance(userId)).extra, 339);
    console.log("PASS 18-credit consultation, 10-credit comparison, duplicate prevention, stale consent, trial concurrency, failures, monthly rollover, holds, balance split, expiry, offer isolation");
  }finally{
    await prisma.aiUsage.deleteMany({where:{userId}});
    await prisma.creditLedgerEntry.deleteMany({where:{subjectId:userId}});
    await prisma.user.delete({where:{id:userId}});
  }
}
test().finally(()=>prisma.$disconnect());
