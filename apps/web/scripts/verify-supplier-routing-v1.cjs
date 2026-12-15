// Database-free CommonJS verifier. All delivery paths are stubbed.
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

const category = { id: "print", name: "Matbaa", slug: "matbaa" };
const companies = ["limited", "paused", "default"].map(id => ({
  id, city: "Bursa", name: id, planTier: "PROFESSIONAL", categories: [{ categoryId: category.id }],
}));
const requests = [
  ["below-minimum", "Bursa", "99 adet", false],
  ["outside-area", "Ankara", "100 adet", false],
  ["at-minimum", "Bursa / Nilüfer", "100 adet", true],
  ["missing-city", null, "120 adet", true],
  ["unknown-city", "Belirtilmedi", "120 adet", true],
  ["missing-quantity", "Bursa", null, true],
  ["other-unit", "Bursa", "2 kg", true],
].map(([id, city, textValue, eligible]) => ({
  id, city, eligible, publishedAt: new Date(100), category, categoryId: category.id, title: id, createdById: "buyer",
  fieldValues: textValue == null ? [] : [{ textValue, field: { key: "quantity" } }],
}));
let linked = companies, backfill = requests;
const matches = [], notifications = [], emails = [];
const noop = async () => {};
function project(row, select) {
  assert.equal(select.fieldValues?.select?.textValue, true);
  assert.match(JSON.stringify(select.fieldValues.where), /"quantity"/);
  return Object.fromEntries(Object.keys(select).map(key => [key, row[key]]));
}
const prisma = {
  company: {
    findMany: async ({ where }) => where.categories ? linked : companies.filter(c => !where.id.notIn.includes(c.id)),
    findFirst: async ({ where }) => companies.find(c => c.id === where.id),
  },
  companyMember: { findMany: async ({ where }) => (where.companyId?.in ?? []).map(companyId => ({
    companyId, userId: companyId + "-owner", company: companies.find(c => c.id === companyId),
  })) },
  request: {
    findFirst: async ({ where, select }) => project(requests.find(r => r.id === where.id), select),
    findMany: async ({ cursor, skip, select, take }) => {
      const start = cursor ? backfill.findIndex(r => r.id === cursor.id) + skip : 0;
      return backfill.slice(start, start + take).map(r => project(r, select));
    },
  },
  idempotencyRecord: { findMany: async ({ where }) => {
    if (where.scope === "request.decline") {
      assert.equal(where.resourceId, "at-minimum");
      assert.equal(where.createdAt.gte.getTime(), 100);
      return where.id.in.includes("decline-existing") ? [{ id: "decline-existing" }] : [];
    }
    assert.equal(where.scope, "company.matching-preference");
    return ["limited", "paused"].map(companyId => ({
      id: preferenceKey(companyId, category.id),
      resourceId: JSON.stringify({ minUnits: 100, cities: ["Bursa"], paused: companyId === "paused", specialties: [] }),
    })).filter(record => where.id.in.includes(record.id));
  } },
  requestMatch: {
    createMany: async ({ data }) => { matches.push(...data); return { count: data.length }; },
    updateMany: noop,
  },
  notification: { createMany: async ({ data }) => notifications.push(...data) },
};
const load = createLoader({
  "@/lib/prisma": { prisma },
  "@/generated/prisma/client": { Prisma: {} },
  "@/lib/membership/assert-entitlement": {},
  "@/lib/membership/company-permissions": { COMPANY_STORED_WRITE_ROLES: ["OWNER"] },
  "@/lib/membership/paying-workspace": { payingWorkspaceWhere: () => ({}) },
  "@/lib/membership/plans": { getPlanDefinition: () => ({ instantRequestAccess: true }) },
  "./public-visibility": { publicRequestWhere: () => ({}) },
  "@/lib/request/raw-input": { isSystemCategorySlug: () => false },
  "@/server/request/fanout-telemetry": new Proxy({}, { get: () => () => undefined }),
  "@/server/request/tentative-routing": { TENTATIVE_MATCH_SCORE: 60 },
  "@/server/monetization/stock-signals": { onPublishedDemand: noop },
  "@/server/monetization/opportunity-hunter": { runAutomaticOpportunityHunter: noop },
  "@/server/monetization/alert-notifications": { deliverAlertRuleNotifications: noop },
  "@/server/request/dormant-workspace-nudge": { nudgeDormantWorkspaces: noop },
  "@/server/request/zero-reach-rescue": { notifyZeroReach: noop },
  "@/server/email/fanout-match-emails": { deliverMatchEmails: async input => emails.push(...input.notifications) },
});
const { preferenceKey } = load("src/server/company/matching-preferences.ts");
const { distributeRequestToCompanies, backfillMatchesForCompany } = load("src/server/request/distribute-request.ts");

async function verify() {
  for (const request of requests) {
    const expected = request.eligible ? ["default", "limited"] : ["default"];
    const result = await distributeRequestToCompanies(request.id);
    assert.equal(result.matchedCompanyCount, expected.length, request.id);
    assert.equal(result.notifiedUserCount, expected.length, request.id);
    assert.equal(emails.length, 0, "Matching must never attempt an external delivery");
    for (const rows of [matches, notifications]) {
      assert.deepEqual(rows.splice(0).map(row => row.companyId).sort(), expected, request.id);
    }
  }
  // Suppressing the only linked company must not trigger an unrelated same-city fallback.
  linked = companies.filter(c => c.id === "paused");
  assert.deepEqual(await distributeRequestToCompanies("at-minimum"), { matchedCompanyCount: 0, notifiedUserCount: 0 });
  assert.equal(matches.length + notifications.length + emails.length, 0);
  linked = [{ ...companies[2], requestMatches: [{ id: "existing" }] }];
  assert.deepEqual(await distributeRequestToCompanies("at-minimum", { reminderCopy: true }),
    { matchedCompanyCount: 0, notifiedUserCount: 0 });
  assert.equal(matches.length + notifications.length + emails.length, 0, "Do not remind a declining supplier");
  for (const company of companies) {
    const expected = requests.filter(r => company.id === "default" || (company.id === "limited" && r.eligible));
    const result = await backfillMatchesForCompany(company.id);
    assert.equal(result.created, expected.length, company.id);
    assert.deepEqual(matches.splice(0).map(row => row.requestId).sort(), expected.map(r => r.id).sort(), company.id);
    assert.equal(notifications.length + emails.length, 0, "Backfill must remain silent");
  }
  backfill = [...Array.from({ length: 205 }, (_, i) => ({ ...requests[0], id: "small-" + i })), requests[2]];
  assert.equal((await backfillMatchesForCompany("limited")).created, 1);
  assert.deepEqual(matches.map(row => row.requestId), ["at-minimum"], "Page past excluded requests");
  assert.equal(notifications.length + emails.length, 0);
  console.log("PASS supplier routing preferences, fanout recipients and silent backfill");
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
