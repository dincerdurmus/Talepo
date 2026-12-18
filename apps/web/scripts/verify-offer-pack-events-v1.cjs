// node scripts/verify-offer-pack-events-v1.cjs
// Optional concurrent Postgres verification: node --import tsx scripts/verify-offer-pack-events-v1.cjs --db
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

const userId = randomUUID();
const companyId = randomUUID();
const subject = { type: "USER", id: userId };
const company = { type: "COMPANY", id: companyId };
const purchase = {
  provider: "mock", providerEventId: randomUUID(), eventType: "CREDIT_PURCHASED",
  subject, creditPackId: "PACK_5", credits: 5, occurredAt: new Date(), providerVersion: Date.now(),
};
const refund = { ...purchase, eventType: "CREDIT_REFUNDED", providerEventId: randomUUID() };

function bind(prisma) {
  const load = createLoader({
    "@/lib/prisma": { prisma },
    "@/server/membership/professional-activated": {},
    "./stock-access": {},
  });
  return load("src/server/billing/apply-billing-event.ts").applyCanonicalBillingEvent;
}

async function guardChecks(apply) {
  for (const change of [
    { creditPackId: "maira_400", credits: 400 }, { creditPackId: "__proto__" },
    { creditPackId: undefined }, { credits: 4 }, { credits: -5 }, { providerEventId: "" },
    { creditPackId: "maira_400", credits: 400, eventType: "CREDIT_REFUNDED" },
  ]) {
    await assert.rejects(apply({ ...purchase, ...change }), { code: "INVALID_WEBHOOK" });
  }
  assert.equal((await apply({ ...purchase, eventType: "PAYMENT_FAILED", safeMetadata: { kind: "crd" } })).outcome, "ignored");
}

async function stubChecks() {
  let state = { balance: 0, claims: [], entries: [] };
  let fail = true;
  const apply = bind({
    async $transaction(work) {
      const local = structuredClone(state);
      const result = await work({
        billingEvent: {
          createMany: async ({ data: [row], skipDuplicates }) => {
            assert.equal(skipDuplicates, true);
            if (local.claims.some(item => item.providerEventId === row.providerEventId)) return { count: 0 };
            local.claims.push(row);
            return { count: 1 };
          },
          findUniqueOrThrow: async ({ where }) =>
            local.claims.find(item => item.providerEventId === where.provider_providerEventId.providerEventId),
        },
        creditLedgerEntry: { create: async ({ data }) => local.entries.push(data) },
        user: {
          async update({ data }) {
            local.balance += data.bonusOfferCredits.increment;
            if (fail) throw Error("interrupted");
          },
          async updateMany({ where, data }) {
            if (local.balance < where.bonusOfferCredits.gte) return { count: 0 };
            local.balance -= data.bonusOfferCredits.decrement;
            return { count: 1 };
          },
        },
      });
      state = local;
      return result;
    },
  });
  await guardChecks(apply);
  await assert.rejects(apply(purchase), /interrupted/);
  await assert.rejects(apply(refund), { code: "CREDIT_GRANT_FAILED" });
  assert.deepEqual(state, { balance: 0, claims: [], entries: [] });
  fail = false;
  for (const event of [purchase, refund]) {
    assert.equal((await apply(event)).outcome, "processed");
    assert.equal((await apply(event)).outcome, "duplicate");
    await assert.rejects(apply({ ...event, subject: company }), { code: "CREDIT_GRANT_FAILED" });
  }
  assert.equal(state.balance, 0);
  assert.equal(state.claims.length, 2);
  assert.deepEqual(state.entries.map(row => row.credits), [5, -5]);
  console.log("PASS offer pack validation, isolation, rollback, duplicate grant/refund, conflict");
}

async function purchaseRouteChecks(prisma) {
  const load = createLoader({
    "@/lib/prisma": { prisma },
    "@/server/auth/require-user": { requireUser: async () => ({ id: userId }), AuthenticationError: class extends Error {} },
    "@/lib/membership/company-context": { getCompanyContextOptions: async () => ({ preferUserSubject: true }) },
    "@/server/membership/professional-activated": {},
    "./stock-access": {},
  });
  const { POST } = load("src/app/api/membership/route.ts");
  const { mairaBalance } = load("src/server/ai/maira-credits.ts");
  const { resolveEntitlements } = load("src/lib/membership/resolve-entitlements.ts");
  const post = (pack, attempt = randomUUID()) => POST(new Request("http://localhost/api/membership", {
    method: "POST", headers: { origin: "http://localhost", "content-type": "application/json" },
    body: JSON.stringify({ action: "buy-credits", pack, attempt, credits: 99999, subject: company }),
  }));
  const saved = process.env.ALLOW_MOCK_CREDITS;
  try {
    process.env.ALLOW_MOCK_CREDITS = "true";
    const before = await mairaBalance(userId);
    assert.equal((await post("maira_400")).status, 400);
    for (const [pack, bonus] of [["PACK_5", 5], ["PACK_10", 15], ["PACK_25", 40]]) {
      const attempt = randomUUID();
      assert.equal((await post(pack, attempt)).status, 200);
      assert.equal((await post(pack, attempt)).status, 200);
      const { quota } = await resolveEntitlements(userId, { preferUserSubject: true });
      assert.deepEqual([quota.bonusCredits, quota.remaining], [bonus, bonus + 5]);
    }
    assert.deepEqual(await mairaBalance(userId), before);
    await prisma.user.update({ where: { id: userId }, data: { planTier: "PROFESSIONAL", planExpiresAt: new Date(Date.now() + 86400000) } });
    assert.equal((await post("PACK_5")).status, 409);
    console.log("PASS Standard purchase API for all packages, retries, personal quota, separate Maira and Pro exclusion");
  } finally {
    if (saved === undefined) delete process.env.ALLOW_MOCK_CREDITS;
    else process.env.ALLOW_MOCK_CREDITS = saved;
  }
}

async function postgresChecks() {
  assert.notEqual(process.env.NODE_ENV, "production");
  assert.equal(process.env.DATABASE_URL, process.env.DIRECT_URL);
  const url = new URL(process.env.DIRECT_URL);
  assert(["localhost", "127.0.0.1"].includes(url.hostname) && url.port === "55432" && url.pathname === "/maira" && !url.search);
  const { prisma } = require("../src/lib/prisma");
  const apply = bind(prisma);
  const where = { subjectId: { in: [userId, companyId] } };
  const balance = async () => [
    (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).bonusOfferCredits,
    (await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).bonusOfferCredits,
  ];
  try {
    await prisma.user.create({ data: { id: userId, membershipNumber: userId } });
    await prisma.company.create({ data: { id: companyId, name: companyId, slug: companyId, createdById: userId } });
    await guardChecks(apply);
    await assert.rejects(apply(refund), { code: "CREDIT_GRANT_FAILED" });
    assert.equal(await prisma.billingEvent.count({ where }), 0);
    assert.equal(await prisma.creditLedgerEntry.count({ where }), 0);
    const replay = async event => {
      const results = await Promise.all(Array.from({ length: 6 }, () => apply(event)));
      assert.equal(results.filter(item => item.outcome === "processed").length, 1);
      assert.equal(results.filter(item => item.outcome === "duplicate").length, 5);
    };
    await replay(purchase);
    await replay({ ...purchase, subject: company, providerEventId: randomUUID() });
    assert.deepEqual(await balance(), [5, 5]);
    await replay(refund);
    const refunds = await Promise.allSettled([1, 2].map(() => apply({
      ...refund, subject: company, providerEventId: randomUUID(),
    })));
    assert.equal(refunds.filter(item => item.status === "fulfilled").length, 1);
    assert.equal(refunds.find(item => item.status === "rejected").reason.code, "CREDIT_GRANT_FAILED");
    assert.deepEqual(await balance(), [0, 0]);
    assert.equal(await prisma.billingEvent.count({ where }), 4);
    assert.equal(await prisma.creditLedgerEntry.count({ where }), 4);
    console.log("PASS concurrent user/company purchases, retries, refunds, insufficient balance rollback");
    await purchaseRouteChecks(prisma);
    assert.deepEqual(await balance(), [40, 0]);
  } finally {
    await prisma.creditLedgerEntry.deleteMany({ where });
    await prisma.billingEvent.deleteMany({ where });
    await prisma.company.deleteMany({ where: { id: companyId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  }
}

stubChecks().then(() => process.argv.includes("--db") && postgresChecks())
  .catch(error => { console.error(error); process.exitCode = 1; });
