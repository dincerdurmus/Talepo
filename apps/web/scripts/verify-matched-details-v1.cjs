// Use only with a disposable, empty local Talepo database.
const assert = require("node:assert/strict");
assert.equal(process.env.NODE_ENV, "test");
for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
  const url = new URL(process.env[key]);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/talepo_guard_test");
  assert.equal(url.search, "");
}
const { prisma: db } = require("../src/lib/prisma");
const { recordMatchedView } = require("../src/server/request/record-matched-view");
const { offerQueue } = require("../src/server/admin/offer-performance");

async function verify() {
  assert.equal(await db.user.count(), 0);
  for (const id of ["buyer", "supplier", "second", "outsider"]) {
    await db.user.create({ data: { id, membershipNumber: "test-" + id } });
  }
  await db.category.create({ data: { id: "c", name: "Deneme", slug: "qa" } });
  for (const companyId of ["a", "b", "c"]) {
    await db.company.create({ data: {
      id: companyId, name: companyId, slug: companyId, createdById: "supplier", status: "ACTIVE",
      members: { create: ["supplier", "second", "buyer"].map(userId => ({userId, status: "ACTIVE"})) },
    } });
  }
  const req = await db.request.create({ data: {
    id: "d", categoryId: "c", title: "Test", createdById: "buyer", status: "PUBLISHED",
    publishedAt: new Date(Date.now() - 50_000), description: "Test",
    matches: { create: ["a", "b"].map(companyId => ({ companyId })) },
  } });
  const view = (userId, id) => recordMatchedView(db, userId, req.id, {
    userId, subject: { type: id ? "company" : "user", id: id || userId }, features: {},
  });
  const read = () => db.request.findUniqueOrThrow({ where: { id: req.id } });
  await view("buyer", "a");
  await view("supplier", "c");
  await view("outsider", "b");
  await view("supplier", null);
  assert.equal((await read()).viewCount, 0);
  await Promise.all([view("supplier", "a"), view("second", "a"), view("supplier", "a")]);
  const first = await read();
  assert.equal(first.viewCount, 1);
  assert.equal(first.updatedAt.getTime(), req.updatedAt.getTime());
  const update = data => db.request.update({ where: { id: req.id }, data });
  await update({ isModerationHidden: true });
  await view("second", "b");
  await update({ isModerationHidden: false, visibleToSuppliersAt: new Date(Date.now() + 90000) });
  await view("second", "b");
  assert.equal((await read()).viewCount, 1);
  await update({ visibleToSuppliersAt: null });
  await view("second", "b");
  assert.equal((await read()).viewCount, 2);
  const visible = await offerQueue(db, { id: req.id }, "all", 1, false);
  assert.equal(visible.items[0].views, 2);
  assert.equal(visible.items[0].title, null);
  console.log("PASS company detail deduplication, visibility, membership and reporting");
}
verify().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
