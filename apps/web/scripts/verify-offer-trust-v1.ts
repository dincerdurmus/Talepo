import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OfferCompareToggle } from "../src/components/panel/OfferCompareToggle";
import { compareOffersByCompleteness } from "../src/lib/offer/offer-completeness";
import { emptyTrustSummary } from "../src/lib/offer/deal-review";
import { formatOfferMoney } from "../src/lib/offer/budget-offer-compare";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { sellerReplyBand } from "../src/lib/offer/provider-trust";
import { providerResponseBands } from "../src/server/offer/provider-response";

assert.equal(sellerReplyBand(null), null);
assert.equal(sellerReplyBand(-1), null);
assert.equal(sellerReplyBand(Number.NaN), null);
assert.equal(sellerReplyBand(0), "1 saatten kısa");
assert.equal(sellerReplyBand(3600), "1–4 saat");
assert.equal(sellerReplyBand(72 * 3600), "3 gün ve üzeri");

const prices = [
  { amount: 152.25, currency: "USD" },
  { amount: 140.5, currency: "TRY" },
];
const ranked = compareOffersByCompleteness(prices);
assert.equal(ranked[0].currency, "USD", "never compare nominal prices across currencies");
assert.equal(compareOffersByCompleteness(prices.map((row) => ({ ...row, currency: "TRY" })))[0].amount, 140.5);

const offers = ranked.map(({ amount, currency, completeness }, index) => ({
  card: {
    id: String(index), companyName: index === 0 ? "Firma" : null,
    submittedByName: index === 1 ? "Satıcı" : null, companyVerified: index === 0,
    status: "VIEWED", amount, currency, deliveryDays: null, mediaIds: [], conversationId: null,
    title: null, description: "Test", negotiations: [],
  },
  completeness,
  trust: index === 0
    ? { completedTransactions: 6, reviewCount: 4, averageRating: 4.5, replyBand: "1–4 saat" }
    : emptyTrustSummary(),
}));
const html = renderToStaticMarkup(createElement(OfferCompareToggle, { offers, onSelect: () => {} }));
for (const price of prices) assert.ok(html.includes(formatOfferMoney(price.amount, price.currency)));
assert.equal(html.match(/Doğrulanmış firma/g)?.length, 1);
assert.ok(html.includes("6 tamamlanan işlem") && html.includes("4,5 / 5 · 4 değerlendirme"));
assert.ok(html.includes("Henüz alıcı değerlendirmesi yok") && !html.includes("0,0 / 5"));
assert.ok(html.includes("1–4 saat") && html.includes("Yeterli veri yok"));
const noData = renderToStaticMarkup(createElement(OfferCompareToggle, {
  offers: offers.map((row) => ({ ...row, trust: emptyTrustSummary() })), onSelect: () => {},
}));
assert.ok(!noData.includes("Karşı teklife yanıt"));
console.log("Offer comparison and empty states passed.");

async function runLocalDatabaseChecks(connectionString: string) {
  const target = new URL(connectionString);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.port, "58565");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`CREATE TEMP TABLE "Request" (
        id text, "createdById" text, "isModerationHidden" boolean, "deletedAt" timestamp
      ) ON COMMIT DROP`;
      await tx.$executeRaw`CREATE TEMP TABLE "Offer" (
        id text, "companyId" text, "submittedById" text, "requestId" text,
        "isModerationHidden" boolean, status text
      ) ON COMMIT DROP`;
      await tx.$executeRaw`CREATE TEMP TABLE "OfferNegotiation" (
        id text, "offerId" text, "requestId" text, "proposedByUserId" text,
        "proposedBySide" text, status text, "createdAt" timestamp, "respondedAt" timestamp
      ) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "Request" SELECT i::text, i::text, false, NULL FROM generate_series(1,5) i`;
      await tx.$executeRaw`INSERT INTO "Offer"
        SELECT id, 'actor', 'actor', id, false, 'VIEWED' FROM "Request"`;
      await tx.$executeRaw`INSERT INTO "OfferNegotiation"
        SELECT id, id, id, id, 'BUYER', 'SUPERSEDED', timestamp '2026-01-01',
               timestamp '2026-01-01' + interval '1 hour' * id::int FROM "Request"`;
      const now = new Date("2026-01-03T00:00:00Z");
      const read = () => providerResponseBands(tx, ["actor"], ["actor"], now);
      const expected = [{ provider: "actor", company: true, replyBand: "1–4 saat" }];
      assert.deepEqual(await read(), expected);
      assert.deepEqual(await providerResponseBands(tx, ["actor"], [], now), []);
      assert.deepEqual(await providerResponseBands(tx, [], ["actor"], now), expected);
      assert.deepEqual(await providerResponseBands(tx, [], ["actor"], new Date("2026-06-01")), []);
      await tx.$executeRaw`INSERT INTO "OfferNegotiation" SELECT i::text, '1','1','1',
        'BUYER','ACCEPTED',timestamp '2025-12-25',timestamp '2025-12-28' FROM generate_series(10,20) i`;
      assert.deepEqual(await read(), expected, "one buyer cannot skew the median");
      await tx.$executeRaw`UPDATE "Offer" SET "companyId" = NULL WHERE id = '5'`;
      assert.deepEqual(await read(), [], "individual and company counts cannot be mixed");
      await tx.$executeRaw`UPDATE "Offer" SET "companyId" = NULL`;
      assert.deepEqual(await read(), [{ ...expected[0], company: false }]);
      await tx.$executeRaw`UPDATE "Offer" SET "isModerationHidden" = true WHERE id = '5'`;
      assert.deepEqual(await read(), []);
      await tx.$executeRaw`UPDATE "Offer" SET "isModerationHidden" = false`;
      await tx.$executeRaw`UPDATE "OfferNegotiation" SET status = 'CANCELLED' WHERE id = '5'`;
      assert.deepEqual(await read(), []);
      await tx.$executeRaw`UPDATE "OfferNegotiation" SET status = 'REJECTED', "proposedBySide" = 'PROVIDER' WHERE id = '5'`;
      assert.deepEqual(await read(), []);
    });
    console.log("Provider reply privacy and SQL checks passed.");
  } finally {
    await db.$disconnect();
  }
}

if (process.env.TALEPO_TRUST_TEST_URL) {
  runLocalDatabaseChecks(process.env.TALEPO_TRUST_TEST_URL).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
