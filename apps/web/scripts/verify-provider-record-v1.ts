import assert from "node:assert/strict";
import { mock } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import nextHeaders from "next/headers";
import { DealReviewPanel } from "../src/components/panel/DealReviewPanel";
import { ProviderHistoryDetails } from "../src/components/panel/ProviderHistoryDetails";
import { providerHistories, reviewFeedbackCode } from "../src/server/offer/provider-history";
import { canWriteToDatabase } from "../src/lib/verification/db-guard";

assert.equal(reviewFeedbackCode("BUYER", {}), null);
assert.equal(reviewFeedbackCode("PROVIDER", undefined), null);
assert.equal(reviewFeedbackCode("BUYER", { resolved: false, onTime: true }), "Y-N");
assert.equal(reviewFeedbackCode("BUYER", { agreedPrice: true }), "-Y-");
assert.throws(() => reviewFeedbackCode("PROVIDER", { resolved: true }), { status: 403 });
for (const malformed of ["yes", [], 1, { unknown: false }, { onTime: null }, { agreedPrice: 1 }]) {
  assert.throws(() => reviewFeedbackCode("BUYER", malformed), { status: 400 });
}
const review = (buyer: boolean) => renderToStaticMarkup(
  h(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    h(DealReviewPanel, { dealOutcomeId: "job", existingReview: null, buyer })),
);
const controls = review(true);
assert.equal(controls.match(/type="radio"/g)?.length, 9);
assert.equal(controls.match(/checked=""/g)?.length, 3);
assert.match(controls, /son soruyu atlayın/);
assert.doesNotMatch(review(false), /type="radio"/);
assert.equal(renderToStaticMarkup(h(ProviderHistoryDetails)), "");
const html = renderToStaticMarkup(h(ProviderHistoryDetails, {
  history: {
    repeat: { yes: 2, total: 6 }, onTime: { yes: 4, total: 5 },
    agreedPrice: { yes: 0, total: 5 }, resolved: null,
  },
}));
assert.match(html, /%33 · 2\/6/);
assert.match(html, /%80 · 4\/5/);
assert.match(html, /%0 · 0\/5/);
assert.match(html, /Yeterli yanıt yok/);
console.log("PASS buyer-only optional feedback, validation and history rendering");

// Integration path requires an explicitly opted-in, empty disposable database.
// Only the Next cookie jar is simulated. Use the actual review write transaction.
async function verifyLocal(connection: string) {
  assert.equal(process.env.NODE_ENV, "test");
  assert.ok(canWriteToDatabase().allowed);
  const url = new URL(connection);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/talepo_guard_test");
  assert.ok(["postgresql:", "postgres:"].includes(url.protocol) && !url.search && !url.hash);
  assert.equal(process.env.DATABASE_URL, connection);
  assert.equal(process.env.DIRECT_URL, connection);
  mock.method(nextHeaders, "cookies", async () => ({ get: () => undefined }));
  const { prisma: db } = await import("../src/lib/prisma");
  try {
    const { createDealReview } = await import("../src/server/offer/deal-review-service");
    const { loadProviderTrustSummaries } = await import("../src/server/offer/trust-summary");
    const { loadBuyerIncomingOffers } = await import("../src/server/offer/load-buyer-incoming-offers");
    const { getPublicCompanyProfile, getConversationCounterpartProfile, resolvePublicProfileByUserId } =
      await import("../src/server/profile/public-profile-service");
    assert.equal(await db.user.count(), 0, "Requires a fresh, disposable database");
    const day = 86_400_000;
    const now = Date.now();
    const seller = "seller";
    const buyers = ["a", "b", "c", "d", "e"];
    await db.user.createMany({ data: [...buyers, seller].map(id => ({ id, membershipNumber: "test-" + id })) });
    await db.category.create({ data: { id: "cat", name: "Deneme", slug: "deneme" } });
    await db.company.create({ data: {
      id: seller, name: "Deneme", slug: "deneme", status: "ACTIVE", isVerified: true,
      createdById: seller, members: { create: { userId: seller, role: "OWNER", status: "ACTIVE" } },
    } });
    async function complete(id: string, buyer: string, days = 2, companyId: string | null = seller) {
      const completedAt = new Date(now - days * day);
      await db.request.create({ data: {
        id, categoryId: "cat", title: "Talep", description: "Deneme", status: "COMPLETED",
        completedAt, createdById: buyer,
      } });
      await db.offer.create({ data: {
        id, requestId: id, description: "Deneme", amount: 100, status: "ACCEPTED",
        companyId, submittedById: seller,
      } });
      await db.dealOutcome.create({ data: {
        id, requestId: id, offerId: id, buyerUserId: buyer, companyId, status: "COMPLETED",
        completedAt, buyerConfirmedAt: completedAt, supplierConfirmedAt: completedAt,
        confirmationLevel: "BOTH_CONFIRMED",
      } });
    }
    const rate = (dealOutcomeId: string, userId: string, fulfilment?: unknown) =>
      createDealReview({ dealOutcomeId, userId, rating: 4, fulfilment });
    const history = (when = new Date(now)) => providerHistories(db, [seller], [seller], when);
    const summaries = () => loadProviderTrustSummaries({ personalUserIds: [seller], companyIds: [seller] });

    for (const id of buyers) {
      await complete(id, id);
      if (id === "a") {
        await assert.rejects(rate(id, seller, { onTime: true }), { status: 403 });
        await assert.rejects(rate(id, "c", { onTime: true }), { status: 403 });
        await assert.rejects(rate(id, id, { resolved: "yes" }), { status: 400 });
        assert.equal(await db.dealReview.count(), 0);
      }
      const feedback = { onTime: true, agreedPrice: id !== "e", ...(id === "a" ? {} : { resolved: true }) };
      const review = await rate(id, id, feedback);
      assert.ok(!("fulfilment" in review));
      await assert.rejects(rate(id, id, { resolved: true }), /zaten kaydedildi/);
      if (id !== "e") {
        await rate(id, seller);
        assert.deepEqual(await history(), [], "fewer than five buyers");
      }
    }
    assert.equal(await db.idempotencyRecord.count({ where: { scope: "deal.review.fulfilment.v1" } }), 5);
    assert.deepEqual(await history(), [{
      company: true, provider: seller, history: {
        repeat: { yes: 0, total: 5 }, onTime: null, agreedPrice: null, resolved: null,
      },
    }], "unpaired answers remain blind");
    assert.deepEqual((await history(new Date(now + 12 * day)))[0].history, {
      repeat: { yes: 0, total: 5 }, onTime: { yes: 5, total: 5 },
      agreedPrice: { yes: 4, total: 5 }, resolved: null,
    }, "exactly 14 days after completion");
    await rate("e", seller);
    // Review an earlier transaction later. Each metric follows its latest answer.
    await complete("again", "a", 3);
    await rate("again", "a", { onTime: false, resolved: false });
    await rate("again", seller);
    await complete("individual", "b", 1, null);
    await complete("legacy", "c", 366);
    await complete("one-sided", "c");
    await db.dealOutcome.update({ where: { id: "one-sided" }, data: { buyerConfirmedAt: null } });
    await assert.rejects(rate("one-sided", "c"), /onaylanan/);
    const summary = await summaries();
    assert.equal(summary.personal.get(seller)?.completedTransactions, 1);
    assert.equal(summary.personal.get(seller)?.history, undefined);
    assert.equal(summary.company.get(seller)?.completedTransactions, 7);
    assert.deepEqual(summary.company.get(seller)?.history, {
      repeat: { yes: 1, total: 5 }, onTime: { yes: 4, total: 5 },
      agreedPrice: { yes: 4, total: 5 }, resolved: { yes: 4, total: 5 },
    }, "one vote per buyer and metric, no mixing company and personal offers");
    assert.deepEqual(await providerHistories(db, [seller], []), []);
    assert.deepEqual(await history(new Date(now + 365 * day)), []);
    const verified = async () => (await loadBuyerIncomingOffers("e")).offers[0].company?.isVerified;
    assert.equal(await verified(), true);
    await db.company.create({ data: {
      id: "elsewhere", name: "Farklı", slug: "farkli", status: "ACTIVE", createdById: seller,
    } });
    await db.conversation.create({ data: {
      id: "talk", offerId: "e", participants: { create: [{ userId: "e" }, { userId: seller }] },
    } });
    const opts = { conversationId: "talk" };
    const profile = await getConversationCounterpartProfile("e", "talk");
    assert.equal(profile.kind, "company");
    assert.deepEqual(profile.providerHistory, summary.company.get(seller)?.history);
    assert.deepEqual(profile.verifiedIndicators, ["Doğrulanmış firma"]);
    assert.equal((await getConversationCounterpartProfile(seller, "talk")).providerHistory, undefined);
    await assert.rejects(getPublicCompanyProfile("e", "elsewhere", opts), { status: 404 });
    await assert.rejects(getPublicCompanyProfile("b", seller, opts), { status: 404 });
    await assert.rejects(getPublicCompanyProfile("e", seller, { ...opts, representativeUserId: "a" }), { status: 404 });
    await assert.rejects(resolvePublicProfileByUserId("e", "a", "talk"), { status: 404 });
    await db.company.update({ where: { id: seller }, data: { status: "SUSPENDED" } });
    assert.equal(await verified(), false);
    assert.deepEqual((await getPublicCompanyProfile("e", seller, opts)).verifiedIndicators, []);
    await db.offer.update({ where: { id: "e" }, data: { isModerationHidden: true } });
    assert.deepEqual(await history(), [], "hidden trades cannot provide enough buyers");
    for (const id of buyers) {
      const job = id === "b" ? "individual" : "personal-" + id;
      if (id !== "b") await complete(job, id, 1, null);
      await rate(job, id, { agreedPrice: true });
      await rate(job, seller);
    }
    assert.deepEqual((await summaries()).personal.get(seller)?.history, {
      repeat: { yes: 0, total: 5 }, onTime: null, resolved: null,
      agreedPrice: { yes: 5, total: 5 },
    }, "personal records stay separate even if the seller has a company");
    await db.user.update({ where: { id: "e" }, data: { deletedAt: new Date() } });
    assert.deepEqual(await history(), [], "deleted buyer accounts do not contribute");
    console.log("PASS PostgreSQL review permissions, receipts, blind period, threshold and attribution");
  } finally {
    mock.restoreAll();
    await db.$disconnect();
  }
}

if (process.env.TALEPO_PROVIDER_TEST_URL) {
  verifyLocal(process.env.TALEPO_PROVIDER_TEST_URL).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
