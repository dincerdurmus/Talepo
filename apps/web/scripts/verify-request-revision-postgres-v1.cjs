// node --import tsx scripts/verify-request-revision-postgres-v1.cjs
// Disposable, empty, local database only. The Next cookie store is the only service stub.
const assert = require("node:assert/strict");
const { mock } = require("node:test");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.TALEPO_VERIFY_ALLOW_DB, "1");
assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
assert.ok(require("../src/lib/verification/db-guard").canWriteToDatabase().allowed);
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/talepo_guard_test");
assert.ok(!url.search && !url.hash);
const { prisma: db } = require("../src/lib/prisma");
const { parseAvailableRequestInput: parse } = require("../src/server/request/parse-available-request");
const { createRequest } = require("../src/server/request/create-request");
const { updateRequest } = require("../src/server/request/update-request");
const { createOffer, acceptOffer } = require("../src/server/offer/offer-service");
const { proposeOfferNegotiation } = require("../src/server/offer/offer-negotiation-service");
const { saveCompanyPreference } = require("../src/server/company/matching-preferences");
const { appendUserNote, splitUserNote } = require("../src/lib/request/user-note");
const { trackOfferBonus } = require("../src/lib/membership/billable-offer");

async function main() {
  assert.equal(await db.user.count(), 0, "Requires a fresh local test database");
  let workspace = null;
  mock.method(require("next/headers"), "cookies", async () => ({
    get: (key) => key === "talepo_company_id" && workspace ? { value: workspace } : undefined,
  }));
  const category = { slug: "printing", name: "Matbaa ve Baskı" };
  const cat = await db.category.create({ data: category });
  await db.user.createMany({ data: ["buyer", "seller", "bulk"].map((id) => ({
    id, name: id, membershipNumber: "TEST-" + id, emailVerified: new Date(),
  })) });
  for (const id of ["seller", "bulk"]) {
    await db.company.create({ data: {
      id, createdById: id, name: id, slug: id, status: "ACTIVE", city: "İstanbul",
      planTier: "PROFESSIONAL", planExpiresAt: new Date(Date.now() + 86400000),
      members: { create: { userId: id, role: "OWNER", status: "ACTIVE" } },
      categories: { create: { categoryId: cat.id } },
    } });
  }
  assert.ok(await saveCompanyPreference(db, "bulk", "bulk", cat.id, {
    minUnits: 1000, paused: false, cities: [], specialties: [],
  }));
  const rawInput = "Baskılı kraft çanta satın almak istiyorum";
  const note = "Baskıdan önce numune onayı şart.";
  const body = {
    title: "Baskılı kraft çanta", rawInput, description: appendUserNote(rawInput, note),
    professionalDescription: appendUserNote("Baskılı kraft çanta talebi.", note),
    city: "İstanbul", budget: "25000", quantity: "500 adet", delivery: "10 gün",
    category, fields: [], publishVersion: "ai",
  };
  const requestId = (await createRequest("buyer", await parse(body))).id;
  const read = () => db.request.findUniqueOrThrow({ where: { id: requestId } });
  const version = async () => (await read()).updatedAt.toISOString();
  const notifications = (userId, type) => db.notification.count({ where: { requestId, userId, type } });
  const quote = async (quantity) => {
    workspace = "seller";
    try {
      return await createOffer("seller", {
        requestId, expectedRequestUpdatedAt: await version(), description: "Baskılı kraft çanta için teklifimiz.",
        amount: quantity * 10, deliveryDays: 5, cost: {
          currency: "TRY", basis: "UNIT", amountCents: 1000, quantity, unit: "adet", scope: "FULL",
          vat: "INCLUDED", vatRateBps: null, shipping: "INCLUDED", shippingCents: null,
        },
      });
    } finally { workspace = null; }
  };
  const quote1 = await quote(500);
  await trackOfferBonus(db, quote1.id, "seller", "seller");
  await proposeOfferNegotiation("buyer", quote1.id, 4500);
  const firstDeadline = (await read()).deadlineAt;
  const edit = async (changes, options = {}) => updateRequest("buyer", requestId, await parse({ ...body, ...changes }),
    { expectedUpdatedAt: await version(), ...options });
  const offer = () => db.offer.findUniqueOrThrow({ where: { id: quote1.id } });
  const counter = () => db.offerNegotiation.findFirstOrThrow({ where: { offerId: quote1.id } });
  assert.equal(await notifications("bulk", "NEW_REQUEST_MATCH"), 0);
  await edit({ isUrgent: true });
  assert.deepEqual((await read()).deadlineAt, firstDeadline);
  const expectedUpdatedAt = await version();
  const revision = {
    quantity: "1.500 adet", budget: "27000", delivery: "6 gün",
    fields: [{ key: "dimensions", label: "Gizli istemci etiketi", value: "12x25 cm" }],
  };
  for (const change of [
    { title: "Baskılı kraft çanta 1000 adet" }, { description: "Mat selefonlu kraft çanta istiyorum." },
    { professionalDescription: "Özel baskılı kraft çanta talebi." },
    { delivery: "3 gün" }, { budget: "29000" }, { city: "İzmir" },
    { fields: [{ key: "dimensions", label: "Ölçü", value: "12x25 cm" }] }, { quantity: "1.500 adet" },
  ]) await assert.rejects(edit(change), { code: "CONFIRM_OFFER_EXPIRY" });
  assert.equal((await offer()).status, "SUBMITTED");
  assert.equal((await counter()).status, "PENDING");
  assert.equal(await version(), expectedUpdatedAt);
  console.log("PASS unchanged terms, stable deadline, confirmation and rollback");
  async function confirm(changes) {
    const consent = await edit(changes).then(() => null, (error) => error);
    assert.equal(consent?.code, "CONFIRM_OFFER_EXPIRY");
    assert.ok(consent.offerVersion);
    return consent.offerVersion;
  }
  const previousConsent = await confirm(revision);
  await db.offer.update({ where: { id: quote1.id }, data: { status: "VIEWED" } });
  await assert.rejects(edit(revision, { offerVersion: previousConsent, expectedUpdatedAt }), { code: "STALE_REQUEST" });
  await edit(revision, { offerVersion: await confirm(revision), expectedUpdatedAt });
  assert.equal((await offer()).status, "EXPIRED");
  assert.equal((await counter()).status, "CANCELLED");
  assert.equal((await read()).status, "PUBLISHED");
  assert.equal((await read()).offerCount, 0);
  assert.equal((await db.company.findUniqueOrThrow({ where: { id: "seller" } })).bonusOfferCredits, 1);
  await assert.rejects(acceptOffer("buyer", quote1.id));
  await assert.rejects(edit({ budget: "30000" }, { expectedUpdatedAt }), { code: "STALE_REQUEST" });
  assert.equal(await db.requestMatch.count({ where: { requestId } }), 2);
  assert.equal(await notifications("bulk", "NEW_REQUEST_MATCH"), 1);
  assert.equal(await notifications("seller", "NEW_REQUEST_MATCH"), 1);
  const notices = await db.notification.findMany({ where: { requestId, userId: "seller", title: "Talep koşulları değişti" } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].message, /^Değişen alanlar: Bütçe, Miktar, Teslim süresi, Ölçü\./u);
  assert.doesNotMatch(notices[0].message, /Gizli|kraft|12x25|27000|1\.500|6 gün|numune|İstanbul/u);
  console.log("PASS 500 → 1500, seller notification, no old acceptance, counter closed and bonus restored");
  const missingNote = { ...revision, budget: "32000", description: rawInput, professionalDescription: "Baskılı kraft çanta talebi." };
  await edit(missingNote);
  for (const key of ["description", "professionalDescription"]) {
    const text = (await read())[key];
    assert.equal(splitUserNote(text).note, note);
    assert.equal(text.split(note).length, 2);
  }
  await edit(missingNote, { clearUserNote: true });
  assert.equal((await read()).description, rawInput);
  const sameVersion = await version();
  const writes = await Promise.allSettled(["33000", "34000"].map((budget) =>
    edit({ ...missingNote, budget }, { expectedUpdatedAt: sameVersion })));
  assert.equal(writes.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(writes.find((r) => r.status === "rejected").reason.code, "STALE_REQUEST");
  assert.equal(await notifications("bulk", "NEW_REQUEST_MATCH"), 1);
  assert.equal(await notifications("seller", "NEW_REQUEST_MATCH"), 1);
  const quote2 = await quote(1500);
  assert.equal(Number(quote2.amount), 15000);
  const secondRevision = { ...missingNote, quantity: "2.000 adet" };
  const offerVersion = await confirm(secondRevision);
  const race = await Promise.allSettled([
    edit(secondRevision, { offerVersion }),
    acceptOffer("buyer", quote2.id),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  const final = await db.offer.findUniqueOrThrow({ where: { id: quote2.id } });
  assert.equal(final.status, race[0].status === "fulfilled" ? "EXPIRED" : "ACCEPTED");
  console.log("PASS notes retained and removable, dedupe, stale edits, resubmission, edit vs acceptance");
}

// Distribution also starts asynchronous watchlist and opportunity checks.
// Let their database requests drain before tearing down the disposable pool.
process.once("beforeExit", () => db.$disconnect());
main().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => mock.restoreAll());
