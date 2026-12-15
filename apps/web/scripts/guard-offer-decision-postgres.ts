// Only for a fresh, disposable, loopback talepo_guard_test database.
import assert from "node:assert/strict";
import { mock } from "node:test";
import nextHeaders from "next/headers";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OfferAcceptanceReview } from "../src/components/panel/OfferAcceptanceReview";
import { classifyOutgoingOfferInbox } from "../src/lib/offer/outgoing-offer-inbox";
import { resolveOfferCardStatusHeader } from "../src/lib/offer/offer-card-status";
import { resolveOfferDecisionAmount } from "../src/lib/offer/offer-compare-rail";
import { calculateOfferCost } from "../src/lib/offer/offer-cost";
import { canWriteToDatabase } from "../src/lib/verification/db-guard";
import { readOfferDecision } from "../src/server/offer/offer-decision";

const stale = (error: unknown) => error instanceof Error && "status" in error && error.status === 409;

async function run() {
  assert.equal(process.env.NODE_ENV, "test");
  assert.ok(canWriteToDatabase().allowed);
  const connection = process.env.DATABASE_URL!;
  assert.equal(process.env.DIRECT_URL, connection);
  const url = new URL(connection);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/talepo_guard_test");
  assert.ok(["postgresql:", "postgres:"].includes(url.protocol) && !url.search && !url.hash);
  mock.method(nextHeaders, "cookies", async () => ({ get: () => undefined }));
  const { prisma: db } = await import("../src/lib/prisma");
  const { acceptOffer, createOffer, rejectOffer, updateOffer } = await import("../src/server/offer/offer-service");
  const { acceptPendingNegotiation: accept, proposeOfferNegotiation: propose, rejectPendingNegotiation: reject } =
    await import("../src/server/offer/offer-negotiation-service");
  const { countSellerActionRequiredOffersForScope, countBuyerActionRequiredOffers } =
    await import("../src/lib/panel/get-panel-data");
  const { loadBuyerIncomingOffers } = await import("../src/server/offer/load-buyer-incoming-offers");
  const { mapIncomingOfferCardData } = await import("../src/lib/offer/incoming-offer-mapper");
  const future = new Date(Date.now() + 86400000);
  const past = new Date(Date.now() - 86400000);
  const buyer = "buyer";
  const seller = "seller";

  async function offer(requestId: string) {
    await db.request.create({ data: {
      id: requestId, createdById: buyer, categoryId: "cat", title: "Kraft torba", description: "Deneme",
      status: "PUBLISHED", expiresAt: future,
    } });
    const created = await createOffer(seller, {
      requestId, description: "Kraft torba, baskı dahil.", amount: 100000, validUntil: future,
    });
    return created.id;
  }
  async function version(id: string) {
    const row = await db.offer.findUniqueOrThrow({
      where: { id }, select: { updatedAt: true, negotiations: { where: { status: "PENDING" }, select: { id: true } } },
    });
    return readOfferDecision({
      expectedUpdatedAt: row.updatedAt.toISOString(), expectedPendingId: row.negotiations[0]?.id ?? null,
    });
  }
  async function price(offerId: string) {
    return Number((await db.dealOutcome.findUniqueOrThrow({ where: { offerId } })).agreedPrice);
  }

  try {
    assert.equal(await db.user.count(), 0, "Requires a fresh disposable database");
    await db.user.createMany({ data: [buyer, seller].map((id) => ({
      id, membershipNumber: "test-" + id, planTier: "PROFESSIONAL" as const, planExpiresAt: future,
    })) });
    await db.category.create({ data: { id: "cat", name: "Deneme", slug: "deneme" } });

    const id = await offer("stale");
    const initial = await version(id);
    for (const bad of [{}, { expectedUpdatedAt: initial.expectedUpdatedAt },
      { ...initial, expectedUpdatedAt: "invalid" }, { ...initial, expectedPendingId: " " }]) {
      assert.throws(() => readOfferDecision(bad), stale);
    }
    assert.throws(() => readOfferDecision(initial, true), stale);
    await propose(buyer, id, 95000, initial);
    const old = await version(id);
    await propose(seller, id, 98000, old);
    const middle = await version(id);
    await propose(buyer, id, 90000, middle);
    await assert.rejects(accept(seller, id, old), stale);
    await assert.rejects(reject(seller, id, old), stale);
    await assert.rejects(propose(seller, id, 97000, old), stale);
    await assert.rejects(acceptOffer(buyer, id, initial), stale);
    await assert.rejects(rejectOffer(buyer, id, middle), stale);
    await accept(seller, id, await version(id));
    assert.equal(await price(id), 90000);
    console.log("PASS stale tab cannot accept, reject or replace a different price");

    await db.request.update({ where: { id: "stale" }, data: { status: "CANCELLED" } });
    const cancelledRow = (await loadBuyerIncomingOffers(buyer)).offers.find((item) => item.id === id)!;
    const cancelled = mapIncomingOfferCardData(cancelledRow);
    assert.equal(classifyOutgoingOfferInbox(cancelled), "closed");
    assert.equal(resolveOfferCardStatusHeader("seller", cancelled), "İş iptal edildi");
    assert.equal(resolveOfferCardStatusHeader("buyer", cancelled), "İş iptal edildi");
    assert.equal(resolveOfferDecisionAmount(cancelled), 90000);
    assert.ok(cancelled.conversationId);
    console.log("PASS mutually cancelled work retains the price and transcript but leaves the accepted bucket");

    const revised = await offer("revised");
    const previous = await version(revised);
    await propose(buyer, revised, 95000, previous);
    const counter = await version(revised);
    await updateOffer(seller, revised, { description: "Kraft torba, baskı hariç." });
    assert.equal((await version(revised)).expectedPendingId, null);
    await assert.rejects(accept(seller, revised, counter), stale);
    await assert.rejects(acceptOffer(buyer, revised, previous), stale);
    await assert.rejects(propose(buyer, revised, 95000, previous), stale);
    await acceptOffer(buyer, revised, await version(revised));
    assert.equal(await price(revised), 100000);
    console.log("PASS revised scope invalidates old proposals and direct approval");

    const original = await offer("original");
    await propose(buyer, original, 95000, await version(original));
    await propose(seller, original, 98000, await version(original));
    await acceptOffer(buyer, original, await version(original));
    assert.equal(await price(original), 100000);
    assert.equal((await version(original)).expectedPendingId, null);

    const distinct = await offer("reject");
    await propose(buyer, distinct, 95000, await version(distinct));
    await propose(seller, distinct, 98000, await version(distinct));
    await reject(buyer, distinct, await version(distinct));
    assert.equal((await db.offer.findUniqueOrThrow({ where: { id: distinct } })).status, "SUBMITTED");
    await propose(buyer, distinct, 96000, await version(distinct));
    await propose(seller, distinct, 99000, await version(distinct));
    await rejectOffer(buyer, distinct, await version(distinct));
    assert.equal((await db.offer.findUniqueOrThrow({ where: { id: distinct } })).status, "REJECTED");
    assert.equal((await version(distinct)).expectedPendingId, null);
    console.log("PASS original and counter decisions have distinct effects");

    for (const type of ["request", "offer"]) {
      const elapsed = await offer(type);
      await propose(buyer, elapsed, 95000, await version(elapsed));
      if (type === "request") await db.request.update({ where: { id: type }, data: { expiresAt: past } });
      else await db.offer.update({ where: { id: elapsed }, data: { validUntil: past } });
      const expired = await version(elapsed);
      assert.equal(await countSellerActionRequiredOffersForScope({ userId: seller, companyId: null }), 0);
      await assert.rejects(propose(seller, elapsed, 98000, expired), /süresi doldu/);
      await assert.rejects(reject(seller, elapsed, expired), /süresi doldu/);
      await assert.rejects(accept(seller, elapsed, expired), /süresi doldu/);
      await assert.rejects(acceptOffer(buyer, elapsed, expired), /süresi doldu/);
      const row = (await loadBuyerIncomingOffers(buyer)).offers.find((item) => item.id === elapsed)!;
      const card = mapIncomingOfferCardData(row);
      assert.equal(card.status, "EXPIRED");
      assert.match(card.closedReason!, /süresi doldu/);
      assert.equal(card.updatedAt, expired.expectedUpdatedAt);
    }
    assert.equal(await countBuyerActionRequiredOffers(buyer), 0);
    console.log("PASS expired requests and offers are closed in the inbox and in decision services");

    const cost = calculateOfferCost({
      basis: "UNIT", currency: "TRY", quantity: 10000, unit: "adet", amountCents: 900,
      scope: "FULL", vat: "EXCLUDED", vatRateBps: 2000, shipping: "INCLUDED", shippingCents: null,
    });
    assert.ok(cost);
    for (const isCounter of [true, false]) {
      const html = renderToStaticMarkup(h(OfferAcceptanceReview, {
        details: { cost, title: "Torba", description: "Baskı dahil", deliveryDays: 4, validUntil: future.toISOString() },
        counter: isCounter, discardCounter: !isCounter, price: isCounter ? "98.000 TL" : "108.000 TL",
        onCancel: () => {}, onConfirm: () => {}, disabled: false,
      }));
      for (const term of ["4 günde teslim", "Baskı dahil", "Tam kapsam", "10.000 adet", "KDV %20", "Nakliye dahil", "TSİ"]) {
        assert.ok(html.includes(term), term);
      }
      assert.ok(html.includes(isCounter ? "Kabulü onayla · 98.000 TL" : "Kabulü onayla · 108.000 TL"));
      assert.equal(html.includes("Bekleyen karşı teklif iptal edilecek"), !isCounter);
    }
    console.log("PASS review shows scope, quantity, charges, delivery and selected price");
  } finally {
    await db.$disconnect();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
