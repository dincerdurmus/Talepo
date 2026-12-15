// node --import tsx scripts/verify-supplier-feedback-postgres-v1.cjs
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.TALEPO_VERIFY_ALLOW_DB, "1");
const url = new URL(process.env.DIRECT_URL || process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/talepo_guard_test");
assert.equal(url.search, "");
const { prisma } = require("../src/lib/prisma");
const feedback = require("../src/server/request/decline-feedback");
const rollback = new Error("rollback");

async function verify(tx) {
  assert.equal(await tx.user.count(), 0);
  const categoryId = "print", companyId = "firm", requestId = "req";
  let actor = "owner";
  const ctx = () => ({
    subject: { type: "company", id: companyId }, userId: actor, features: {},
    companyRole: actor === "owner" ? "OWNER" : "MEMBER",
  });
  const load = createLoader({
    "@/lib/prisma": { prisma: {
      company: tx.company, idempotencyRecord: tx.idempotencyRecord, request: tx.request,
      requestMatch: tx.requestMatch, companyMember: tx.companyMember, notification: tx.notification,
      $transaction: fn => fn(tx),
    } },
    "@/server/auth/require-user": { requireUser: async () => ({ id: actor }), AuthenticationError: class extends Error {} },
    "@/lib/membership/company-context": { getCompanyContextOptions: async () => ({ companyId }) },
    "@/lib/membership/resolve-entitlements": { resolveEntitlements: async () => ctx() },
    "@/server/request/decline-feedback": feedback,
    "./decline-feedback": feedback,
    "@/server/monetization/stock-signals": { onPublishedDemand: async () => false },
    "@/server/monetization/opportunity-hunter": { runAutomaticOpportunityHunter: async () => {} },
    "@/server/monetization/alert-notifications": { deliverAlertRuleNotifications: async () => {} },
    "@/server/request/dormant-workspace-nudge": { nudgeDormantWorkspaces: async () => {} },
    "@/server/request/zero-reach-rescue": { notifyZeroReach: async () => {} },
    "@/server/email/fanout-match-emails": { deliverMatchEmails: async () => {} },
    "@/server/request/fanout-telemetry": new Proxy({}, { get: () => () => undefined }),
  });
  const { distributeRequestToCompanies, backfillMatchesForCompany } = load("src/server/request/distribute-request.ts");
  const save = load("src/app/api/company/matching-preferences/route.ts").PUT;
  const decline = load("src/app/api/requests/[id]/decline/route.ts").PUT;
  const { matchCompanyToRequest, matchRequestToCompanies } = load("src/server/monetization/smart-matching.ts");
  const { batchMatchCompanyRequests } = load("src/server/monetization/batch-matching.ts");
  const { scoreOpportunity } = load("src/server/monetization/opportunity-score.ts");
  const put = async (handler, body, status, headers = {}) => {
    const res = await handler(new Request("http://localhost/api", {
      method: "PUT", headers: { "content-type": "application/json", "x-talepo-workspace": companyId, ...headers },
      body: JSON.stringify(body),
    }), { params: Promise.resolve({ id: requestId }) });
    assert.equal(res.status, status, "Unexpected PUT response for " + actor + " · " + JSON.stringify(body));
  };
  const response = (reason, previous = null, status = 204) => put(decline, { reason, previous }, status);
  const read = () => feedback.getCompanyDecline(tx, actor, requestId, ctx());
  const counts = async () => (await feedback.getDeclineCounts(tx, [requestId, requestId])).get(requestId);
  const update = data => tx.request.update({ where: { id: requestId }, data });
  const preference = { minUnits: 100, cities: ["Bursa"], specialties: ["Ofset"], paused: false };
  const publishedAt = new Date(Date.now() - 3600_000);
  await tx.user.createMany({ data: ["buyer", "owner", "member", "viewer", "outside"].map(id => ({ id, membershipNumber: "qa-" + id })) });
  await tx.category.create({ data: { id: categoryId, slug: "print", name: "Matbaa" } });
  await tx.company.create({ data: {
    id: companyId, status: "ACTIVE", planTier: "PROFESSIONAL", createdById: "owner", name: "Test", slug: "test", city: "Bursa",
    categories: { create: { categoryId } },
    members: { create: ["owner", "member", "viewer"].map(userId => ({ userId, role: userId.toUpperCase(), status: "ACTIVE" })) },
  } });
  await tx.request.create({ data: {
    id: requestId, title: "Test", description: "QA", city: "Bursa", categoryId, status: "PUBLISHED",
    createdById: "buyer", publishedAt, expiresAt: new Date(Date.now() + 86400_000),
  } });
  const form = await tx.requestForm.create({ data: { categoryId, name: "QA" } });
  for (const [key, textValue] of [["quantity", "100 adet"], ["printType", "Ofset"]]) {
    const field = await tx.formField.create({ data: { key, label: key, formId: form.id, type: "SHORT_TEXT" } });
    await tx.requestFieldValue.create({ data: { fieldId: field.id, requestId, textValue } });
  }
  await put(save, { categoryId, preference }, 403, { "x-talepo-workspace": "other" });
  await put(save, { categoryId: "unknown", preference }, 403);
  await put(save, { categoryId, preference: {} }, 400);
  actor = "member";
  await put(save, { categoryId, preference }, 403);
  actor = "owner";
  await put(save, { categoryId, preference }, 200);
  assert.equal((await matchCompanyToRequest(companyId, requestId)).score, 85);
  assert.equal((await matchRequestToCompanies(requestId)).length, 1);
  assert.equal((await matchRequestToCompanies(requestId, { corporateOnly: true })).length, 0);
  assert.equal((await batchMatchCompanyRequests(companyId, [requestId, requestId])).get(requestId).score, 85);
  await put(save, { categoryId, preference: { ...preference, paused: true } }, 200);
  assert.equal((await matchCompanyToRequest(companyId, requestId)).score, 0);
  assert.equal((await matchRequestToCompanies(requestId, { minScore: 0 })).length, 0);
  assert.equal((await batchMatchCompanyRequests(companyId, [requestId])).size, 0);
  const opp = await scoreOpportunity({ companyId, request: { id: requestId, isUrgent: true, aiScore: 100, budgetMax: 1e6 } });
  assert.equal(opp.classification, "NORMAL");
  assert.equal((await distributeRequestToCompanies(requestId)).matchedCompanyCount, 0);
  assert.equal((await backfillMatchesForCompany(companyId)).created, 0);
  await put(save, { categoryId, preference: null }, 200);
  assert.equal((await matchCompanyToRequest(companyId, requestId)).score, 65);

  await response("BUDGET", null, 404); // no match yet
  assert.equal((await backfillMatchesForCompany(companyId)).created, 1);
  const match = await tx.requestMatch.findFirstOrThrow({ where: { companyId, requestId } });
  await put(decline, { reason: "BUDGET", previous: null }, 403, { "x-talepo-workspace": "other" });
  await put(decline, { reason: "BUDGET", previous: null }, 403, { "sec-fetch-site": "cross-site" });
  await response("free text", null, 400);
  for (actor of ["viewer", "outside"]) await response("BUDGET", null, 404);
  actor = "owner";
  await update({ visibleToSuppliersAt: new Date(Date.now() + 120_000) });
  await response("BUDGET", null, 404);
  await update({ visibleToSuppliersAt: null, companyId });
  await response("BUDGET", null, 404);
  await update({ companyId: null });
  await response("BUDGET");
  await response("BUDGET");
  assert.deepEqual(await counts(), { BUDGET: 1 });
  assert.equal((await distributeRequestToCompanies(requestId, { reminderCopy: true })).notifiedUserCount, 0);
  assert.equal(await tx.notification.count(), 0);
  actor = "member";
  assert.equal((await read()).reason, "BUDGET");
  await response("DEADLINE", null, 409);
  await response("DEADLINE", "BUDGET");
  assert.deepEqual(await counts(), { DEADLINE: 1 });
  await response(null, "DEADLINE");
  assert.equal(await counts(), undefined);
  await response("LOCATION");
  await update({ isModerationHidden: true });
  assert.equal(await read(), null);
  assert.equal(await counts(), undefined);
  assert.equal(await matchCompanyToRequest(companyId, requestId), null);
  await update({ isModerationHidden: false });
  await tx.idempotencyRecord.update({ where: { id: "decline-" + match.id }, data: { createdAt: new Date(publishedAt.getTime() - 1) } });
  assert.equal((await read()).reason, null);
  assert.equal(await counts(), undefined);
  await response("MISSING_INFO");
  await tx.offer.create({ data: { id: "offer", companyId, submittedById: "owner", requestId, description: "QA", amount: 1 } });
  assert.deepEqual(await counts(), { MISSING_INFO: 1 });
  await tx.offer.update({ where: { id: "offer" }, data: { status: "SUBMITTED" } });
  assert.equal(await counts(), undefined);
  assert.equal(await read(), null);
  await response("LOCATION", "MISSING_INFO", 404);
  throw rollback;
}

async function main() {
  await assert.rejects(prisma.$transaction(verify, { timeout: 20000 }), error => {
    if (error !== rollback) throw error;
    return true;
  });
  assert.equal(await prisma.user.count(), 0);
  console.log("PASS — Owner preference APIs, recommendation suppression, response access, stale edits, undo, privacy and offer exclusion (rolled back)");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
