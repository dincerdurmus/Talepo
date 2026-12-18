// Database-free UI and route verifier.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { renderToStaticMarkup: render } = require("react-dom/server");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

const user = { id: "viewer" };
const auth = { requireUser: async () => user };
const navigation = { useRouter: () => ({ refresh() {}, push() {} }) };
const h = React.createElement;
const noUI = () => null;

test("Unread pages scope every query to the viewer and maintain the filter across pages", async () => {
  const rows = Array.from({ length: 101 }, (_, n) => ({
    id: "note-" + n, createdAt: new Date(), type: "NEW_OFFER", status: "UNREAD",
    title: "Teklif", message: "Güncellendi",
  }));
  const prisma = {
    notification: {
      count: async ({ where }) => {
        assert.deepEqual(where, { userId: user.id, status: "UNREAD" });
        return rows.length;
      },
      findMany: async ({ where, orderBy, skip, take }) => {
        assert.deepEqual(where, { userId: user.id, status: "UNREAD" });
        assert.deepEqual(orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
        return rows.slice(skip, skip + take);
      },
    },
    companyMember: { findMany: async () => [] },
  };
  const load = createLoader({
    "@/server/auth/require-user": auth,
    "@/lib/prisma": { prisma },
    "next/navigation": navigation,
    "@/components/panel/InviteActions": { InviteActions: noUI },
    "./notifications.css": {},
  });
  const page = load("src/app/panel/bildirimler/page.tsx").default;
  const get = async (sayfa) => render(await page({ searchParams: Promise.resolve({ filtre: "okunmamis", sayfa }) }));
  const second = await get("2");
  assert.match(second, /r\/note-50"/);
  assert.match(second, /r\/note-99"/);
  assert.doesNotMatch(second, /r\/note-(49|100)"/);
  assert.ok(second.includes("?filtre=okunmamis&amp;sayfa=3"));
  assert.doesNotMatch(await get("3"), /Daha eski/);
  assert.match(await get(["2", "3"]), /r\/note-0"/);
  rows.length = 0;
  assert.match(await get("1"), /Okunmamış bildirim yok/);
});

test("Assistant deep links and POST apply the same publication and owner rules", async () => {
  const queries = [];
  const capture = ({ where }) => { queries.push(where); return null; };
  const load = createLoader({
    "@/lib/prisma": { prisma: { request: { findFirst: capture, findMany: capture } } },
    "@/server/auth/require-user": auth,
    "@/lib/membership/company-context": { getCompanyContextOptions: async () => ({}) },
    "@/lib/membership/resolve-entitlements": {
      resolveEntitlements: async () => ({ features: { ai_offer_assistant: true } }),
    },
    "@/lib/ai/offer-assistant": {},
    "@/lib/ai/parser/parser": {},
    "@/lib/ai/pricing/estimate": {},
    "@/lib/field-display": {},
  });
  const list = load("src/lib/ai/list-assistant-requests.ts").listAssistantRequests;
  const post = load("src/app/api/ai/offer-assistant/route.ts").POST;
  await list(user.id, "target");
  assert.equal((await post({ json: async () => ({ requestId: "target" }) })).status, 404);
  assert.equal((await post({ json: async () => ({ requestId: "target", pastedText: "text" }) })).status, 400);
  assert.equal(queries.length, 2);
  for (const where of queries) {
    assert.equal(where.id, "target");
    assert.equal(where.createdById.not, user.id);
    assert.equal(where.deletedAt, null);
    assert.equal(where.categoryPausedAt, null);
    assert.equal(where.category.isActive, true);
    assert.equal(where.isModerationHidden, false);
    assert.deepEqual(where.status.in, ["PUBLISHED", "RECEIVING_OFFERS"]);
    assert.ok(where.AND.length);
  }
});

test("Assistant requires a deliberate selection and respects the permitted pricing tab", () => {
  const load = createLoader({ "next/navigation": navigation, "@/lib/ai/offer-assistant": {} });
  const panel = load("src/components/panel/AiAssistantPanel.tsx").AiAssistantPanel;
  const props = {
    hasOfferAssistant: true, hasAdvancedPricing: true,
    initialRequests: [{ id: "r1", title: "İlk talep" }],
  };
  const html = render(h(panel, props));
  assert.match(html, /<option value="" selected="">Talep seçin/);
  assert.doesNotMatch(html, /Teklifi gönder/);
  const locked = { ...props, initialRequestId: "r1", initialTab: "pricing" };
  assert.match(render(h(panel, locked)), /Fiyat bandını hesapla/);
  assert.match(render(h(panel, { ...locked, hasAdvancedPricing: false })), /Taslak oluştur/);
});

test("An analyst can open a saved search but cannot change it", () => {
  const load = createLoader({
    "next/navigation": navigation,
    "@/components/visuals/CategoryVisualThumb": { CategoryVisualThumb: noUI },
    "@/lib/monetization/follow-tracks": { followCriteriaChips: () => ({ chips: [] }) },
  });
  const scope = load("src/components/panel/CompanyWriteScope.tsx").CompanyWriteScope;
  const manager = load("src/components/panel/FollowTracksManager.tsx").FollowTracksManager;
  const tracks = [{ id: "t", name: "Takip", savedSearchId: "s", runUrl: "/panel/talepler?city=Van" }];
  const page = (canWrite) => render(h(scope, { canWrite }, h(manager, { initialTracks: tracks, alertsEnabled: true })));
  assert.match(page(false), /city=Van&amp;from=takiplerim/);
  assert.doesNotMatch(page(false), /Yeniden adlandır|Sil · Takip|Yeni takip/);
  assert.match(page(true), /Yeniden adlandır/);
});

test("Corporate suggested, saved and operations links are distinct. Personal tracking is separate", () => {
  const load = createLoader({
    "next/navigation": navigation,
    "@/lib/discovery": { buildCanonicalFilterFromWorkspaceParams: () => null },
    "@/lib/monetization/talepo-radar": {},
    "./radar.css": {},
    "@/components/panel/OpportunitiesHub": { OpportunitiesHub: noUI },
    "./DiscoveryActiveFilterBar": {}, "./DiscoveryResultCard": {},
    "./DiscoveryWorkspaceActions": {}, "./TaxonomyCascadeBrowse": {}, "./TaxonomySearchBox": {},
  });
  const workspace = load("src/components/panel/discovery/ProfessionalDiscoveryWorkspace.tsx").ProfessionalDiscoveryWorkspace;
  const props = { view: "suggested", feed: [], discoveryItems: [], city: "Van", canRadar: false, trackedSearchCount: 1, alertCount: 1 };
  const company = render(h(workspace, { ...props, opportunityContext: "WORKSPACE", canWatchlist: true, showCorporateCenter: true }));
  for (const view of ["suggested", "ops", "saved"]) assert.ok(company.includes('href="/panel/firsatlar?view=' + view + '"'));
  assert.doesNotMatch(company, /view=tracking|view=radar/);
  const personal = render(h(workspace, { ...props, view: "tracking", opportunityContext: "PERSONAL" }));
  assert.match(personal, /Takipleri yönet/);
  assert.match(personal, /1 kayıtlı arama · 1 açık bildirim kuralı/);
  assert.doesNotMatch(personal, /view=ops|view=saved/);
});

test("Read-only company seats cannot write searches, alerts or saved requests", async () => {
  const load = createLoader({
    "@/server/auth/require-user": auth,
    "@/lib/membership/company-context": { getCompanyContextOptions: async () => ({ companyId: "c" }) },
    "@/lib/panel/company-workspace": { assertCompanyMembership: async () => ({ role: "VIEWER" }) },
    "@/lib/membership/resource-owner": {},
    "@/lib/membership/require-company-feature": {},
    "@/lib/monetization/preference-criteria": {},
    "@/lib/monetization/alert-rule-attributes": {},
    "@/generated/prisma/client": {},
    "@/lib/discovery": {},
    "@/lib/request/raw-input": {},
  });
  for (const resource of ["saved-searches", "alerts", "watchlist"]) {
    const route = load("src/app/api/monetization/" + resource + "/route.ts");
    const response = await route.POST({ json() { throw Error("Rejected before reading input"); } });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, "COMPANY_READ_ONLY");
  }
});

test("Read-only discovery cards retain detail navigation without mutation controls", () => {
  const load = createLoader({ "@/lib/discovery": { matchBandLabel: () => null } });
  const scope = load("src/components/panel/CompanyWriteScope.tsx").CompanyWriteScope;
  const card = load("src/components/panel/discovery/DiscoveryResultCard.tsx").DiscoveryResultCard;
  const item = { requestId: "r", title: "Test", attributes: {}, taxonomyPathLabels: [], reasonLabels: [] };
  const page = (canWrite) => render(h(scope, { canWrite }, h(card, { item, onBookmarkToggle: noUI })));
  assert.match(page(false), /href="\/panel\/talepler\/r"/);
  assert.doesNotMatch(page(false), /Teklif ver|Kaydet|Canonical|Legacy/);
  assert.match(page(true), /Teklif ver/);
});
