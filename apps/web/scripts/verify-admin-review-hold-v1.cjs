// Runs real services and HTTP handlers against isolated records.
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
let passed = 0;

function harness() {
  let state = {
    request: { id: "request-1", title: "İnceleme talebi", createdById: "owner-1", status: "PENDING_REVIEW", category: { id: "cat-1", slug: "printing", isActive: true }, updatedAt: new Date(), description: "Eski açıklama", professionalDescription: "Eski sunum", rawInput: "Özgün metin", deletedAt: null, publishedAt: null, visibleToSuppliersAt: null, expiresAt: null, isModerationHidden: true, moderationHiddenAt: null, moderationHiddenById: null, moderationReason: null },
    item: { id: "case-1", isComplaint: false, subjectType: "REQUEST", subjectId: "request-1", category: "REQUEST_REVIEW", status: "OPEN", priority: "MEDIUM", targetUserId: "owner-1", targetUser: null, reporterId: null, reporter: null, assigneeId: null, assignee: null, createdAt: new Date(), updatedAt: new Date(), resolvedAt: null, internalNote: null, resolutionNote: null },
    notifications: [], audits: [], suggestions: [],
  };
  const flags = { role: "ADMIN", mfa: true, failNotification: false, failAudit: false, failDistribution: false, distributions: 0, warnings: 0 };
  const pick = (row, select) => !select ? structuredClone(row) : Object.fromEntries(Object.keys(select).map(key => [key, structuredClone(row[key])]));
  const matches = (row, where) => Object.entries(where).every(([key, value]) => value === undefined || (value instanceof Date ? +row[key] === +value : value && typeof value === "object" && "in" in value ? value.in.includes(row[key]) : row[key] === value));
  const db = {
    $queryRaw: async (sql, id, phrase, categoryId) => {
      assert.match(sql.join(""), /INSERT INTO "LearnedRoute"/);
      assert.match(sql.join(""), /'PENDING'/);
      assert.doesNotMatch(sql.join(""), /"examples"|SET\s+"status"/);
      state.suggestions.push({ phrase, categoryId });
      return [{ id, status: flags.learningStatus ?? "PENDING" }];
    },
    category: { findUnique: async ({ where }) => where.slug === "absent" ? null : {
      slug: where.slug, isActive: where.slug !== "archived", id: where.slug === "printing" ? "cat-1" : "cat-2",
    } },
    requestFieldValue: { findMany: async () => [] },
    request: {
      findFirst: async ({ where, select }) => matches(state.request, where) ? pick(state.request, select) : null,
      findMany: async ({ where, select }) => matches(state.request, where) ? [pick(state.request, select)] : [],
      updateMany: async ({ where, data }) => {
        if (!matches(state.request, where)) return { count: 0 };
        Object.assign(state.request, data); return { count: 1 };
      },
      update: async ({ data }) => { Object.assign(state.request, data); return state.request; },
    },
    moderationCase: {
      findUnique: async ({ where }) => where.id === state.item.id ? structuredClone(state.item) : null,
      findMany: async ({ where, select }) => matches(state.item, where) ? [pick(state.item, select)] : [],
      count: async () => 0,
      updateMany: async ({ where, data }) => {
        if (!matches(state.item, where)) return { count: 0 };
        Object.assign(state.item, data); return { count: 1 };
      },
      update: async ({ data }) => { Object.assign(state.item, data); return structuredClone(state.item); },
    },
    notification: { create: async ({ data }) => { if (flags.failNotification) throw new Error("notification failed"); state.notifications.push(data); return data; } },
    adminAuditLog: {
      create: async ({ data }) => { if (flags.failAudit) throw new Error("audit failed"); state.audits.push(data); return data; },
      findMany: async () => [],
    },
    user: { findMany: async () => [] }, offer: { findMany: async () => [] },
  };
  let tail = Promise.resolve();
  const prisma = { ...db, $transaction: async fn => {
    const before = tail;
    let release;
    tail = new Promise(resolve => { release = resolve; });
    await before;
    const snapshot = structuredClone(state);
    try { return await fn(db); } catch (error) { state = snapshot; throw error; } finally { release(); }
  } };
  const load = createLoader({
    "@/lib/prisma": { prisma },
    "@/lib/request-understanding/publish-disposition": { REQUEST_REVIEW_MODERATION_CATEGORY: "REQUEST_REVIEW", CATEGORY_MISSING: "category-missing" },
    "./review-publication": {
      acceptsPublicCopy: text => !text.includes("kapsam dışı"),
      reviewProjection: (categoryId, rawInput) => ({ categoryId, rawInput }),
    },
    "./distribute-request": { distributeRequestToCompanies: async () => {
      assert.equal(state.request.status, "PUBLISHED"); assert.equal(state.item.status, "RESOLVED");
      assert.equal(state.notifications.length, 1); assert.equal(state.audits.length, 1);
      flags.distributions++;
      if (flags.failDistribution) throw new Error("fanout failed");
      return { matchedCompanyCount: 2, notifiedUserCount: 2 };
    } },
    "@/lib/observability/logger": { createSubsystemLogger: () => ({ info() {}, warn() { flags.warnings++; } }) },
    "@/server/auth/require-platform-admin": { requirePlatformAdmin: async () => {
      if (!flags.mfa || !["ADMIN", "SUPER_ADMIN", "SUPPORT"].includes(flags.role)) { const error = new Error("Denied"); error.name = "PlatformAuthorizationError"; throw error; }
      return { id: "admin-1", platformRole: flags.role };
    } },
  });
  const service = load("src/server/request/review-hold-decision.ts");
  const route = load("src/app/api/admin/moderation/route.ts");
  const input = { requestId: "request-1", adminUserId: "admin-1", caseId: "case-1" };
  const patch = body => route.PATCH(new Request("http://localhost/api/admin/moderation", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "case-1", expectedUpdatedAt: state.request.updatedAt.toISOString(), ...body }) }));
  return { get state() { return state; }, flags, service, route, load, input, patch };
}

async function check(name, run) { await run(); passed++; console.log("PASS — " + name); }

async function main() {
  await check("Approval commits publication, expiry, case closure, audit and one owner notification before fanout", async () => {
    const h = harness(); const result = await h.service.approveHeldRequest(h.input);
    assert.equal(result.applied, true); assert.equal(h.state.request.status, "PUBLISHED");
    assert.equal(h.state.request.isModerationHidden, false); assert.ok(h.state.request.publishedAt instanceof Date);
    assert.ok(h.state.request.expiresAt > h.state.request.publishedAt); assert.equal(h.state.item.status, "RESOLVED");
    assert.equal(h.state.notifications.length, 1); assert.equal(h.state.audits.length, 1); assert.equal(h.flags.distributions, 1);
  });
  await check("Rejection stays invisible, closes its case and delivers the reason once", async () => {
    const h = harness(); await h.service.rejectHeldRequest({ ...h.input, reason: "Talep kapsamı uygun değil." });
    assert.equal(h.state.request.publishedAt, null); assert.equal(h.state.request.visibleToSuppliersAt, null); assert.equal(h.state.request.expiresAt, null);
    assert.equal(h.state.request.isModerationHidden, true); assert.equal(h.state.item.status, "RESOLVED");
    assert.match(h.state.notifications[0].message, /Talep kapsamı uygun değil/); assert.equal(h.flags.distributions, 0);
  });
  for (const first of ["approve", "reject"]) await check(`Repeated and opposite decisions after ${first} do not write or notify again`, async () => {
    const h = harness();
    if (first === "approve") await h.service.approveHeldRequest(h.input); else await h.service.rejectHeldRequest({ ...h.input, reason: "Uygun değil" });
    assert.equal((await h.service.approveHeldRequest(h.input)).applied, false);
    assert.equal((await h.service.rejectHeldRequest({ ...h.input, reason: "Uygun değil" })).applied, false);
    assert.equal(h.state.notifications.length, 1); assert.equal(h.state.audits.length, 1);
  });
  await check("Competing admins produce a single decision in the serialized transaction adapter", async () => {
    const h = harness(); const results = await Promise.all([h.service.approveHeldRequest(h.input), h.service.rejectHeldRequest({ ...h.input, adminUserId: "admin-2", reason: "Uygun değil" })]);
    assert.equal(results.filter(result => result.applied).length, 1); assert.equal(h.state.notifications.length, 1);
  });
  for (const failure of ["failNotification", "failAudit"]) await check(`${failure} rolls back request, case and all notifications`, async () => {
    const h = harness(); h.flags[failure] = true;
    await assert.rejects(h.service.approveHeldRequest(h.input));
    assert.equal(h.state.request.status, "PENDING_REVIEW"); assert.equal(h.state.item.status, "OPEN");
    assert.equal(h.state.notifications.length, 0); assert.equal(h.state.audits.length, 0); assert.equal(h.flags.distributions, 0);
  });
  await check("Fanout failure preserves the committed approval for backfill", async () => {
    const h = harness(); h.flags.failDistribution = true;
    assert.equal((await h.service.approveHeldRequest(h.input)).applied, true);
    assert.equal(h.state.request.status, "PUBLISHED"); assert.equal(h.flags.warnings, 1);
  });
  await check("Closed category prevents publication but permits rejection", async () => {
    const h = harness(); h.state.request.category.isActive = false;
    await assert.rejects(h.service.approveHeldRequest(h.input), error => error.status === 409);
    assert.equal(h.state.item.status, "OPEN");
    assert.equal((await h.service.rejectHeldRequest({ ...h.input, reason: "Kategori kapalı" })).applied, true);
  });
  for (const mismatch of ["closed", "other-subject"]) await check(`${mismatch} case cannot publish its request`, async () => {
    const h = harness(); if (mismatch === "closed") h.state.item.status = "RESOLVED"; else h.state.item.subjectId = "other";
    assert.equal((await h.service.approveHeldRequest(h.input)).applied, false); assert.equal(h.state.request.status, "PENDING_REVIEW");
  });
  for (const role of ["SUPPORT", "ANALYST", "USER"]) await check(`${role} cannot approve through HTTP`, async () => {
    const h = harness(); h.flags.role = role; const response = await h.patch({ reviewDecision: "APPROVE" });
    assert.equal(response.status, 403); assert.equal(h.state.request.status, "PENDING_REVIEW"); assert.equal(h.state.audits.length, 0);
  });
  await check("MFA denial stops the HTTP mutation", async () => { const h = harness(); h.flags.mfa = false; assert.equal((await h.patch({ reviewDecision: "APPROVE" })).status, 403); });
  await check("HTTP approval succeeds and a second submission returns a conflict", async () => {
    const h = harness(); assert.equal((await h.patch({ reviewDecision: "APPROVE" })).status, 200);
    assert.equal((await h.patch({ reviewDecision: "APPROVE" })).status, 409); assert.equal(h.state.notifications.length, 1);
  });
  await check("HTTP rejects an empty rejection reason", async () => { const h = harness(); assert.equal((await h.patch({ reviewDecision: "REJECT", resolutionNote: " " })).status, 400); assert.equal(h.state.item.status, "OPEN"); });
  await check("HTTP cannot close a pending case without a publication decision", async () => { const h = harness(); assert.equal((await h.patch({ status: "RESOLVED" })).status, 400); assert.equal(h.state.item.status, "OPEN"); });
  await check("HTTP reports storage failure as failure without a partial approval", async () => {
    const h = harness(); h.flags.failNotification = true; assert.equal((await h.patch({ reviewDecision: "APPROVE" })).status, 500);
    assert.equal(h.state.request.status, "PENDING_REVIEW"); assert.equal(h.state.item.status, "OPEN");
  });
  await check("Legacy restore of a held request uses the same atomic decision", async () => {
    const h = harness(); assert.equal((await h.patch({ enforcement: "RESTORE_CONTENT", resolutionNote: "Yayın uygun" })).status, 200); assert.equal(h.state.notifications.length, 1);
  });
  await check("Normal published content retains hide/restore behavior", async () => {
    const h = harness(); h.state.request.status = "PUBLISHED"; h.state.request.isModerationHidden = false; h.state.item.category = "COMPLAINT";
    assert.equal((await h.patch({ enforcement: "HIDE_CONTENT", resolutionNote: "İçerik uygun değil" })).status, 200);
    assert.equal(h.state.request.isModerationHidden, true); assert.equal(h.flags.distributions, 0);
  });
  await check("GET exposes request state and title for the dedicated review queue", async () => {
    const h = harness(); const response = await h.route.GET(new Request("http://localhost/api/admin/moderation"));
    assert.equal(response.status, 200); const value = await response.json();
    assert.equal(value.items[0].contentModeration.status, "PENDING_REVIEW"); assert.equal(value.items[0].contentModeration.title, h.state.request.title);
  });
  await check("Queue hides completed/rejected requests and published content", async () => {
    const h = harness(); const { isPendingReviewCase } = h.load("src/lib/request/review-hold.ts");
    const item = { ...h.state.item, contentModeration: h.state.request }; assert.equal(isPendingReviewCase(item), true);
    assert.equal(isPendingReviewCase({ ...item, status: "RESOLVED" }), false);
    assert.equal(isPendingReviewCase({ ...item, isComplaint: true }), false);
    assert.equal(isPendingReviewCase({ ...item, category: "OTHER" }), false);
    assert.equal(isPendingReviewCase({ ...item, contentModeration: { ...h.state.request, moderationHiddenById: "admin-1" } }), false);
    assert.equal(isPendingReviewCase({ ...item, contentModeration: { status: "PUBLISHED" } }), false);
  });
  const approval = {
    reviewDecision: "APPROVE", resolutionNote: "Hatalı kategori ve açıklama düzeltildi.",
    correction: { categorySlug: "services", title: "Nikâh şekeri", description: "Nikâh şekeri arıyorum." },
  };
  await check("Only the active review queue appears and does not expose the raw text", async () => {
    const h = harness();
    const review = async () => (await (await h.route.GET(new Request("http://localhost/api/admin/moderation?queue=review"))).json()).items;
    const items = await review();
    assert.equal(items.length, 1);
    assert.equal(items[0].contentModeration.rawInput, undefined);
    h.state.item.category = "OTHER"; assert.equal((await review()).length, 0);
    h.state.item.category = "REQUEST_REVIEW"; h.state.request.deletedAt = new Date(); assert.equal((await review()).length, 0);
  });
  await check("An administrator can correct and publish atomically without rewriting buyer input", async () => {
    const h = harness(); h.state.request.category.slug = "unresolved";
    h.state.item.details = "Şüphe kanıtları: demand, category-missing";
    assert.equal((await h.patch(approval)).status, 200);
    const row = h.state.request;
    assert.equal(row.rawInput, "Özgün metin"); assert.equal(row.title, approval.correction.title);
    assert.equal(row.description, approval.correction.description); assert.equal(row.professionalDescription, row.description);
    assert.equal(row.categoryId, "cat-2"); assert.equal(row.discoveryProjection.categoryId, "services");
    assert.equal(row.discoveryProjection.rawInput, row.rawInput); assert.equal(h.flags.distributions, 1);
    assert.ok(h.state.notifications[0].message.includes(row.title));
    const audit = h.state.audits[0];
    assert.equal(audit.actorId, "admin-1"); assert.equal(audit.reason, approval.resolutionNote);
    assert.equal(audit.before.categorySlug, "unresolved"); assert.equal(audit.after.categorySlug, "services");
    assert.equal(audit.before.description, "Eski açıklama"); assert.equal(audit.after.description, row.description);
    assert.equal(JSON.stringify(audit.metadata).includes(row.description), false);
  });
  await check("Missing and inactive categories cannot pass by approval or legacy restore", async () => {
    const h = harness(); h.state.item.details = "Şüphe kanıtları: category-missing";
    assert.equal((await h.patch({ reviewDecision: "APPROVE" })).status, 409);
    assert.equal((await h.patch({ enforcement: "RESTORE_CONTENT", resolutionNote: "Yayın uygun" })).status, 409);
    for (const categorySlug of ["unknown", "unresolved", "absent", "archived"]) {
      assert.equal((await h.patch({ ...approval, correction: { categorySlug } })).status, 409);
    }
    assert.equal((await h.patch({ ...approval, correction: { categorySlug: "printing" } })).status, 200);
  });
  await check("Only an authorized role and a current request can submit corrections", async () => {
    const h = harness();
    for (const role of ["MODERATOR", "SUPPORT"]) {
      h.flags.role = role; assert.equal((await h.patch(approval)).status, 403);
    }
    h.flags.role = "SUPER_ADMIN";
    for (const expectedUpdatedAt of [undefined, "stale"]) {
      assert.equal((await h.patch({ ...approval, expectedUpdatedAt })).status, 409);
      assert.equal((await h.patch({ reviewDecision: "REJECT", expectedUpdatedAt, resolutionNote: "Geçersiz" })).status, 409);
    }
    assert.equal(h.state.audits.length, 0); assert.equal(h.state.notifications.length, 0);
    assert.equal((await h.patch(approval)).status, 200);
  });
  await check("Corrections cannot change other fields, introduce contact details or accompany rejection", async () => {
    const h = harness();
    for (const correction of [{ rawInput: "başka" }, { title: "ki" }, { description: "kısa" },
      { description: "İletişim test@example.com" }, { title: "kapsam dışı" }, { categorySlug: null }, {}, null]) {
      assert.equal((await h.patch({ ...approval, correction })).status, 400);
    }
    assert.equal((await h.patch({ ...approval, resolutionNote: "" })).status, 400);
    assert.equal((await h.patch({ ...approval, reviewDecision: "REJECT" })).status, 400);
    assert.equal(h.state.item.status, "OPEN"); assert.equal(h.flags.distributions, 0);
  });
  await check("Audit failure rolls back all changes before any distribution", async () => {
    const h = harness(); const before = structuredClone(h.state); h.flags.failAudit = true;
    assert.equal((await h.patch(approval)).status, 500); assert.deepEqual(h.state, before); assert.equal(h.flags.distributions, 0);
  });
  await check("A category correction suggests only a separately typed term, pending separate approval", async () => {
    const ordinary = harness();
    assert.equal((await ordinary.patch(approval)).status, 200);
    assert.deepEqual(ordinary.state.suggestions, []);
    const h = harness();
    const input = { ...approval, correction: { title: "200 adet Nikâh şekeri", categorySlug: "dugun-hediyeleri" }, learningPhrase: " Nikah  şekeri " };
    const response = await h.patch(input);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).outcome.learningStatus, "PENDING");
    assert.deepEqual(h.state.suggestions, [{ phrase: "nikah şekeri", categoryId: "dugun-hediyeleri" }]);
    assert.equal(h.state.audits[0].metadata.learningStatus, "PENDING");
    assert.equal((await h.patch(input)).status, 409);
    assert.equal(h.state.suggestions.length, 1);
  });
  await check("Terms require a changed category, sufficient permissions, a clean title match, and approval", async () => {
    const h = harness();
    h.state.request.createdBy = { name: "Örnek Kişi" };
    h.state.request.company = { name: "Örnek Firma" };
    for (const learningPhrase of [null, {}, "", "İsterseniz bu uzun metni okuyun", "Başka ürün", "WhatsApp", "Örnek Kişi", "Örnek Firma", "Eposta@example.com", "tel 0011223344", "ürün arıyorum"]) {
      const correction = { ...approval.correction, title: typeof learningPhrase === "string" && learningPhrase !== "Başka ürün" ? "Ürün " + learningPhrase : "Nikah şekeri" };
      assert.equal((await h.patch({ ...approval, correction, learningPhrase })).status, 400);
    }
    const withTerm = { ...approval, learningPhrase: "Nikah şekeri" };
    assert.equal((await h.patch({ ...withTerm, correction: { title: "Nikah şekeri" } })).status, 400);
    assert.equal((await h.patch({ ...withTerm, correction: { ...approval.correction, categorySlug: "printing" } })).status, 400);
    assert.equal((await h.patch({ ...withTerm, correction: undefined, reviewDecision: "REJECT" })).status, 400);
    h.flags.role = "SUPPORT";
    assert.equal((await h.patch(withTerm)).status, 403);
    assert.equal(h.state.item.status, "OPEN"); assert.deepEqual(h.state.suggestions, []);
  });
  await check("Suggestions preserve prior decisions and roll back with failed approvals", async () => {
    for (const learningStatus of ["REJECTED", "ACTIVE"]) {
      const h = harness();
      h.flags.learningStatus = learningStatus;
      const res = await h.patch({ ...approval, learningPhrase: "nikah şekeri" });
      assert.equal((await res.json()).outcome.learningStatus, learningStatus);
    }
    const h = harness();
    h.flags.failAudit = true;
    assert.equal((await h.patch({ ...approval, learningPhrase: "nikah şekeri" })).status, 500);
    assert.deepEqual(h.state.suggestions, []); assert.equal(h.state.item.status, "OPEN");
  });
  await check("Unknown billing drift is not rendered as zero or healthy", async () => {
    const h = harness(); const { healthMetricDisplay, healthMetricSummary } = h.load("src/lib/admin-health-presentation.ts");
    assert.equal(healthMetricDisplay("billingDrift", -1), "Ölçülemedi");
    assert.equal(healthMetricSummary({ billingDrift: -1, billingDriftScanned: -1 }).unknown.length, 2);
    assert.equal(healthMetricSummary({ zeroReach: 2, billingDrift: 1, billingDriftTruncated: 1 }).alerts.length, 3);
    assert.equal(healthMetricDisplay("billingDriftTruncated", 1), "Sınıra ulaşıldı");
    assert.equal(healthMetricDisplay("billingDriftTruncated", -1), "Ölçülemedi");
  });
  console.log(`\n${passed} passed, 0 failed; isolated transactions, no external database or notifications.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
