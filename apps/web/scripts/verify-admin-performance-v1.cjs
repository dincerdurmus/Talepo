// NODE_ENV=test node --require tsx/cjs scripts/verify-admin-performance-v1.cjs
// Requires a disposable, empty loopback test database with the Talepo schema.
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

assert.equal(process.env.NODE_ENV, "test");
const url = new URL(process.env.DIRECT_URL || process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.match(url.pathname, /^\/talepo_[a-z0-9_]*test$/);
assert.equal(url.search, "");
const { prisma } = require("../src/lib/prisma");
const counters = require("../src/server/admin/offer-performance");
const rollback = new Error("rollback");

async function verify(tx) {
  assert.equal(await tx.user.count(), 0);
  let role = "ADMIN", verified = true;
  const load = createLoader({
    "@/lib/prisma": { prisma: { $transaction: callback => callback(tx) } },
    "@/server/admin/offer-performance": counters,
    "@/server/admin/mfa": { assertMfaSession() { if (!verified) throw new Error("ADMIN_MFA_REQUIRED"); } },
    "@/server/auth/require-platform-admin": {
      requirePlatformAdmin: async permission => {
        assert.equal(permission, "analytics.view");
        return { id: "admin", platformRole: role };
      },
      PlatformAuthorizationError: class extends Error {},
    },
    "@/server/auth/require-user": { AuthenticationError: class extends Error {}, DatabaseUnavailableError: class extends Error {} },
    "@/server/billing/reconcile": { countBillingEntitlementDrift: async () => null },
  });
  const { GET } = load("src/app/api/admin/health/route.ts");
  const api = async (query = "", status = 200) => {
    const response = await GET(new Request("http://localhost/api/admin/health?" + query));
    assert.equal(response.status, status);
    return response.json();
  };
  const empty = await api();
  assert.equal(empty.metrics.offerCoverage, 0);
  assert.equal(empty.performance.medianFirstOfferMinutes, null);
  const now = Date.now();
  const ago = min => new Date(now - min * 60_000);
  await tx.user.createMany({ data: ["buyer", "supplier", "seller"].map(id => ({ id, membershipNumber: "test-" + id })) });
  await tx.company.create({ data: { id: "co", name: "QA", slug: "qa", createdById: "seller" } });
  await tx.company.create({ data: {
    id: "closed", name: "Closed", slug: "closed", createdById: "seller",
    createdAt: ago(180), deletedAt: ago(60),
  } });
  await tx.category.create({ data: { id: "cat", name: "QA", slug: "qa" } });
  const row = (id, age, props = {}) => ({
    id, createdById: "buyer", title: "Private", description: "Body", categoryId: "cat", city: "Bursa",
    status: "PUBLISHED", publishedAt: ago(age), expiresAt: ago(-1440), ...props,
  });
  await tx.request.createMany({ data: Array.from({ length: 10 }, (_, i) => row("r" + i, 2)) });
  const fresh = await api();
  for (const key of ["companyRegistrations", "companyClosures"]) {
    assert.equal(fresh.metrics[key], 1, key);
    assert.equal(fresh.trend.reduce((sum, point) => sum + point[key], 0), fresh.metrics[key], key);
  }
  assert.equal(fresh.metrics.published, 10);
  assert.equal(fresh.metrics.offerCoverage, 0);
  assert.equal(fresh.metrics.noOffer, 0);
  assert.equal(fresh.metrics.zeroReach, 0);
  await tx.request.createMany({ data: [
    row("unanswered", 1500, { offerCount: 42, city: "İstanbul / Şişli" }),
    row("answered", 1600, { viewCount: 1 }),
    row("single", 1700, { city: "Ankara" }),
    row("expired", 1800, { expiresAt: ago(2) }),
    row("archived", 2000, { categoryPausedAt: ago(12), city: "Private free text" }),
    row("old", 60 * 24 * 36, { status: "COMPLETED" }),
    row("deleted", 1550, { deletedAt: ago(1) }),
  ] });
  await tx.requestMatch.createMany({ data: ["answered", "single"].map(requestId => ({ requestId, companyId: "co" })) });
  const offer = (requestId, age, props = {}) => ({
    requestId, submittedById: "seller", description: "Offer", amount: 100, submittedAt: ago(age),
    status: "SUBMITTED", ...props,
  });
  await tx.offer.createMany({ data: [
    offer("answered", 1590, { status: "ACCEPTED", acceptedAt: ago(30), companyId: "co" }),
    offer("answered", 1550, { submittedById: "supplier" }),
    offer("single", 1670, { status: "REJECTED" }),
    offer("unanswered", 600, { status: "DRAFT" }),
    offer("unanswered", 500, { isModerationHidden: true, submittedById: "supplier" }),
    offer("old", 60 * 24 * 35, { status: "ACCEPTED", acceptedAt: ago(40) }),
  ] });
  const data = await api();
  const m = data.metrics;
  assert.deepEqual([m.published, m.offers, m.accepted, m.offerCoverage, m.acceptanceRate], [15, 3, 1, 13.3, 33.3]);
  assert.equal(data.previousMetrics.acceptanceRate, 100);
  assert.equal(data.previousMetrics.offerCoverage, 100);
  assert.equal(data.performance.medianFirstOfferMinutes, 20);
  assert.equal(data.performance.byCategory[0].covered, 2);
  assert.equal(data.categoryGaps[0].gap, 13);
  assert.ok(data.performance.byCity.some(c => c.label === "İstanbul"));
  assert.ok(!JSON.stringify(data.performance).includes("Private"));
  assert.equal((await api("city=istanbul")).metrics.published, 1);
  assert.equal((await api("city=istanbul&queue=noOffer")).items[0].city, "İstanbul");
  assert.equal((await api("city=%25")).metrics.published, 0);
  assert.equal(data.performance.byCity.find(c => c.label === "Bursa").medianFirstOfferMinutes, 10);
  assert.equal(data.trend.reduce((sum, day) => sum + day.accepted, 0), 1);
  assert.equal(data.trend.reduce((sum, day) => sum + day.offers, 0), 3);
  const queues = await counters.overviewQueues(tx, new Date(now));
  assert.deepEqual(queues, { noOffer: 1, zeroReach: 1 });
  for (const queue of ["noOffer", "zeroReach"]) {
    const page = await api("queue=" + queue);
    assert.equal(page.total, m[queue]);
    assert.deepEqual(page.items.map(item => item.id), ["unanswered"]);
    assert.equal(page.items[0].views, null);
  }
  const page = await api("queue=all&page=2");
  assert.equal(page.items.length, 5);
  const item = page.items.find(item => item.id === "answered");
  assert.equal(item.title, "Private");
  assert.deepEqual([item.matchedCompanies, item.views, item.firstOfferMinutes, item.offeringCompanies, item.individualOffers], [1, 1, 10, 1, 1]);
  assert.equal((await api("city=ankara&requestStatus=PUBLISHED")).metrics.offerCoverage, 100);
  assert.equal((await api("queue=noOffer&requestStatus=COMPLETED")).total, 0);
  await api("queue=oops", 400);
  await api("queue=all&page=0", 400);
  await api("from=2026-01-01&to=2020-01-01", 400);
  assert.deepEqual([data.performance.threeSellers, data.performance.confirmedDeals,
    data.performance.buyers, data.performance.repeatBuyers], [0, 0, 1, 1]);
  await tx.user.createMany({data:["firstBuyer","thirdSeller"].map(id=>({id, membershipNumber:"test-"+id}))});
  await tx.request.create({data:row("first", 60, {createdById:"firstBuyer"})});
  const accepted = await tx.offer.findFirstOrThrow({where:{requestId:"answered", status:"ACCEPTED"}});
  const deal = await tx.dealOutcome.create({data:{
    requestId:"answered", offerId:accepted.id, buyerUserId:"buyer", companyId:"co",
    confirmationLevel:"BUYER_CONFIRMED", buyerConfirmedAt:ago(10), status:"COMPLETED", completedAt:ago(8),
  }});
  await tx.offer.create({data:offer("answered", 100, { companyId:"co", submittedById:"thirdSeller", status:"WITHDRAWN" })});
  const partial = (await api()).performance;
  assert.deepEqual([partial.threeSellers,partial.confirmedDeals,partial.buyers,partial.repeatBuyers],[0,0,2,1]);
  await tx.offer.create({data:offer("answered", 110, {submittedById:"thirdSeller"})});
  await tx.dealOutcome.update({where:{id:deal.id},data:{confirmationLevel:"BOTH_CONFIRMED",supplierConfirmedAt:ago(8)}});
  const complete = (await api()).performance;
  assert.deepEqual([complete.threeSellers,complete.confirmedDeals,complete.buyers,complete.repeatBuyers],[1,1,2,1]);
  assert.equal((await api("city=ankara")).performance.repeatBuyers,0);
  role = "ANALYST";
  assert.equal((await api("queue=all&page=2")).items[0].title, null);
  role = "MODERATOR";
  await api("queue=zeroReach", 403);
  verified = false;
  await api("", 403);
  throw rollback;
}

assert.rejects(prisma.$transaction(verify, { timeout: 30000 }), e => e === rollback)
  .then(() => console.log("PASS admin performance, queues, filters and access checks"))
  .catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
