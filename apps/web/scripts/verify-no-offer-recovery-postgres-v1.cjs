// NODE_ENV=test TALEPO_VERIFY_ALLOW_DB=1 node --import tsx scripts/verify-no-offer-recovery-postgres-v1.cjs
// Requires a fresh, disposable localhost database with the Talepo schema.
const assert = require("node:assert/strict");
const { canWriteToDatabase } = require("../src/lib/verification/db-guard");
assert.equal(process.env.NODE_ENV, "test");
assert.ok(canWriteToDatabase().allowed);
const url = new URL(process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim());
assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
assert.equal(url.hostname, "127.0.0.1");
assert.match(url.pathname, /^\/talepo_[a-z0-9_]*test$/);
assert.ok(!url.search && !url.hash);

const { prisma: db } = require("../src/lib/prisma");
const { runNoOfferFollowup } = require("../src/server/request/no-offer-followup");
const { recoveryCompanies, recoveryRequest, recoveryVersion, invitePreferredCompany } =
  require("../src/server/request/no-offer-recovery");
const { pendingCategory, decideRecoveryCategory, interveneOnRequest } =
  require("../src/server/request/no-offer-actions");
const { saveCompanyPreference } = require("../src/server/company/matching-preferences");
const { getDeclineCounts } = require("../src/server/request/decline-feedback");
const { buyerRecoveryTips } = require("../src/lib/request/no-offer-recovery");

const now = new Date();
const ago = h => new Date(now.getTime() - h * 3_600_000);
const row = (id, hours, extra = {}) => ({
  id, createdById: "buyer", categoryId: "original", city: "İstanbul / Kadıköy",
  status: "PUBLISHED", title: "Broşür", description: "Çift taraflı A4 broşür bastırmak istiyorum.",
  publishedAt: ago(hours), expiresAt: ago(-120), ...extra,
});
const offer = (requestId, status) => ({
  requestId, submittedById: "seller", companyId: "eligible", amount: 50, description: "Test",
  submittedAt: status === "DRAFT" ? null : now, status,
});
const admin = { id: "admin", platformRole: "ADMIN" };
const testUsers = ["admin", "buyer", "seller", "inactive", "other"];
const firms = ["eligible", "fresh", "paused", "unpaid", "distant", "declined", "viewer", "own", "corrected"];
const requestIds = [];

async function verify() {
  assert.equal(await db.user.count(), 0);
  assert.equal(await db.category.count(), 0);
  await db.user.createMany({ data: testUsers.map(id => ({
    id, membershipNumber: "test-" + id, status: id === "inactive" ? "SUSPENDED" : "ACTIVE",
    platformRole: id === "admin" ? "ADMIN" : "USER",
  })) });
  try {
    await db.category.createMany({ data: [
      { id: "original", name: "Hizmetler", slug: "services" },
      { id: "new", name: "Baskı", slug: "printing" },
      { id: "off", name: "Arşiv", slug: "archive", isActive: false },
      { id: "unknown", name: "Diğer", slug: "unresolved" },
    ] });
    const requests = [
      row("first", 12), row("second", 48), row("draft-offer", 13),
      row("early", 11), row("stale", 72), row("between", 24), row("no-location", 48, { city: null }),
      row("closed", 12, { status: "CANCELLED" }), row("expired", 12, { expiresAt: now }),
      row("inactive", 12, { createdById: "inactive" }), row("off", 12, { categoryId: "off" }),
      row("deleted", 12, { deletedAt: now }), row("hidden", 12, { isModerationHidden: true }),
      row("paused", 12, { categoryPausedAt: now }), row("accepted", 12), row("submitted", 12),
      row("invite", 7), row("correct", 3), row("decline", 8), row("repeat", 0.1),
      row("prior", 15, { status: "COMPLETED", completedAt: ago(5) }),
    ];
    await db.request.createMany({ data: requests });
    requestIds.push(...requests.map(r => r.id));
    for (const id of firms) {
      const owner = id === "own" ? "buyer" : "seller";
      await db.company.create({ data: {
        id, name: id, slug: id, createdById: owner, status: "ACTIVE",
        planTier: id === "unpaid" ? "STANDARD" : "PROFESSIONAL",
        city: "İstanbul", district: id === "distant" ? "Şişli" : "Kadıköy",
        members: { create: { userId: owner, role: id === "viewer" ? "VIEWER" : "OWNER", status: "ACTIVE" } },
        categories: { create: { categoryId: id === "corrected" ? "new" : "original" } },
      } });
    }
    await db.offer.createMany({ data: [offer("draft-offer", "DRAFT"), offer("accepted", "ACCEPTED"),
      offer("submitted", "SUBMITTED"), { ...offer("prior", "ACCEPTED"), id: "previous" }] });
    const before = await db.request.findMany({ orderBy: { id: "asc" } });
    const scan = () => db.$transaction(async tx => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'Europe/Istanbul'`;
      return runNoOfferFollowup(now, tx);
    });
    const runs = await Promise.all([scan(), scan()]);
    assert.equal(runs[0] + runs[1], 3);
    assert.equal(await runNoOfferFollowup(now), 0);
    const notices = await db.notification.findMany();
    assert.deepEqual(notices.map(n => n.id).sort(), ["no-offer-12-draft-offer", "no-offer-12-first", "no-offer-48-second"]);
    assert.ok(notices.every(n => n.userId === "buyer" && n.type === "GENERAL" && n.actionUrl === "/panel/taleplerim/" + n.requestId));
    assert.ok(notices.every(n => n.createdAt.getTime() === now.getTime()));
    assert.deepEqual(await db.request.findMany({ orderBy: { id: "asc" } }), before);
    assert.equal(await db.requestMatch.count(), 0);

    assert.equal(await saveCompanyPreference(db, "seller", "paused", "original", {
      minUnits: null, cities: [], specialties: [], paused: true,
    }), true);
    for (const companyId of ["declined", "eligible"]) {
      const match = await db.requestMatch.create({ data: { companyId, requestId: "invite" } });
      if (companyId === "declined") await db.idempotencyRecord.create({
        data: { userId: "seller", id: "decline-" + match.id, key: "MISSING_INFO:" + match.id,
          scope: "request.decline", resourceId: "invite" },
      });
    }
    const counts = await getDeclineCounts(db, ["invite"]);
    assert.equal(counts.get("invite").MISSING_INFO, 1);
    assert.deepEqual(buyerRecoveryTips(counts.get("invite")), []);
    const open = await recoveryRequest(db, "invite", now);
    assert.deepEqual((await recoveryCompanies(db, open, now)).map(c => c.id), ["fresh", "eligible"]);
    const input = { requestId: "invite", reason: "Uygun firma bulundu", version: recoveryVersion(open), action: "INVITE", targetId: "eligible" };
    assert.equal(await interveneOnRequest({ ...admin, platformRole: "MODERATOR" }, input), false);
    for (const targetId of ["paused", "unpaid", "distant", "declined", "viewer", "own", "corrected", ""]) {
      assert.equal(await interveneOnRequest(admin, { ...input, targetId }), false);
    }
    const twice = await Promise.all([interveneOnRequest(admin, input), interveneOnRequest(admin, input)]);
    assert.equal(twice.filter(Boolean).length, 1);
    const rematch = { ...input, action: "REMATCH", expectedMatches: open._count.matches };
    assert.equal(await interveneOnRequest(admin, { ...rematch, expectedMatches: -1 }), false);
    assert.equal(await interveneOnRequest(admin, rematch), true);
    assert.equal(await interveneOnRequest(admin, rematch), false);
    assert.equal(await db.notification.count({ where: { requestId: "invite", type: "NEW_REQUEST_MATCH" } }), 2);
    assert.equal(await db.adminAuditLog.count(), 2);
    assert.equal(await invitePreferredCompany("buyer", "repeat", "eligible"), false);
    await db.dealOutcome.create({ data: {
      requestId: "prior", offerId: "previous", buyerUserId: "buyer", companyId: "eligible", status: "COMPLETED",
      confirmationLevel: "BOTH_CONFIRMED", buyerConfirmedAt: ago(5), supplierConfirmedAt: ago(5), completedAt: ago(5),
    } });
    assert.equal(await invitePreferredCompany("other", "repeat", "eligible"), false);
    assert.equal(await invitePreferredCompany("buyer", "repeat", "eligible"), true);
    assert.equal(await invitePreferredCompany("buyer", "repeat", "eligible"), false);
    assert.equal(await invitePreferredCompany("buyer", "invite", "eligible"), false);
    assert.equal(await invitePreferredCompany("buyer", "accepted", "eligible"), false);
    assert.equal(await invitePreferredCompany("buyer", "expired", "eligible"), false);

    for (const requestId of ["correct", "decline"]) {
      const original = await recoveryRequest(db, requestId, now);
      const version = recoveryVersion(original);
      const proposal = { ...input, requestId, version, action: "SUGGEST_CATEGORY", targetId: "new" };
      for (const targetId of ["original", "off", "unknown"]) {
        assert.equal(await interveneOnRequest(admin, { ...proposal, targetId }), false);
      }
      assert.equal(await interveneOnRequest(admin, proposal), true);
      assert.equal(await interveneOnRequest(admin, proposal), false);
      assert.equal((await pendingCategory(db, original)).id, "new");
      assert.equal((await recoveryRequest(db, requestId, now)).categoryId, "original");
      assert.equal(await decideRecoveryCategory("other", requestId, version, "new", "approve"), false);
      assert.equal(await decideRecoveryCategory("buyer", requestId, version, "off", "approve"), false);
      assert.equal(await decideRecoveryCategory("buyer", requestId, "stale", "new", "approve"), false);
      const approve = requestId === "correct";
      assert.equal(await decideRecoveryCategory("buyer", requestId, version, "new", approve ? "approve" : "decline"), true);
      assert.equal(await decideRecoveryCategory("buyer", requestId, version, "new", "approve"), false);
      assert.equal(await pendingCategory(db, original), null);
      const after = await recoveryRequest(db, requestId, now);
      assert.equal(after.categoryId, approve ? "new" : "original");
      assert.equal(after.city, original.city);
      assert.deepEqual(after.publishedAt, original.publishedAt);
      assert.equal(after.description, original.description);
      assert.equal(await db.requestMatch.count({ where: { requestId, companyId: "corrected" } }), approve ? 1 : 0);
    }
    assert.equal(await db.adminAuditLog.count(), 4);
    console.log("PASS Postgres no-offer follow-up, exclusions, idempotent invites, audited rematch and category consent");
  } finally {
    await db.adminAuditLog.deleteMany({ where: { actorId: "admin" } });
    await db.request.deleteMany({ where: { id: { in: requestIds } } });
    await db.company.deleteMany({ where: { id: { in: firms } } });
    await db.category.deleteMany({ where: { id: { in: ["original", "new", "off", "unknown"] } } });
    await db.user.deleteMany({ where: { id: { in: testUsers } } });
  }
}
verify().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
