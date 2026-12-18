import assert from "node:assert/strict";
import { mock } from "node:test";
import nextHeaders from "next/headers";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initialCostFields, parseCostFields } from "../src/components/panel/OfferCostFields";
import { OfferPricePreview } from "../src/components/panel/OfferPricePreview";
import { convertedOfferAmount, offerUnitLabel } from "../src/lib/offer/offer-price-preview";
import { OfferCompareToggle } from "../src/components/panel/OfferCompareToggle";
import { mapIncomingOfferCardData } from "../src/lib/offer/incoming-offer-mapper";
import { compareOffersByCompleteness, scoreOfferCompleteness } from "../src/lib/offer/offer-completeness";
import {
  calculateOfferCost, costComparisonWarning, offerCostKey, parseOfferCents, parseOfferQuantity,
  readOfferCost, type OfferCost, type OfferTerms,
} from "../src/lib/offer/offer-cost";
import { canWriteToDatabase } from "../src/lib/verification/db-guard";

const terms: OfferTerms = {
  basis: "UNIT", currency: "TRY", quantity: 10_000, unit: "adet", amountCents: 900,
  scope: "FULL", vat: "EXCLUDED", vatRateBps: 2000, shipping: "INCLUDED", shippingCents: null,
};
function quote(changes: Partial<OfferTerms> = {}) {
  const value = calculateOfferCost({ ...terms, ...changes });
  assert.ok(value);
  return value;
}
const perUnit = quote();
const total = quote({ basis: "TOTAL", amountCents: 10_500_000, vat: "INCLUDED", vatRateBps: null });
assert.equal(perUnit.amountCents, 10_800_000);
assert.equal(total.amountCents, 10_500_000);
assert.equal(offerCostKey(perUnit), offerCostKey(total));
assert.equal(quote({ shipping: "EXCLUDED", shippingCents: 1533 }).amountCents, 10_801_533);
assert.equal(quote({ quantity: 5, amountCents: 1, vatRateBps: 1000 }).amountCents, 6);
assert.equal(quote({ shipping: "EXCLUDED", shippingCents: 0 }).chargesKnown, true);
assert.equal(quote({ vatRateBps: 0 }).chargesKnown, true);
assert.equal(quote({ vatRateBps: null }).chargesKnown, false);
assert.equal(quote({ shipping: "EXCLUDED" }).chargesKnown, false);
assert.equal(quote({ basis: "TOTAL", quantity: null, unit: null }).subtotalCents, 900);
assert.equal(parseOfferQuantity("10.000", "adet"), 10000);
assert.equal(parseOfferQuantity("0,125", "kg"), 0.125);
assert.equal(parseOfferQuantity("2,5", "adet"), null);
assert.equal(parseOfferQuantity("2,1234", "kg"), null);
assert.equal(parseOfferQuantity("0.125", "kg"), null);
assert.equal(quote({ quantity: 0.125, unit: "kg" }).subtotalCents, 113);
assert.equal(quote({ quantity: 0.125, unit: "kg" }).amountCents, 136);
assert.equal(parseOfferCents("9,99"), 999);
assert.equal(parseOfferCents("9.99"), 999);
assert.equal(parseOfferCents("105.000,01"), 10_500_001);
for (const text of ["-1", "0.125", "5,123", "10.000.4", "1e5", "10 USD", "", "1,2,3"]) {
  assert.equal(parseOfferCents(text), null);
}
for (const patch of [
  { quantity: 0 }, { quantity: 1.1 }, { quantity: null, unit: null }, { basis: "OTHER" },
  { amountCents: 0 }, { amountCents: 1e14 }, { amountCents: "123" }, { currency: "TL" },
  { unit: "unknown" }, { scope: null }, { shippingCents: 1 }, { vatRateBps: -1 },
  { vat: "INCLUDED" }, { vatRateBps: 10001 }, { arbitrary: "untrusted" },
]) assert.equal(calculateOfferCost({ ...terms, ...patch }), null);
const form = {
  ...initialCostFields, basis: "UNIT" as const, scope: "FULL" as const, quantity: "10000",
  vat: "EXCLUDED" as const, vatRate: "20", shipping: "INCLUDED" as const,
};
assert.deepEqual(parseCostFields(form, "9,00", "TRY").cost, perUnit);
assert.equal(parseCostFields({ ...form, quantity: "" }, "9", "TRY").cost, null);
assert.equal(parseCostFields({ ...form, vatRate: "20x" }, "9", "TRY").cost, null);
assert.equal(parseCostFields({ ...form, shipping: "EXCLUDED", shippingAmount: "-50" }, "9", "TRY").cost, null);
// The live price preview uses the same cents and quantity as the submitted quote.
const liveTotal = parseCostFields({ ...initialCostFields, quantity: "1.000" }, "35.500", "TRY").cost;
assert.ok(liveTotal);
assert.equal(offerUnitLabel(liveTotal), "35,50 TL / adet");
assert.equal(convertedOfferAmount(liveTotal), "35,50");
const liveUnit = parseCostFields({ ...initialCostFields, quantity: "1.000", basis: "UNIT" }, "35,50", "TRY").cost;
assert.ok(liveUnit);
assert.equal(liveUnit.amountCents, liveTotal.amountCents);
assert.equal(convertedOfferAmount(liveUnit), "35.500");
const liveCard = renderToStaticMarkup(h(OfferPricePreview, {
  title: "Kraft çanta", currency: "TRY", cost: liveUnit, amount: liveUnit.amountCents / 100, days: 7, responseTime: false,
}));
assert.match(liveCard, /35.500 TL/);
assert.match(liveCard, /35,50 TL \/ adet · 7 günde teslim/);
assert.match(liveCard, /Belirsiz ücretler toplama eklenmedi/);
const measured = quote({ quantity: 2.5, unit: "kg", currency: "EUR", amountCents: 850,
  shipping: "EXCLUDED", shippingCents: 100 });
assert.equal(measured.amountCents, 2650);
assert.equal(convertedOfferAmount(measured), "21,25");
assert.equal(offerUnitLabel(measured), "8,50 EUR / kg");
const measuredTotal = quote({ ...measured.terms, basis: "TOTAL", amountCents: measured.subtotalCents });
assert.equal(convertedOfferAmount(measuredTotal), "8,50");
assert.equal(offerUnitLabel(measuredTotal), "8,50 EUR / kg");
const inexact = quote({ basis: "TOTAL", amountCents: 10000, quantity: 3 });
assert.equal(offerUnitLabel(inexact), "≈ 33,33 TL / adet");
assert.equal(convertedOfferAmount(inexact), null);
assert.equal(convertedOfferAmount(quote({ basis: "TOTAL", quantity: null, unit: null })), null);
assert.equal(convertedOfferAmount(null), null);
assert.equal(offerUnitLabel(quote({ basis: "TOTAL", amountCents: 1, quantity: 100 })), "< 0,01 TL / adet");
const stored = {
  currency: "TRY", amount: "108000.00",
  priceObservations: [{ metadata: { offerCostV1: terms } }],
};
assert.deepEqual(readOfferCost(stored), perUnit);
assert.equal(readOfferCost({ ...stored, amount: "107999" }), null);
assert.equal(readOfferCost({ ...stored, currency: "USD" }), null);
assert.equal(readOfferCost({ ...stored, priceObservations: [] }), null);

function card(cost: OfferCost | null, id = "a") {
  return {
    id, cost, amount: cost ? cost.amountCents / 100 : 100, currency: cost?.terms.currency ?? "TRY",
    companyName: null, submittedByName: "Satıcı " + id, companyVerified: false,
    status: "SUBMITTED", deliveryDays: null, mediaIds: [], conversationId: null,
    title: null, description: "Kapsam bilgisi", negotiations: [],
  };
}
const rows = [card(perUnit), card(total, "b")];
assert.equal(costComparisonWarning(rows, "10.000 adet"), null);
assert.equal(costComparisonWarning([card(quote({ quantity: 0.125, unit: "kg" }))], "0,125 kg"), null);
assert.ok(costComparisonWarning(rows, "1000 adet"));
for (const other of [
  null, quote({ scope: "PARTIAL" }), quote({ scope: "UNKNOWN" }), quote({ quantity: 100 }),
  quote({ unit: "kg" }), quote({ shipping: "UNKNOWN" }), quote({ vatRateBps: null }),
  quote({ currency: "USD" }), quote({ basis: "TOTAL", quantity: null, unit: null }),
]) assert.ok(costComparisonWarning([rows[0], card(other)]));
for (const status of ["PENDING", "ACCEPTED"]) {
  assert.ok(costComparisonWarning([{ ...rows[0], negotiations: [{ status }] }, rows[1]]));
}
assert.equal(compareOffersByCompleteness(rows, false)[0].id, "a");
assert.equal(compareOffersByCompleteness(rows, true)[0].id, "b");
function render(second: OfferCost | null) {
  const offers = [rows[0], card(second, "b")].map((row) => ({ card: row, completeness: scoreOfferCompleteness(row) }));
  return renderToStaticMarkup(h(OfferCompareToggle, { offers, onSelect: () => {} }));
}
const html = render(total);
assert.equal(html.match(/En düşük toplam/g)?.length, 1);
assert.match(html, /10.000 adet ×/);
assert.match(html, /KDV %20/);
assert.match(html, /108.000/);
assert.match(html, /105.000/);
assert.match(html, /Birim maliyet/);
assert.match(html, /10,50/);
assert.match(html, /10,80/);
assert.doesNotMatch(render(null), /En düşük toplam/);
assert.doesNotMatch(render(quote({ shipping: "UNKNOWN" })), /En düşük toplam/);
console.log("PASS structured pricing, validation, currency, negotiation and comparison UI");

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
    const { createOffer, updateOffer, OfferValidationError } = await import("../src/server/offer/offer-service");
    const { getRequestOfferIntelligence, getRequestOfferIntelligenceBatch, OfferIntelligenceLookupError } =
      await import("../src/server/monetization/offer-intelligence");
    const { resolveEntitlements } = await import("../src/lib/membership/resolve-entitlements");
    const { getProductSignalDebug } = await import("../src/server/price-intelligence/price-intelligence-engine");
    const { proposeOfferNegotiation, acceptPendingNegotiation } = await import("../src/server/offer/offer-negotiation-service");
    const { recordOfferPriceObservation } = await import("../src/server/price-intelligence/record-observation");
    const { loadBuyerIncomingOffers } = await import("../src/server/offer/load-buyer-incoming-offers");
    assert.equal(await db.user.count(), 0, "Requires a fresh disposable database");
    const requestId = "req";
    const categoryId = "cat";
    await db.user.createMany({ data: ["buyer", "a", "b", "c", "d", "e", "f", "g"].map((id) => ({
      id, membershipNumber: "test-" + id, planTier: "PROFESSIONAL" as const,
      planExpiresAt: new Date(Date.now() + 86_400_000),
    })) });
    await db.category.create({ data: { id: categoryId, name: "Deneme", slug: "deneme" } });
    await db.request.create({ data: {
      id: requestId, createdById: "buyer", title: "Kraft torba", description: "Deneme",
      categoryId, status: "PUBLISHED", expiresAt: new Date(Date.now() + 86_400_000),
    } });
    const base = { requestId, description: "Kraft torba teklifi" };
    const submit = (userId: string, cost: OfferCost) =>
      createOffer(userId, { ...base, amount: cost.amountCents / 100, cost: cost.terms });
    await assert.rejects(createOffer("a", { ...base, amount: 9, cost: terms }), OfferValidationError);
    await assert.rejects(submit("a", quote({ currency: "USD" })), OfferValidationError);
    assert.equal(await db.offer.count(), 0);
    const a = await submit("a", perUnit);
    await updateOffer("a", a.id, { description: "Kraft torba güncel not" });
    await submit("b", total);
    await submit("c", perUnit);
    await submit("d", quote({ unit: "kg", quantity: 0.125 }));
    await submit("e", quote({ shipping: "UNKNOWN" }));
    await createOffer("f", { ...base, amount: 99 });
    const intelligence = (userId: string) => getRequestOfferIntelligence({ requestId, userId });
    assert.equal((await intelligence("a")).state, "INSUFFICIENT_SAMPLE");
    assert.equal((await intelligence("e")).state, "INSUFFICIENT_SAMPLE");
    assert.equal((await intelligence("f")).state, "INSUFFICIENT_SAMPLE");
    await submit("g", total);
    const stats = await intelligence("a");
    assert.equal(stats.state, "READY");
    assert.equal(stats.otherCount, 3);
    assert.equal(stats.median, 105_000);
    const { offers } = await loadBuyerIncomingOffers("buyer");
    assert.equal(offers.length, 7);
    assert.equal(mapIncomingOfferCardData(offers.find((o) => o.submittedBy.id === "d")!).cost?.amountCents, 136);
    const persisted = offers.find((row) => row.id === a.id)!;
    assert.equal(Number(persisted.amount), 108_000);
    assert.deepEqual(mapIncomingOfferCardData(persisted).cost, perUnit);
    assert.equal(await db.priceObservation.count(), 7);
    const market = await getProductSignalDebug({ categoryId });
    assert.equal(market.signals.length, 1);
    assert.equal(market.signals[0].count, 1);
    assert.equal(market.signals[0].avgPrice, 99);
    await proposeOfferNegotiation("buyer", a.id, 104_999.75);
    await acceptPendingNegotiation("a", a.id);
    await recordOfferPriceObservation(a.id);
    const signal = await db.priceObservation.findUniqueOrThrow({
      where: { idempotencyKey: "TALEPO_ACCEPTED_OFFER:" + a.id },
    });
    assert.equal(Number(signal.price), 104_999.75);
    const closed = (await loadBuyerIncomingOffers("buyer")).offers.find((row) => row.id === a.id)!;
    const closedRow = mapIncomingOfferCardData(closed);
    assert.deepEqual(closedRow.cost, perUnit);
    assert.ok(costComparisonWarning([closedRow]));
    assert.equal((await getProductSignalDebug({ categoryId })).signals.length, 1);
    console.log("PASS transactional creation, buyer readback, negotiated price and isolated price statistics");

    // Same currency, different requests and cohorts. Neither the viewer nor
    // another request may supply the third price for a thin cohort.
    await db.request.createMany({ data: ["legacy", "thin", "own"].map(id => ({
      id, categoryId, createdById: id === "own" ? "a" : "buyer",
      title: id, description: id, status: "PUBLISHED" as const,
    })) });
    await db.offer.createMany({ data: ["legacy", "thin"].flatMap(id =>
      ["a", "b", "c", "d"].map((user, index) => ({
        requestId: id, submittedById: user, description: "Teklif",
        amount: [99, 20, 30, 40][index]!, status: "SUBMITTED" as const,
        currency: id === "thin" && user === "d" ? "USD" as const : "TRY" as const,
      })),
    ) });
    const entitlements = await resolveEntitlements("a", { preferUserSubject: true });
    const batch = await getRequestOfferIntelligenceBatch({
      entitlements, requestIds: ["legacy", requestId, "thin", "own", "missing", "legacy"],
    });
    assert.equal(batch.size, 5);
    const unavailable = batch.get("missing");
    assert.ok(unavailable instanceof OfferIntelligenceLookupError && unavailable.code === "NOT_FOUND");
    for (const id of [requestId, "legacy", "thin", "own"]) {
      assert.deepEqual(batch.get(id), await getRequestOfferIntelligence({ userId: "a", requestId: id }));
    }
    assert.deepEqual(batch.get(requestId), stats, "Negotiation must not change the original quote cohort");
    const thin = batch.get("thin");
    assert.ok(thin && !(thin instanceof OfferIntelligenceLookupError));
    assert.equal(thin.otherCount, 2);
    for (const [id, state, median] of [
      ["legacy", "READY", 30], ["thin", "INSUFFICIENT_SAMPLE", null], ["own", "NOT_APPLICABLE", null],
    ] as const) {
      const result = batch.get(id);
      assert.ok(result && !(result instanceof OfferIntelligenceLookupError));
      assert.equal(result.state, state);
      assert.equal(result.median, median);
    }
    const company = await db.company.create({ data: {
      name: "Matbaa", slug: "matbaa", createdById: "a", status: "ACTIVE",
      planTier: "PROFESSIONAL", planExpiresAt: new Date(Date.now() + 86_400_000),
      members: { create: { userId: "a", role: "OWNER", status: "ACTIVE" } },
    } });
    const workspace = await resolveEntitlements("a", { companyId: company.id });
    assert.equal(workspace.subject.type, "company");
    const separate = await getRequestOfferIntelligenceBatch({
      entitlements: workspace, requestIds: ["legacy", "thin"],
    });
    for (const result of separate.values()) {
      assert.ok(!(result instanceof OfferIntelligenceLookupError));
      assert.equal(result.state, "LOCKED_OWN_OFFER", "Personal quote must not grant company access");
    }
    console.log("PASS batch privacy, currencies, legacy cohorts, missing requests and single lookup parity");
  } finally {
    mock.restoreAll();
    await db.$disconnect();
  }
}

if (process.env.TALEPO_OFFER_COST_TEST_URL) {
  verifyLocal(process.env.TALEPO_OFFER_COST_TEST_URL).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
