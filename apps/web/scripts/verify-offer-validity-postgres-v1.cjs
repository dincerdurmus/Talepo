// Run with node --import tsx against a disposable local test database. Always roll back.
const assert = require("node:assert/strict");
const { canWriteToDatabase } = require("../src/lib/verification/db-guard");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
const { parseOfferValidity, offerValidityDay, formatOfferValidity } = require("../src/lib/offer/validity");
const { restoreInvalidatedOfferBonuses } = require("../src/lib/membership/billable-offer");
assert.equal(process.env.NODE_ENV, "test");
assert.ok(canWriteToDatabase().allowed);
for (const value of [process.env.DATABASE_URL, process.env.DIRECT_URL]) {
  const url = new URL(value);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/talepo_guard_test");
  assert.equal(url.search, "");
}
const { prisma: db } = require("../src/lib/prisma");

const edge = new Date("2026-02-28T20:59:59.998Z");
assert.equal(parseOfferValidity("2026-02-28", edge).toISOString(), "2026-02-28T20:59:59.999Z");
assert.equal(parseOfferValidity("2026-02-28", new Date(+edge + 1)), undefined);
assert.equal(parseOfferValidity("2026-02-29", edge), undefined);
assert.equal(parseOfferValidity("2028-02-29", edge).toISOString(), "2028-02-29T20:59:59.999Z");
assert.equal(parseOfferValidity(null), null);
assert.equal(offerValidityDay(new Date(+edge + 2)), "2026-03-01");
assert.match(formatOfferValidity(edge), /28.02.2026.*23:59/);

const rollback = new Error("Test complete");
async function check(tx) {
  const load = createLoader({
    "@/lib/prisma": { prisma: new Proxy(tx, {
      get: (target, prop) => prop === "$transaction" ? cb => cb(tx) : target[prop],
    }) },
    "@/lib/membership/company-context": { getCompanyContextOptions: async () => ({ preferUserSubject: true }) },
    "@/server/auth/require-user": { AuthenticationError: class extends Error {}, requireUser: async () => ({ id: "val-seller" }) },
    "@/server/auth/assert-user-can-act": { assertUserCanAct: async () => {} },
    "next/cache": { revalidatePath: () => {} },
    "../notifications/create-notification": { createNotification: async () => {} },
    "../price-intelligence/record-observation": { recordOfferPriceObservation: async () => {} },
    "@/lib/observability/product-events": { trackProductEvent: () => {}, ProductEventName: {} },
  });
  const { POST } = load("src/app/api/offers/route.ts");
  const { PATCH } = load("src/app/api/offers/[id]/route.ts");
  const { archiveOfferForUser } = load("src/server/offer/offer-archive-service.ts");
  const { expirePreviousOffers } = load("src/server/request/revise-request.ts");
  const { findSupplierOfferOnRequest } = load("src/server/offer/offer-service.ts");
  const { resolveEntitlements } = load("src/lib/membership/resolve-entitlements.ts");
  const quota = async () => (await resolveEntitlements("val-seller", { preferUserSubject: true })).quota;
  const now = new Date();
  const days = n => new Date(+now + n * 86400_000);
  await tx.user.createMany({ data: ["val-buyer", "val-seller"].map(id => ({
    id, membershipNumber: id, status: "ACTIVE", bonusOfferCredits: id === "val-seller" ? 1 : 0,
  })) });
  await tx.category.create({ data: { id: "val-print", name: "Kutu", slug: "val-print" } });
  for (let i = 0; i < 6; i++) {
    await tx.request.create({ data: {
      id: "val-" + i, title: "Kraft kutu", description: "Tek renk baskı", status: "PUBLISHED",
      createdById: "val-buyer", publishedAt: days(-1), expiresAt: days(7), categoryId: "val-print",
    } });
  }
  const payload = async n => {
    const req = await tx.request.findUniqueOrThrow({ where: { id: "val-" + n } });
    return {
      requestId: req.id, expectedRequestUpdatedAt: req.updatedAt.toISOString(), amount: 100,
      description: "Tek renk baskı dahildir.", validUntil: offerValidityDay(days(2)),
    };
  };
  const send = async (fields, code, id) => {
    const request = new Request("http://127.0.0.1/api/offers", {
      method: id ? "PATCH" : "POST", body: JSON.stringify(fields), headers: { "content-type": "application/json" },
    });
    const response = id ? await PATCH(request, { params: Promise.resolve({ id }) }) : await POST(request);
    const result = await response.json();
    assert.equal(response.status, code, JSON.stringify(result));
    if (result.offer) return tx.offer.findUniqueOrThrow({ where: { id: result.offer.id } });
  };
  const data = await payload(0);
  await send({ ...data, expectedRequestUpdatedAt: undefined }, 409);
  await send({ ...data, expectedRequestUpdatedAt: days(-1).toISOString() }, 400);
  for (const invalid of [days(-1), days(8)]) await send({ ...data, validUntil: offerValidityDay(invalid) }, 400);
  assert.equal((await quota()).used, 0);
  const first = await send(data, 201);
  assert.equal(offerValidityDay(first.validUntil), data.validUntil);
  const change = {
    description: "Numune hazırlığı dahil.", expectedOfferUpdatedAt: first.updatedAt.toISOString(),
    expectedRequestUpdatedAt: data.expectedRequestUpdatedAt, validUntil: offerValidityDay(days(4)),
  };
  await send({ ...change, expectedOfferUpdatedAt: undefined }, 409, first.id);
  await send({ ...change, validUntil: "not-a-date" }, 400, first.id);
  await send({ ...change, expectedRequestUpdatedAt: days(-1).toISOString() }, 400, first.id);
  const revised = await send(change, 200, first.id);
  assert.equal(offerValidityDay(revised.validUntil), change.validUntil);
  await send(change, 409, first.id);
  await send({ ...change, validUntil: null, expectedOfferUpdatedAt: revised.updatedAt.toISOString() }, 200, first.id);
  assert.equal((await findSupplierOfferOnRequest("val-seller", data.requestId)).validUntil, null);

  // A real price deadline releases the active-offer key but uses the old slot.
  await tx.offer.update({ where: { id: first.id }, data: { validUntil: days(-1) } });
  assert.equal(await findSupplierOfferOnRequest("val-seller", data.requestId), null);
  const archived = await archiveOfferForUser({
    offerId: first.id, userId: "val-seller", role: "seller", companyId: null, unreadOfferIds: new Set(),
  });
  assert.ok(archived.ok);
  const fresh = await send(data, 201);
  assert.notEqual(fresh.id, first.id);
  assert.equal((await tx.offer.findUniqueOrThrow({ where: { id: first.id } })).status, "EXPIRED");
  assert.equal((await quota()).used, 2);
  for (const n of [1, 2, 3]) await send(await payload(n), 201);
  const afterFree = await quota();
  assert.deepEqual([afterFree.used, afterFree.bonusCredits, afterFree.remaining], [5, 1, 1]);
  const next = (await resolveEntitlements("val-seller", { preferUserSubject: true, now: days(35) })).quota;
  assert.deepEqual([next.used, next.bonusCredits, next.remaining], [0, 1, 6]);
  const bonus = await send(await payload(4), 201);
  const expectQuota = async (used, bonusCredits, remaining) => {
    const q = await quota();
    assert.deepEqual([q.used, q.bonusCredits, q.remaining], [used, bonusCredits, remaining]);
  };
  await expectQuota(5, 0, 0);
  await send(await payload(5), 402);

  // Invalidate both types in turn. Paid submissions are never charged twice.
  const invalidate = async offer => {
    const conflict = await expirePreviousOffers(tx, offer.requestId, "Kraft kutu").catch(error => error);
    assert.equal(conflict.code, "CONFIRM_OFFER_EXPIRY");
    assert.ok(conflict.offerVersion);
    await expirePreviousOffers(tx, offer.requestId, "Kraft kutu", conflict.offerVersion);
    assert.equal((await tx.offer.findUniqueOrThrow({ where: { id: offer.id } })).status, "EXPIRED");
    await restoreInvalidatedOfferBonuses(tx, [offer]);
  };
  await invalidate(fresh);
  await expectQuota(4, 0, 1);
  await send(data, 201);
  await expectQuota(5, 0, 0);
  await invalidate(bonus);
  await expectQuota(5, 1, 1);
  await send(await payload(4), 201);
  await expectQuota(5, 0, 0);
  throw rollback;
}

db.$transaction(check, { timeout: 30_000 }).catch(error => {
  if (error !== rollback) throw error;
  console.log("PASS — Turkish day, versioned offer create/edit, re-quote after expiry, included and bonus slot restoration.");
}).finally(() => db.$disconnect());
