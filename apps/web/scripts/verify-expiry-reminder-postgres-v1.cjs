// NODE_ENV=test TALEPO_VERIFY_ALLOW_DB=1 node --require tsx/cjs scripts/verify-expiry-reminder-postgres-v1.cjs
// Use an empty, disposable loopback database with the Talepo schema.
const assert = require("node:assert/strict");
const { canWriteToDatabase } = require("../src/lib/verification/db-guard");

assert.equal(process.env.NODE_ENV, "test");
assert.ok(canWriteToDatabase().allowed, "Explicit test database access required");
const target = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim();
assert.ok(URL.canParse(target), "Expected a PostgreSQL test URL");
const url = new URL(target);
assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
assert.equal(url.hostname, "127.0.0.1");
assert.match(url.pathname, /^\/talepo_[a-z0-9_]*test$/);
assert.ok(!url.search && !url.hash, "Database URL options are not allowed");

const { prisma } = require("../src/lib/prisma");
const { createRequestExpiryNotifications } = require("../src/server/notifications/expiry-notices");
const { addOneCalendarMonth } = require("../src/server/request/public-visibility");
const { topicWhere } = require("../src/lib/notifications/topics");
const rollback = new Error("rollback");

async function verify(tx) {
  assert.equal(await tx.user.count(), 0);
  assert.equal(await tx.notification.count(), 0);
  const now = new Date("2026-02-21T10:15:00.123Z");
  const day = 86_400_000;
  const at = ms => new Date(now.getTime() + ms);
  const run = (date = now) => createRequestExpiryNotifications(date, tx);
  assert.equal(await run(), 0);
  await tx.user.createMany({ data: [
    { id: "owner", membershipNumber: "test-owner" },
    { id: "other", membershipNumber: "test-other" },
    { id: "suspended", membershipNumber: "test-suspended", status: "SUSPENDED" },
    { id: "removed", membershipNumber: "test-removed", deletedAt: now },
  ] });
  await tx.category.createMany({ data: [
    { id: "on", name: "Available", slug: "on" },
    { id: "off", name: "Disabled", slug: "off", isActive: false },
  ] });
  const row = (id, props = {}) => ({
    id, createdById: "owner", categoryId: "on",
    title: "Deneme " + id, description: "Test", status: "PUBLISHED",
    publishedAt: at(-28 * day), expiresAt: at(2 * day), ...props,
  });
  const legacy = new Date("2026-01-31T10:15:00.123Z");
  const deadline = addOneCalendarMonth(legacy);
  assert.equal(deadline.toISOString(), "2026-02-28T10:15:00.123Z");
  await tx.request.createMany({ data: [
    row("legacy", { publishedAt: legacy, expiresAt: null }),
    row("boundary", { expiresAt: at(7 * day) }),
    row("last-ms", { createdById: "other", status: "RECEIVING_OFFERS", expiresAt: at(1) }),
    row("too-late", { expiresAt: now }),
    row("expired", { expiresAt: at(-1) }),
    row("too-early", { expiresAt: at(7 * day + 1) }),
    row("legacy-early", { publishedAt: new Date(legacy.getTime() + 1), expiresAt: null }),
    row("legacy-expired", { publishedAt: new Date("2026-01-21T10:15:00.123Z"), expiresAt: null }),
    row("explicit-wins", { publishedAt: legacy, expiresAt: at(15 * day) }),
    row("never", { publishedAt: null }),
    row("future", { publishedAt: at(1) }),
    row("inactive-category", { categoryId: "off" }),
    row("paused", { categoryPausedAt: now }),
    row("cancel-recorded", { cancelledAt: now }),
    row("completion-recorded", { completedAt: now }),
    row("accepted-offer"),
    row("hidden", { isModerationHidden: true }),
    row("deleted", { deletedAt: now }),
    row("suspended-owner", { createdById: "suspended" }),
    row("deleted-owner", { createdById: "removed" }),
    ...["DRAFT", "PENDING_REVIEW", "CANCELLED", "COMPLETED", "EXPIRED", "OFFER_SELECTED", "IN_PROGRESS"]
      .map(status => row(status, { status })),
  ] });
  await tx.offer.create({ data: {
    requestId: "accepted-offer", submittedById: "other", status: "ACCEPTED",
    description: "Test", amount: 100, submittedAt: at(-day), acceptedAt: now,
  } });
  const requests = () => tx.request.findMany({ orderBy: { id: "asc" } });
  const before = await requests();
  assert.equal(await run(), 3);
  assert.equal(await run(), 0);
  assert.deepEqual(await requests(), before, "Reminders must leave the request lifecycle untouched");
  const notices = await tx.notification.findMany({ where: topicWhere("sure") });
  assert.equal(notices.length, 3);
  assert.equal(await tx.notification.count(), 3);
  const expected = new Map([["legacy", "owner"], ["boundary", "owner"], ["last-ms", "other"]]);
  for (const notice of notices) {
    assert.equal(notice.userId, expected.get(notice.requestId));
    expected.delete(notice.requestId);
    assert.equal(notice.actionUrl, "/panel/taleplerim/" + notice.requestId);
    assert.equal(notice.status, "UNREAD");
  }
  const first = notices.find(n => n.requestId === "legacy");
  assert.equal(first.id, "expiry-legacy-" + deadline.getTime());
  assert.match(first.message, /28\.02\.2026 13:15/);
  await tx.notification.update({ where: { id: first.id }, data: { status: "READ", readAt: now } });
  assert.equal(await run(), 0, "Reading a notice must not reset deduplication");
  await tx.request.update({ where: { id: "legacy" }, data: { expiresAt: deadline } });
  assert.equal(await run(), 0, "Backfill must preserve the derived deadline key");
  assert.equal((await tx.notification.findUniqueOrThrow({ where: { id: first.id } })).status, "READ");

  // A full first batch must not starve the remaining request on retry.
  await tx.request.createMany({ data: Array.from({ length: 501 }, (_, i) =>
    row("batch-" + i, { expiresAt: at(day + i) })) });
  assert.equal(await run(), 500);
  assert.equal(await tx.notification.count({ where: { requestId: "batch-500" } }), 0);
  assert.equal(await run(), 1);
  assert.equal(await run(), 0);
  assert.equal(await tx.notification.count({ where: { requestId: "batch-500" } }), 1);
  assert.equal(await tx.notification.count(), 504);

  const renewed = addOneCalendarMonth(deadline);
  await tx.request.update({ where: { id: "legacy" }, data: { expiresAt: renewed } });
  const nextWindow = new Date(renewed.getTime() - 7 * day);
  assert.equal(await run(nextWindow), 1, "A new deadline must allow one new reminder");
  assert.equal(await run(nextWindow), 0);
  assert.equal(await tx.notification.count({ where: { requestId: "legacy", status: "UNREAD", userId: "owner" } }), 1);
  throw rollback;
}

assert.rejects(prisma.$transaction(verify, { timeout: 30_000 }), e => e === rollback)
  .then(() => console.log("PASS expiry reminder eligibility, ownership, calendar backfill, retries, batches and renewal"))
  .catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
