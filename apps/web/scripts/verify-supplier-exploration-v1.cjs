// Run from apps/web with node --import tsx scripts/verify-supplier-exploration-v1.cjs.
// Requires a fresh loopback talepo_guard_test database. Use only disposable test data.
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.TALEPO_VERIFY_ALLOW_DB, "1");
const target = new URL(process.env.DATABASE_URL);
assert(["localhost", "127.0.0.1"].includes(target.hostname));
assert.equal(target.pathname, "/talepo_guard_test");
const { prisma } = require("../src/lib/prisma");
const { saveCompanyPreference } = require("../src/server/company/matching-preferences");
const { matchRequestToAlertRules } = require("../src/server/monetization/alert-matching");
const { deliverAlertRuleNotifications } = require("../src/server/monetization/alert-notifications");
const { splitEditorialRequestDescription } = require("../src/lib/panel/editorial-request-description");

const noDelivery = async () => null;
const load = createLoader({
  "@/lib/prisma": { prisma },
  "@/server/profile/service-categories": { readServiceCategorySlugs: async () => [] },
  "@/server/auth/require-user": { requireUser: async () => ({ id: "owner" }) },
  "@/lib/membership/company-context": { getCompanyContextOptions: async () => ({ companyId: "firm" }) },
  "@/lib/membership/resolve-entitlements": {
    resolveEntitlements: async () => ({
      features: { instant_request_access: true, advanced_filters: true, smart_matching: true, urgent_request_priority: true },
      subject: { type: "company", id: "firm" }, companyRole: "OWNER",
    }),
  },
  "@/server/ai/smart-match": { loadFitProfile: async () => null },
  "@/server/monetization/stock-signals": { onPublishedDemand: noDelivery },
  "@/server/monetization/opportunity-hunter": { runAutomaticOpportunityHunter: noDelivery },
  "@/server/monetization/alert-notifications": { deliverAlertRuleNotifications: noDelivery },
  "@/server/email/fanout-match-emails": { deliverMatchEmails: noDelivery },
  "@/server/request/zero-reach-rescue": { notifyZeroReach: noDelivery },
  "@/server/request/dormant-workspace-nudge": { nudgeDormantWorkspaces: noDelivery },
});
const page = load("src/app/panel/talepler/page.tsx").default;
const { countMatchingCompanies, distributeRequestToCompanies } = load("src/server/request/distribute-request.ts");

async function render(params) {
  const tree = await page({ searchParams: Promise.resolve(params) });
  const result = { count: null, titles: [], next: null, prev: null };
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node?.props) return;
    const props = node.props;
    if (props.matchedCount !== undefined) result.count = props.matchedCount;
    if (props.categoryName && props.title) result.titles.push(props.title);
    if (props.rel === "next" || props.rel === "prev") result[props.rel] = props.href;
    visit(props.children);
  }
  visit(tree);
  return result;
}

async function main() {
  assert.equal(await prisma.user.count(), 0, "Use a fresh test schema");
  assert.equal(await prisma.category.count(), 0, "Use a fresh test schema");
  await prisma.user.createMany({
    data: ["buyer", "owner"].map(id => ({ id, status: "ACTIVE", membershipNumber: "test-" + id })),
  });
  await prisma.category.createMany({ data: [
    { id: "print", slug: "printing", name: "Matbaa" },
    { id: "tech", slug: "technology", name: "Teknoloji" },
  ] });
  await prisma.company.create({ data: {
    id: "firm", slug: "firm", name: "Matbaa", createdById: "owner",
    planTier: "PROFESSIONAL", status: "ACTIVE", city: "Bursa",
    categories: { create: [{ categoryId: "print" }] },
    members: { create: { userId: "owner", role: "OWNER", status: "ACTIVE" } },
  } });
  const now = Date.now();
  const row = (id, title, categoryId, age = 1, expired = false, isUrgent = false) => ({
    id, title, description: "", city: "Bursa", categoryId, status: "PUBLISHED", createdById: "buyer",
    publishedAt: new Date(now - age * 60000), expiresAt: new Date(now + (expired ? -1 : 10000) * 60000), isUrgent,
  });
  await prisma.request.createMany({ data: [
    row("print", "Matbaa kraft", "print"), row("tech", "Teknoloji telefon", "tech"),
    row("old", "Kraft eski", "print", 20000, true),
  ] });

  const detail = load("src/app/panel/talepler/[id]/page.tsx").default;
  const openExpired = () => detail({ params: Promise.resolve({ id: "old" }), searchParams: Promise.resolve({}) });
  await assert.rejects(openExpired, error => error.digest?.includes("404"));
  await prisma.requestMatch.create({ data: { requestId: "old", companyId: "firm", score: 80 } });
  const expired = await openExpired();
  assert.equal(expired.props.categorySlug, "printing");
  const estimate = async (quantity = null) => (await countMatchingCompanies({
    categorySlug: "printing", city: "Bursa", excludeUserId: "buyer", quantity,
  })).estimatedCompanyCount;
  const preference = async (options = {}) => assert.equal(await saveCompanyPreference(
    prisma, "owner", "firm", "print", { paused: false, cities: [], specialties: [], minUnits: null, ...options },
  ), true);
  await preference({ paused: true });
  assert.equal(await estimate(), 0);
  assert.equal((await distributeRequestToCompanies("print")).matchedCompanyCount, 0);
  await preference({ cities: ["Ankara"] });
  assert.equal(await estimate(), 0);
  await preference({ minUnits: 20 });
  assert.equal(await estimate("15 adet"), 0);
  assert.equal(await estimate("20 adet"), 1);
  assert.equal(await estimate("15 kg"), 1);
  await preference();
  assert.equal(await estimate(), 1);
  assert.equal((await distributeRequestToCompanies("print")).matchedCompanyCount, 1);

  assert.deepEqual((await render({ tab: "all", q: "Kraft" })).titles, ["Matbaa kraft"]);
  assert.deepEqual((await render({ interest: "technology" })).titles, ["Teknoloji telefon"]);
  const multi = await render({ interest: "printing,technology" });
  assert.equal(multi.count, 2);
  assert.deepEqual(multi.titles.slice().sort(), ["Matbaa kraft", "Teknoloji telefon"]);
  const focused = await render({ interest: "printing,technology", focus: "technology" });
  assert.deepEqual(focused.titles, ["Teknoloji telefon"]);
  assert.equal(focused.count, 1);
  assert.equal((await render({ interest: "printing", q: "yok" })).count, 0);
  const ids = Array.from({ length: 55 }, (_, i) => "new" + i);
  await prisma.request.createMany({
    data: ids.map((id, i) => row(id, i === 54 ? "Acil" : id, "print", 200 + i, false, i === 54)),
  });
  await prisma.requestMatch.createMany({
    data: ids.map((requestId, i) => ({ requestId, companyId: "firm", score: i === 54 ? 80 : 100 })),
  });
  const first = await render({ interest: "printing" });
  assert.equal(first.count, 56);
  assert.equal(first.titles[0], "Acil");
  assert.equal(first.titles.length, 50);
  assert.match(first.next, /interest=printing&sayfa=2/);
  const last = await render({ interest: "printing", sayfa: "2" });
  assert.equal(last.titles.length, 6);
  assert.equal(last.next, null);
  assert.match(last.prev, /interest=printing/);
  assert.equal(new Set([...first.titles, ...last.titles]).size, 56);

  const alerts = Array.from({ length: 501 }, (_, i) => ({
    id: "a" + i, ownerType: "USER", userId: "user" + i, name: "Kraft", keywords: "kraft", isActive: true,
  }));
  await prisma.user.createMany({ data: alerts.map(r => ({ id: r.userId, membershipNumber: r.userId })) });
  await prisma.alertRule.createMany({ data: alerts });
  assert.equal((await matchRequestToAlertRules("print")).length, 501);
  assert.equal((await matchRequestToAlertRules("old")).length, 0);
  const attempts = await Promise.all([deliverAlertRuleNotifications("print"), deliverAlertRuleNotifications("print")]);
  assert.equal(attempts[0].created + attempts[1].created, 501);
  assert.equal((await deliverAlertRuleNotifications("print")).created, 0);
  assert.equal(await prisma.notification.count({ where: { title: "Yeni talep alarmınızla eşleşti" } }), 501);

  const text = "• Konum: Bursa\n• Tek renk\n- tek renk.\n• Kağıt: Kraft\n• Kraft baskı";
  const parts = splitEditorialRequestDescription(text, [
    { label: "Teslimat yeri", value: "Bursa" }, { label: "Kağıt", value: "Kraft" },
  ]);
  assert.equal(parts.lead, "");
  assert.deepEqual(parts.textCriteria, ["Tek renk", "Kraft baskı"]);
  const { renderToStaticMarkup } = require("react-dom/server");
  const { OutgoingOfferTable } = require("../src/components/panel/offer-inbox/OutgoingOfferTable");
  const markup = renderToStaticMarkup(OutgoingOfferTable({ rows: [{
    id: "closed", title: "Matbaa", meta: "Bursa", amountLabel: "₺500", sentLabel: "12 Ara",
    bucket: "closed", cancelled: true, unread: false, href: "/panel/teklifler?teklif=closed",
  }] }));
  assert.match(markup, /aria-label="Teklif özetleri"/);
  assert.equal(markup.split("İş iptal edildi").length - 1, 2, "Mobile and desktop both show cancellation");
  console.log("verify-supplier-exploration-v1 PASS");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
