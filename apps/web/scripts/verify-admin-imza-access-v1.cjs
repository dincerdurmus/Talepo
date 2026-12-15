// Database-free admin route verification.
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

class AuthenticationError extends Error {}
class PlatformAuthorizationError extends Error {}
class NotFound extends Error {}
class Redirect extends Error {}
const Shell = () => null;
const emptyComponent = () => null;
const routes = [
  ["src/app/admin/page.tsx", {}],
  ["src/app/admin/[section]/page.tsx", { params: Promise.resolve({ section: "users" }), searchParams: Promise.resolve({}) }],
  ["src/app/admin/[section]/[id]/page.tsx", { params: Promise.resolve({ section: "users", id: "user-1" }) }],
  ["src/app/admin/notlar/page.tsx", {}],
  ["src/app/admin/health/page.tsx", {}],
  ["src/app/admin/requests/[id]/page.tsx", { params: Promise.resolve({ id: "request-1" }), searchParams: Promise.resolve({}) }],
];
let passed = 0;

function harness({ role = "ADMIN", authError, mfa = true, query } = {}) {
  const reads = [];
  const user = { id: "user-1", name: "Test kullanıcısı", email: "test@example.invalid", adminMfaEnabled: true, platformRole: "USER", planTier: "STANDARD", status: "ACTIVE", createdAt: new Date("2026-09-01T09:00:00Z"), lastLoginAt: null };
  const prisma = new Proxy({}, { get(_target, model) {
    return new Proxy({}, { get(_target, operation) {
      return async (args) => {
        reads.push(`${String(model)}.${String(operation)}`);
        if (query) return query(model, operation, args);
        if (operation === "findMany") return [];
        if (model === "user" && operation === "findUnique") return user;
        if (model === "request" && operation === "findFirst") return { id: "request-1", title: "Örnek talep", requestNumber: 1, offerCount: 0, status: "PUBLISHED", createdAt: user.createdAt, category: { name: "Örnek kategori", isActive: true }, offers: [] };
        throw new Error(`Unexpected database operation: ${String(model)}.${String(operation)}`);
      };
    } });
  } });
  const stubs = {
    "next/navigation": { notFound() { throw new NotFound(); }, redirect(to) { throw new Redirect(to); } },
    "next/headers": { cookies: async () => ({ get: () => ({ value: "test-only-cookie" }) }) },
    "next/link": { __esModule: true, default: emptyComponent },
    "@/lib/prisma": { prisma },
    "@/server/auth/require-user": { AuthenticationError },
    "@/server/auth/require-platform-admin": { PlatformAuthorizationError, requirePlatformAdmin: async () => {
      if (authError) throw authError;
      return { id: "admin-1", name: "Test yöneticisi", platformRole: role };
    } },
    "@/server/admin/mfa": { ADMIN_MFA_COOKIE: "test-mfa", verifyMfaSession: () => mfa },
    "@/server/admin/support-request-access": { verifySupportRequestAccessToken: () => false },
    "@/server/request/public-visibility": { requestPublicationState: () => ({ isPublished: true, label: "Yayında", status: "PUBLISHED" }) },
    "@/lib/request-category-engine": { getBuiltInCategoryById: () => null },
    "@/components/admin/AdminShell": { AdminShell: Shell },
    pg: { Client: class { async connect() {} async end() {} async query() { return { rows: [{ userCount: 10, companyCount: 4, requestCount: 8, offerCount: 12, pendingCount: 3 }] }; } } },
  };
  for (const name of ["AdminOverview", "AdminUsersTable", "AdminSecurityGate", "AdminOperationsCenter", "DateRangeComparison", "AdminHealthMeta", "AdminChartInsights", "AdminPrivacyNotice", "CategoryManagement", "RequestOffersDrawer", "CompanyMembersDrawer", "CompanyOperationsPanel", "CompanySeatAssignment", "UserDetailDrawer", "RoleNoteComposer", "HealthCenter"]) {
    stubs[`@/components/admin/${name}`] = { [name]: emptyComponent };
  }
  return { load: createLoader(stubs), reads };
}

async function offerRoutes() {
  const list = "src/app/admin/[section]/page.tsx";
  const legacy = "src/app/admin/[section]/[id]/page.tsx";
  const detail = "src/app/admin/requests/[id]/page.tsx";
  const listProps = { params: Promise.resolve({ section: "offers" }), searchParams: Promise.resolve({}) };
  const legacyProps = { params: Promise.resolve({ section: "offers", id: "o1" }) };
  const detailProps = { params: Promise.resolve({ id: "r1" }), searchParams: Promise.resolve({ offer: "o1" }) };
  const href = "/admin/requests/r1?offer=o1#offer-o1";
  for (const [route, props] of [[list, listProps], [legacy, legacyProps], [detail, detailProps]]) {
    const expired = harness({ authError: Object.assign(new PlatformAuthorizationError(), { mfaRequired: true }) });
    await assert.rejects(() => expired.load(route).default(props), (err) => err instanceof Redirect && err.message === "/admin");
    assert.deepEqual(expired.reads, []);
    const denied = harness({ role: "MODERATOR" });
    await assert.rejects(() => denied.load(route).default(props), NotFound);
    assert.deepEqual(denied.reads, []);
    passed += 2;
  }
  const legacyPage = harness({ query(model, operation, args) {
    assert.equal(model + "." + operation, "offer.findFirst");
    assert.deepEqual(args.where, { id: "o1", request: { deletedAt: null } });
    return { requestId: "r1" };
  } });
  await assert.rejects(() => legacyPage.load(legacy).default(legacyProps), (err) => err instanceof Redirect && err.message === href);
  passed++;
  for (const [route, props] of [[legacy, legacyProps], [detail, detailProps]]) {
    const stale = harness({ query: () => null });
    const view = await stale.load(route).default(props);
    assert.equal(view.type, Shell);
    assert.match(JSON.stringify(view.props.children), /Teklif açılamadı/);
    passed++;
  }
  const item = { id: "o1", status: "SUBMITTED", isModerationHidden: true, title: "Özel teklif",
    request: { id: "r1", requestNumber: 123, title: "Özel talep" }, amount: 120, currency: "TRY", createdAt: new Date() };
  for (const role of ["ADMIN", "SUPER_ADMIN", "ANALYST"]) {
    const sensitive = role !== "ANALYST";
    const test = harness({ role, query(model, operation, args) {
      if (model === "offer" && operation === "findMany") {
        assert.deepEqual(args.where, { request: { deletedAt: null } });
        assert.equal(args.select.title, sensitive);
        assert.equal(Boolean(args.select.submittedBy), sensitive);
        return [item];
      }
      assert.equal(model + "." + operation, "request.findFirst");
      assert.deepEqual(args.where, { id: "r1", deletedAt: null, offers: { some: { id: "o1" } } });
      if (!sensitive) assert.deepEqual(args.select.offers.where, { id: "o1" });
      return { ...item.request, status: "PENDING_REVIEW", category: { name: "Test" }, createdAt: item.createdAt,
        offers: [item], offerCount: 1 };
    } });
    const rows = await test.load(list).default(listProps);
    const links = JSON.stringify(rows.props.children);
    assert(links.includes(href));
    assert.equal(links.includes("Özel teklif"), sensitive);
    const summary = await test.load(detail).default(detailProps);
    assert.equal(summary.props.title, "Teklif detayı");
    const rendered = JSON.stringify(summary.props.children);
    assert.equal(rendered.includes("Özel talep"), sensitive);
    assert(rendered.includes(sensitive ? '"offer":"o1"' : '"id":"offer-o1"'));
    passed += 2;
  }
}

async function roleSpecificRecords() {
  const list = "src/app/admin/[section]/page.tsx";
  const detail = "src/app/admin/[section]/[id]/page.tsx";
  const listProps = (section, query = {}) => ({ params: Promise.resolve({ section }), searchParams: Promise.resolve(query) });
  const record = (section, id) => ({ params: Promise.resolve({ section, id }) });
  const { moderationSubjectHref } = createLoader()("src/lib/admin-navigation.ts");
  const { adminPermissions } = createLoader()("src/lib/auth/platform-admin.ts");
  const subject = { subjectType: "OFFER", subjectId: "o1", contentModeration: {} };
  assert.equal(moderationSubjectHref(adminPermissions("MODERATOR"), subject), null);
  assert.equal(moderationSubjectHref(adminPermissions("SUPPORT"), subject), "/admin/offers/o1");
  assert.equal(moderationSubjectHref(adminPermissions("SUPPORT"), { ...subject, subjectType: "REQUEST" }), "/admin/requests/o1");
  assert.equal(moderationSubjectHref(adminPermissions("ADMIN"), { ...subject, contentModeration: null }), null);
  assert.equal(moderationSubjectHref(adminPermissions("ADMIN"), { ...subject, subjectType: "UNKNOWN" }), null);
  passed += 5;
  const createdAt = new Date("2026-09-01T09:00:00Z");
  const hidden = "secret-detail";
  const request = { id: "r1", requestNumber: 4, title: hidden, status: "PENDING_REVIEW", offerCount: 1, category: { name: "Test" }, createdAt };
  const moderator = harness({ role: "MODERATOR", query(model, op, args) {
    assert.equal(model, "request");
    assert.equal(args.select.offers, false);
    assert.equal(args.select.title, false);
    return op === "findMany" ? [request] : request;
  } });
  const requests = await moderator.load(list).default(listProps("requests", { requestNumber: "TLP-REQ-000004" }));
  assert.doesNotMatch(JSON.stringify(requests.props.children), /secret-detail|PENDING_REVIEW/);
  assert.match(JSON.stringify(requests.props.children), /İnceleme bekliyor/);
  const summary = await moderator.load("src/app/admin/requests/[id]/page.tsx").default({ params: Promise.resolve({ id: "r1" }), searchParams: Promise.resolve({}) });
  assert.doesNotMatch(JSON.stringify(summary.props.children), /secret-detail|Anonim teklif özeti/);
  passed += 3;
  const anonymous = harness({ role: "SUPPORT", query(model, op, args) {
    assert.equal(args.select.offers.skip, 50);
    assert.equal(args.select.offers.take, 51);
    assert.equal(args.select.offers.select.submittedBy, undefined);
    return { ...request, offers: Array.from({ length: 51 }, (_, i) => ({
      id: "ref" + i, status: "SUBMITTED", amount: 15, currency: "TRY", createdAt,
    })) };
  } });
  const secondPage = await anonymous.load("src/app/admin/requests/[id]/page.tsx").default({
    params: Promise.resolve({ id: "r1" }), searchParams: Promise.resolve({ page: "2" }),
  });
  const anonymousHtml = JSON.stringify(secondPage.props.children);
  assert.match(anonymousHtml, /r1\?page=1/);
  assert.match(anonymousHtml, /r1\?page=3/);
  assert.doesNotMatch(anonymousHtml, /offer-ref50|secret-detail/);
  passed += 3;
  const invalid = harness();
  const skipped = await invalid.load(list).default(listProps("requests", { requestNumber: "bozuk" }));
  assert.match(JSON.stringify(skipped.props.children), /Geçerli bir talep numarası/);
  assert.deepEqual(invalid.reads, []);
  passed++;
  const analyst = harness({ role: "ANALYST", query(model, op, args) {
    if (model === "notification") {
      assert.equal(args.select.title, false);
      return [{ id: "n1", user: { email: hidden + "@example.invalid" }, title: hidden, status: "ARCHIVED", createdAt }];
    }
    assert.equal(args.select.email, false);
    if (model === "company") {
      assert.equal(args.select.members, false);
      assert.equal(args.select.legalName, false);
      return { id: "c1", status: "ACTIVE", createdAt, _count: { members: 2, requests: 2, offers: 1 } };
    }
    return { id: "u1", name: "Test", platformRole: "USER", email: hidden, status: "ACTIVE", createdAt };
  } });
  const notes = await analyst.load(list).default(listProps("notifications"));
  assert.doesNotMatch(JSON.stringify(notes.props.children), /secret-detail/);
  assert.match(JSON.stringify(notes.props.children), /Arşivlendi/);
  const user = await analyst.load(detail).default(record("users", "u1"));
  const company = await analyst.load(detail).default(record("companies", "c1"));
  assert.doesNotMatch(JSON.stringify(user.props.children), /secret-detail/);
  assert.match(JSON.stringify(company.props.children), /Firma #c1/);
  passed += 4;
  const support = harness({ role: "SUPPORT", query(model, op, args) {
    assert.equal(args.skip, 30);
    assert.equal(args.take, 31);
    assert.deepEqual(args.where.platformRole, { not: "SUPER_ADMIN" });
    return Array.from({ length: args.take }, (_, i) => ({
      id: String(i), name: "Test", membershipNumber: "TLP-100004", email: hidden + "@example.invalid", createdAt,
      platformRole: "USER", planTier: "STANDARD", companyMemberships: [{ company: { id: "c1", name: hidden, status: "ACTIVE" } }],
    }));
  } });
  const users = await support.load(list).default(listProps("users", { page: "2", time: "7", role: "SUPER_ADMIN" }));
  const html = JSON.stringify(users.props.children);
  assert.doesNotMatch(html, /secret-detail|TLP-100004|admin\/companies|SUPER_ADMIN/);
  assert.match(html, /page=1&time=7/);
  assert.match(html, /page=3&time=7/);
  passed += 3;
}

async function main() {
  await offerRoutes();
  await roleSpecificRecords();
  for (const [path, props] of routes) {
    for (const authError of [new AuthenticationError(), new PlatformAuthorizationError()]) {
      const test = harness({ authError });
      await assert.rejects(() => test.load(path).default(props), NotFound);
      assert.deepEqual(test.reads, [], "Denied sessions must not read page data.");
      passed++;
    }
    if (path !== "src/app/admin/page.tsx") {
      const expired = harness({ authError: Object.assign(new PlatformAuthorizationError(), { mfaRequired: true }) });
      await assert.rejects(() => expired.load(path).default(props), err => err instanceof Redirect && err.message === "/admin");
      assert.deepEqual(expired.reads, []);
      passed++;
    }
    const mfa = harness({ mfa: false });
    if (path === "src/app/admin/page.tsx") {
      const result = await mfa.load(path).default(props);
      assert.notEqual(result.type, Shell, "The full admin shell must not be rendered before MFA.");
      assert.deepEqual(mfa.reads, ["user.findUnique"]);
    } else {
      await assert.rejects(() => mfa.load(path).default(props), NotFound);
      assert.deepEqual(mfa.reads, []);
    }
    passed++;
    const allowed = harness();
    const result = await allowed.load(path).default(props);
    assert.equal(result.type, Shell, `${path} must use the shared admin shell.`);
    assert.equal(result.props.role, "ADMIN");
    passed++;
  }
  for (const [section, role] of [["companies", "SUPPORT"], ["offers", "MODERATOR"], ["notifications", "SUPPORT"], ["curation", "SUPPORT"]]) {
    const denied = harness({ role });
    await assert.rejects(() => denied.load("src/app/admin/[section]/page.tsx").default({ params: Promise.resolve({ section }), searchParams: Promise.resolve({}) }), NotFound);
    assert.deepEqual(denied.reads, []);
    passed++;
  }
  const { getAdminNavigation, filterAdminMenu, adminHomeSection } = createLoader()("src/lib/admin-navigation.ts");
  for (const role of ["ADMIN", "SUPER_ADMIN", "MODERATOR", "SUPPORT", "ANALYST"]) {
    const dashboard = await harness({ role }).load("src/app/admin/page.tsx").default();
    const { pages } = dashboard.props.children.props;
    const canManageCategories = ["ADMIN", "SUPER_ADMIN"].includes(role);
    assert.equal(pages.overview.props.counts.pendingCount, role === "ANALYST" ? null : 3);
    assert.equal(Boolean(pages.categories), canManageCategories);
    assert.equal(Boolean(pages.reports), role !== "SUPPORT");
    assert.equal(adminHomeSection(role, "#categories").icon, canManageCategories ? "categories" : "overview");
    assert.equal(adminHomeSection(role, "#reports").icon, role === "SUPPORT" ? "overview" : "reports");
    assert.equal(adminHomeSection(role, "#memberships").icon, "memberships");
    assert.equal(adminHomeSection(role, "#operations").icon, "operations");
    assert.equal(adminHomeSection(role, "#unknown").icon, "overview");
    assert.deepEqual(filterAdminMenu(role, "UYELIK").map(item => item.icon), ["memberships"]);
    assert.deepEqual(filterAdminMenu(role, "teklif").map(item => item.icon), role === "MODERATOR" ? [] : ["offers"]);
    passed += 10;
  }
  const hrefs = (role) => getAdminNavigation(role).map((item) => item.href);
  assert.deepEqual(hrefs("USER"), []); passed++;
  for (const role of ["SUPPORT", "MODERATOR", "ANALYST"]) {
    assert(!hrefs(role).includes("/admin#categories")); passed++;
  }
  for (const role of ["ADMIN", "SUPER_ADMIN"]) { assert(hrefs(role).includes("/admin#categories")); passed++; }
  assert(!hrefs("SUPPORT").includes("/admin/companies")); passed++;
  assert(!hrefs("MODERATOR").includes("/admin/offers")); passed++;
  assert(hrefs("ANALYST").includes("/admin/health")); passed++;
  console.log(`Admin İmza access: ${passed} passed, 0 failed; no database or network access.`);
}

// Only the stub pg client reads this variable; no connection is created.
const priorDirect = process.env.DIRECT_URL;
process.env.DIRECT_URL = "postgresql://local:local@127.0.0.1:1/admin_ui_validation";
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  if (priorDirect === undefined) delete process.env.DIRECT_URL; else process.env.DIRECT_URL = priorDirect;
});
