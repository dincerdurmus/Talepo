// Isolated regression test. Run with the empty, disposable QA PostgreSQL database.
import assert from "node:assert/strict";
import { mock } from "node:test";
import nextHeaders from "next/headers";
import { prisma as db } from "../src/lib/prisma";
import { acceptOffer, createOffer, findSupplierOfferOnRequest, rejectOffer, updateOffer } from "../src/server/offer/offer-service";
import { proposeOfferNegotiation } from "../src/server/offer/offer-negotiation-service";
import { deleteRequest } from "../src/server/request/delete-request";
import { loadBuyerIncomingOffers } from "../src/server/offer/load-buyer-incoming-offers";
import { mapIncomingOfferCardData } from "../src/lib/offer/incoming-offer-mapper";

async function main() {
  assert.equal(process.env.NODE_ENV, "test");
  const url = new URL(process.env.DIRECT_URL!);
  assert.ok(["postgresql:", "postgres:"].includes(url.protocol));
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/talepo_guard_test");
  assert.ok(!url.search && !url.hash);
  assert.equal(process.env.DATABASE_URL, process.env.DIRECT_URL);
  assert.equal(process.env.EMAIL_PROVIDER, "none");
  assert.equal(await db.user.count(), 0, "Requires an empty disposable database");
  mock.method(nextHeaders, "cookies", async () => ({ get: () => undefined }));
  await db.user.createMany({ data: ["buyer", "a", "b"].map(id => ({
    id, membershipNumber: "qa-" + id, planTier: "PROFESSIONAL" as const,
    planExpiresAt: new Date(Date.now() + 86_400_000),
  })) });
  await db.category.create({ data: { id: "cat", name: "Ambalaj", slug: "ambalaj" } });
  const request = (id: string) => db.request.create({ data: {
    id, categoryId: "cat", createdById: "buyer", description: "Baskılı kutu",
    title: "Kraft kutu", status: "PUBLISHED", expiresAt: new Date(Date.now() + 86_400_000),
  } });
  const base = { description: "Baskı ve sevkiyat dahil", amount: 99000 };
  const version = async (id: string) => {
    const offer = await db.offer.findUniqueOrThrow({ where: { id }, include: {
      negotiations: { where: { status: "PENDING" } },
    } });
    return { expectedUpdatedAt: offer.updatedAt.toISOString(), expectedPendingId: offer.negotiations[0]?.id ?? null };
  };

  const initial = await request("rollback");
  const terms = { ...base, requestId: initial.id, expectedRequestUpdatedAt: initial.updatedAt.toISOString() };
  const first = await createOffer("a", terms);
  const second = await createOffer("b", terms);
  const snapshot = await version(first.id);
  // A real database failure after the conversation insert must roll back the whole decision.
  await db.$executeRaw`ALTER TABLE "DealOutcome" ADD CONSTRAINT "simulate_failure" CHECK ("offerId" IS NULL)`;
  await assert.rejects(acceptOffer("buyer", first.id, snapshot), /simulate_failure/);
  assert.equal(await db.offer.count({ where: { status: "SUBMITTED" } }), 2);
  assert.equal(await db.request.count({ where: { status: "RECEIVING_OFFERS" } }), 1);
  assert.equal(await db.conversation.count(), 0);
  assert.equal(await db.message.count(), 0);
  assert.equal(await db.dealOutcome.count(), 0);
  await db.$executeRaw`ALTER TABLE "DealOutcome" DROP CONSTRAINT "simulate_failure"`;
  const secondSnapshot = await version(second.id);
  const decisions = await Promise.allSettled([
    acceptOffer("buyer", first.id, snapshot), acceptOffer("buyer", second.id, secondSnapshot),
  ]);
  assert.equal(decisions.filter(x => x.status === "fulfilled").length, 1);
  const won = await db.offer.findFirstOrThrow({ where: { status: "ACCEPTED" } });
  const prior = await db.dealOutcome.findUniqueOrThrow({ where: { offerId: won.id } });
  assert.equal(Number(prior.agreedPrice), 99000);
  assert.equal((await acceptOffer("buyer", won.id)).conversationId, prior.conversationId);
  assert.equal(await db.conversation.count(), 1);
  assert.equal(await db.message.count(), 1);
  assert.equal(await db.dealOutcome.count(), 1);
  assert.equal(await db.offer.count({ where: { status: "REJECTED" } }), 1);
  await assert.rejects(deleteRequest("buyer", initial.id));
  await assert.rejects(createOffer("a", terms));
  console.log("PASS rollback, single winner, idempotent acceptance and deletion guard");

  const rev = await request("revision");
  const original = await createOffer("a", { ...base, requestId: rev.id });
  const oldView = await version(original.id);
  await proposeOfferNegotiation("buyer", original.id, 95000);
  await assert.rejects(acceptOffer("buyer", original.id, oldView));
  const view = await version(original.id);
  assert.ok(view.expectedPendingId);
  await updateOffer("a", original.id, { description: "Baskı dahil değildir." });
  const readScope = async () => mapIncomingOfferCardData(
    (await loadBuyerIncomingOffers("buyer")).offers.find((offer) => offer.id === original.id)!,
  );
  const changed = await readScope();
  assert.match(changed.previousScope!, /Baskı ve sevkiyat dahil/);
  assert.equal(changed.description, "Baskı dahil değildir.");
  assert.equal((await loadBuyerIncomingOffers("b")).offers.length, 0);
  await updateOffer("a", original.id, { description: "Baskı hariç, nakliye dahildir." });
  assert.match((await readScope()).previousScope!, /Baskı dahil değildir/);
  console.log("PASS private previous scope and current scope after successive revisions");
  assert.equal(await db.offerNegotiation.count({ where: { offerId: original.id, status: "PENDING" } }), 0);
  await assert.rejects(acceptOffer("a", original.id, { ...view, negotiationId: view.expectedPendingId }));
  await assert.rejects(acceptOffer("buyer", original.id, oldView));
  await assert.rejects(rejectOffer("buyer", original.id, oldView));
  await assert.rejects(updateOffer("a", original.id, {
    description: "Önceki açıklama", expectedOfferUpdatedAt: oldView.expectedUpdatedAt,
  }));
  await db.request.update({ where: { id: rev.id }, data: { title: "Yeni başlık", updatedAt: new Date(rev.updatedAt.getTime()+1000) } });
  await assert.rejects(createOffer("b", { ...base, requestId: rev.id, expectedRequestUpdatedAt: rev.updatedAt.toISOString() }));
  console.log("PASS stale submission, stale decisions, seller edit and counter invalidation");

  const quantityRequest = await request("quantities");
  await db.requestForm.create({ data: { id: "test-form", categoryId: "cat", name: "Ambalaj",
    fields: { create: { id: "test-quantity", key: "quantity", label: "Adet", type: "SHORT_TEXT" } },
  } });
  const field = await db.requestFieldValue.create({ data: {
    requestId: quantityRequest.id, fieldId: "test-quantity", textValue: "1.500 adet",
  } });
  const full = {
    ...base, requestId: quantityRequest.id, amount: 5000,
    cost: { amountCents: 500000, scope: "FULL", basis: "TOTAL", quantity: 500, unit: "adet",
      vat: "INCLUDED", vatRateBps: null, shipping: "INCLUDED", shippingCents: null, currency: "TRY" },
  };
  await assert.rejects(createOffer("a", full), /Talep edilen miktarı|talep edilen miktarı/);
  await db.requestFieldValue.update({ where: { id: field.id }, data: { textValue: "500 adet" } });
  const legacy = await createOffer("a", full);
  // Reproduce a pre-upgrade mismatch without running the new request-change guard.
  await db.requestFieldValue.update({ where: { id: field.id }, data: { textValue: "1.500 adet" } });
  await assert.rejects(acceptOffer("buyer", legacy.id), /miktarı taleple uyuşmuyor/);
  await createOffer("b", { ...full, cost: { ...full.cost, scope: "PARTIAL" } });
  console.log("PASS old and new full-quantity mismatch guard, explicit partial allowed");

  const validity = await request("validity");
  await assert.rejects(createOffer("a", {
    ...base, requestId: validity.id, validUntil: new Date(Date.now() + 3 * 86400000),
  }), /bitiş gününden/);
  const quote = await createOffer("a", { ...base, requestId: validity.id, validUntil: new Date(Date.now() + 30000) });
  await db.offer.update({ where: { id: quote.id }, data: { validUntil: new Date(Date.now() - 1000) } });
  await assert.rejects(acceptOffer("buyer", quote.id), /süresi doldu/);
  await assert.rejects(updateOffer("a", quote.id, { description: "Tekrar fiyat güncelleme" }));
  assert.equal(await findSupplierOfferOnRequest("a", validity.id), null);
  const renewal = await createOffer("a", { ...base, requestId: validity.id });
  assert.notEqual(quote.id, renewal.id);
  assert.equal((await db.offer.findUniqueOrThrow({ where: { id: quote.id } })).status, "EXPIRED");
  assert.equal((await db.request.findUniqueOrThrow({ where: { id: validity.id } })).offerCount, 1);
  console.log("PASS expiry, replacement and active quote count");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  mock.restoreAll();
  await db.$disconnect();
});
