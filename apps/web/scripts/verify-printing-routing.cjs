// Run with node scripts/verify-printing-routing.cjs. No database or network.
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
require("tsx/cjs");
const { parseCreateRequestInput: parse, RequestValidationError } = require("../src/server/request/request-schema");
const { readPrintingJob, updatedPrintJob, omitPrintJob } = require("../src/server/request/printing-job");
const category = { id: "matbaa", slug: "printing", name: "Matbaa ve Ambalaj", isActive: true };
const job = {
  productId: "cepli-dosya", unit: "adet", quantity: 1000, city: "İstanbul", days: 7,
  operations: ["Mat selefon", "Cep yapıştırma"], allowPartner: false,
};
const body = {
  title: "1000 adet cepli dosya", category, description: "1000 adet mat selefonlu cepli dosya yaptırmak istiyorum.",
  city: job.city, budget: "open_to_offers", printingJob: job,
};
const projection = { printingJob: job };
const request = {
  ...body, id: "folder", categoryId: category.id, createdById: "buyer", publishedAt: new Date(),
  fieldValues: [{ textValue: "1.000 adet", field: { key: "quantity" } }],
  discoveryProjection: projection,
};
const profile = { productId: job.productId, unit: "adet", min: 500, max: 2000,
  cities: [job.city], operations: job.operations, partner: false, days: 7 };
const firms = [
  ["eligible", profile], ["wrong", { ...profile, productId: "kartvizit" }],
  ["unverified", null], ["partner", { ...profile, partner: true }],
  ["missing", { ...profile, operations: ["Mat selefon"] }],
  ["paused", profile], ["slow", { ...profile, days: 8 }],
].map(([id, ability]) => ({ id, ability, name: id, city: job.city, planTier: "PROFESSIONAL",
  categories: [{ categoryId: category.id }], members: [{ userId: id }], requestMatches: [] }));
let linked = firms;
const matches = [], notifications = [], alarms = [], opportunities = [];
const noop = async () => {};
const prisma = {
  $transaction: async run => run(prisma),
  requestForm: { upsert: async () => ({ id: "form" }) },
  formField: { upsert: async ({ create }) => ({ id: create.key }) },
  category: { findUnique: async () => category, upsert: async () => category },
  company: {
    findFirst: async ({ where }) => firms.find(c => c.id === where.id),
    findMany: async ({ where }) => { assert.ok(where.categories, "No city fallback"); return linked; },
  },
  companyMember: { findMany: async ({ where }) => (where.companyId?.in ?? []).map(companyId => ({
    companyId, userId: companyId, company: firms.find(c => c.id === companyId),
  })) },
  request: {
    create: async ({ data }) => {
      assert.deepEqual(data.discoveryProjection.printingJob, job);
      assert.equal(data.discoveryProjection.kind, "discovery_projection");
      assert.equal(data.status, "PUBLISHED");
      request.discoveryProjection = data.discoveryProjection;
      request.deadlineAt = data.deadlineAt;
      request.fieldValues = data.fieldValues.create.map(value => ({ ...value, field: {key: value.fieldId} }));
      return { id: request.id, status: data.status, title: data.title, publishedAt: data.publishedAt };
    },
    findFirst: async ({ select }) => { assert.ok(select.discoveryProjection); return request; },
    findMany: async ({ select }) => { assert.ok(select.discoveryProjection); return [request]; },
  },
  requestFieldValue: { findMany: async () => request.fieldValues },
  idempotencyRecord: { findMany: async ({ where }) => where.scope !== "company.matching-preference" ? [] :
    firms.filter(c => c.ability).map(c => ({
      id: preferenceKey(c.id, category.id),
      resourceId: JSON.stringify({ minUnits: null, cities: [], paused: c.id === "paused", specialties: [], printing: [c.ability] }),
    })).filter(row => where.id.in.includes(row.id)) },
  requestMatch: { createMany: async ({ data }) => { matches.push(...data); return { count: data.length }; }, updateMany: noop },
  notification: { create: noop, createMany: async ({ data }) => notifications.push(...data), findMany: async () => [] },
};
const load = createLoader({
  "@/lib/prisma": { prisma },
  "@/server/company/company-write-access": { assertSelectedCompanyWriteAccess: async () => null },
  "@/lib/discovery": require("../src/lib/discovery"),
  "@/lib/membership/company-context": {},
  "@/lib/request-understanding/publish-disposition": {},
  "@/lib/request-composer/v2/publish-readiness": {},
  "@/lib/membership/resolve-entitlements": {},
  "@/lib/membership/types": {},
  "@/lib/observability/idempotency": { normalizeIdempotencyKey: () => null },
  "@/lib/observability/logger": { createSubsystemLogger: () => ({ info: noop, warn: noop }) },
  "@/lib/observability/product-events": { ProductEventName: {}, trackProductEvent: noop },
  "@/lib/observability/province-allowlist": { resolveProvinceTelemetry: () => ({}) },
  "../price-intelligence/record-observation": { recordRequestPriceObservation: noop },
  "./mapper": require("../src/server/request/mapper"),
  "./request-schema": { RequestValidationError },
  "@/generated/prisma/client": { Prisma: {} },
  "@/lib/membership/assert-entitlement": {},
  "@/lib/membership/company-permissions": { COMPANY_STORED_WRITE_ROLES: ["OWNER"] },
  "@/lib/membership/paying-workspace": { payingWorkspaceWhere: () => ({}) },
  "@/lib/membership/plans": { getPlanDefinition: () => ({ instantRequestAccess: true, requestAccessDelayHours: 0 }) },
  "./public-visibility": { publicRequestWhere: () => ({}), addOneCalendarMonth: () => new Date() },
  "@/lib/request/raw-input": { isSystemCategorySlug: slug => slug === "unresolved" },
  "@/lib/request/review-correction": { isReviewCategory: () => true },
  "@/lib/request/no-offer-recovery": { withinBuyerArea: () => true },
  "@/server/request/fanout-telemetry": new Proxy({}, { get: () => () => undefined }),
  "@/server/request/tentative-routing": { resolveTentativeRoot: () => assert.fail("tentative rescue") },
  "@/server/monetization/stock-signals": { onPublishedDemand: noop },
  "@/server/monetization/opportunity-hunter": { runAutomaticOpportunityHunter: async (_, ids) => opportunities.push([...ids]) },
  "@/server/monetization/alert-notifications": { deliverAlertRuleNotifications: async (_, ids) => alarms.push([...ids]) },
  "@/server/request/dormant-workspace-nudge": { nudgeDormantWorkspaces: () => assert.fail("blanket nudge") },
  "@/server/request/zero-reach-rescue": { notifyZeroReach: noop },
  "@/server/email/fanout-match-emails": { deliverMatchEmails: () => assert.fail("external delivery") },
});
const { createRequest } = load("src/server/request/create-request.ts");
const { preferenceKey } = load("src/server/company/matching-preferences.ts");
const { distributeRequestToCompanies, backfillMatchesForCompany, countMatchingCompanies } = load("src/server/request/distribute-request.ts");
const { recoveryCompanies } = load("src/server/request/no-offer-recovery.ts");
async function verify() {
  delete process.env.NEXT_PUBLIC_PRINTING_PILOT;
  assert.deepEqual(parse(body).printingJob, job);
  process.env.NEXT_PUBLIC_PRINTING_PILOT = "0";
  assert.throws(() => parse(body), RequestValidationError);
  assert.equal(parse({ ...body, printingJob: undefined }).printingJob, undefined);
  process.env.NEXT_PUBLIC_PRINTING_PILOT = "1";
  const result = parse({ ...body, quantity: "1000 adet", delivery: "7 gün" });
  assert.deepEqual(result.printingJob, job);
  assert.equal(result.quantity, "1.000 adet");
  assert.equal(parse(body).delivery, "7 gün");
  assert.deepEqual(omitPrintJob({ ...projection, other: "ok" }), { other: "ok" });
  for (const rejection of [
    { city: "Ankara" }, { quantity: "2.000 adet" }, { delivery: "9 gün" },
    { printingJob: { ...job, productId: "unknown" } },
    { category: { slug: "furniture", name: "Mobilya ve Ofis" } },
    { fields: [{ key: "quantity", label: "Adet", mode: "ANY", value: "" }] },
  ]) assert.throws(() => parse({ ...body, ...rejection }), RequestValidationError);
  process.env.NEXT_PUBLIC_PRINTING_PILOT = "0";
  assert.equal(readPrintingJob({ ...request, discoveryProjection: {} }), undefined);
  assert.equal(readPrintingJob({ ...request, deadlineAt: new Date(0) }), null);
  assert.equal(updatedPrintJob(projection, undefined, "printing", job.city, new Set(["Miktar"])), null);
  assert.equal(updatedPrintJob(projection, undefined, "printing", "Ankara", new Set(["Konum"])).city, "Ankara");
  const estimate = () => countMatchingCompanies({ categorySlug: category.slug, city: job.city, printingJob: job });
  assert.equal((await estimate()).estimatedCompanyCount, 1);
  assert.equal((await createRequest("buyer", result)).distribution.matchedCompanyCount, 1);
  for (const rows of [matches, notifications]) assert.deepEqual(rows.splice(0).map(row => row.companyId), ["eligible"]);
  for (const firms of [alarms, opportunities]) assert.deepEqual(firms.shift(), ["eligible"]);
  assert.deepEqual((await recoveryCompanies(prisma, request, new Date())).map(r => r.id), ["eligible"]);
  for (const firm of firms) {
    assert.equal((await backfillMatchesForCompany(firm.id)).created, firm.id === "eligible" ? 1 : 0);
  }
  assert.equal(notifications.length, 0);
  linked = [];
  assert.equal((await estimate()).estimatedCompanyCount, 0);
  assert.equal((await distributeRequestToCompanies(request.id)).matchedCompanyCount, 0);
  assert.deepEqual(alarms.shift(), []);
  linked = firms;
  request.discoveryProjection = { printingJob: null };
  assert.equal((await distributeRequestToCompanies(request.id)).matchedCompanyCount, 0);
  request.category = { ...category, slug: "unresolved" };
  request.discoveryProjection = projection;
  assert.equal((await distributeRequestToCompanies(request.id)).matchedCompanyCount, 0);
  console.log("PASS printing payload, routing, profile gates, retries, backfill, recovery and fail-closed fallback");
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
