import assert from "node:assert/strict";
import { Prisma } from "@/generated/prisma/client";
import type { AdvisorInput } from "@/lib/maira/advisor";
import { begin, chatReview, chosen, saveReply } from "@/lib/printing/chat";
import { printCommonFields } from "@/lib/printing/handoff";
import { aggregateComparableRows, summarizeHistory } from "@/server/maira-advisor/comparables";

type Row = Parameters<typeof aggregateComparableRows>[1][number];
// Synthetic sizes only exercise exact matching. No size is a recommended standard.
const text = "1.000 adet 21 × 28 × 7 cm, 250 g kuşe, mat selefonlu ip saplı karton çanta bastırmak istiyorum.";
const product = "ip-sapli-karton-veya-kraft-canta";
const input: AdvisorInput = {
  text, category: "printing", product, details: "", quantity: "1.000 adet", answers: [],
  city: "İstanbul", delivery: "7 gün", budget: "Teklifleri görmek istiyorum",
};
const amount = (n: number) => new Prisma.Decimal(n);

function example(i: number): Row {
  const requestId = "req-" + i;
  const buyerUserId = "buyer-" + i;
  const first = 20000 + (i - 5) * 500;
  const final = first * .9;
  const terms = {
    currency: "TRY", basis: "TOTAL", amountCents: first * 100, quantity: 1000, unit: "adet",
    scope: "FULL", vat: "INCLUDED", shipping: "INCLUDED", vatRateBps: null, shippingCents: null,
  };
  return {
    buyerUserId, requestId, currency: "TRY", agreedPrice: amount(final), completedAt: new Date(3),
    request: {
      createdById: buyerUserId, rawInput: text, professionalDescription: text, companyId: null,
      discoveryProjection: { printingJob: {
        productId: product, quantity: 1000, unit: "adet", operations: ["Mat selefon"],
        city: "İstanbul", days: 7, allowPartner: false,
      } },
      budgetMax: amount(19000), budgetMin: null,
      priceObservations: [{ price: amount(19000), currency: "TRY" }],
    },
    offer: {
      submittedById: "seller-" + i, requestId, amount: amount(first), currency: "TRY", companyId: null, deliveryDays: 7,
      submittedAt: new Date(1), acceptedAt: new Date(2),
      priceObservations: [
        { requestId, sourceType: "TALEPO_OFFER", currency: "TRY", price: amount(first), metadata: { offerCostV1: terms } },
        { requestId, sourceType: "TALEPO_ACCEPTED_OFFER", currency: "TRY", price: amount(final), metadata: null },
      ],
      negotiations: [{ requestId, currency: "TRY", status: "ACCEPTED", amount: amount(final), respondedAt: new Date(2) }],
    },
  };
}

const records = Array.from({ length: 11 }, (_, i) => example(i));
const get = (opts: Partial<AdvisorInput> = {}, rows = records) => aggregateComparableRows({ ...input, ...opts }, rows);
const summary = {
  count: 11, days: 90, negotiated: 11, budget: 19000, first: 20000,
  agreed: 18000, discount: 10, low: 16875, high: 19125,
};
assert.deepEqual(get(), summary);
let chat = begin(text);
for (let i = 0; i < 8; i++) {
  const q = chatReview(chat).required;
  if (!q) break;
  chat = saveReply(chat, q, q.kind === "location" ? "İstanbul / Zeytinburnu" :
    q.kind === "time" ? "7 gün" : q.choices[0]);
}
const draft = chatReview(chat).draft;
assert(draft?.job);
const fromChat = {
  ...printCommonFields(draft.job), text: draft.text, product: chosen(chat)?.name,
  details: draft.details, answers: chat.replies.map(r => ({ question: r.prompt.label, answer: r.answer })),
};
assert.deepEqual(get(fromChat), summary);
assert.equal(get({ ...fromChat, answers: [{ question: "Üretim", answer: "İş ortağı olabilir" }] }), null);
assert.deepEqual(get({ text: text.replace("1.000 adet 21 × 28 × 7 cm, 250 g", "1000 adet 21x28x7cm, 250 gr") }), summary);
assert.equal(get({}, records.slice(0, 9)), null);
assert.equal(get({}, Array(100).fill(records[0])), null);
assert.deepEqual(get({}, [...records, ...records]), summary);
assert.equal(get({}, records.map(row => ({ ...row, offer: { ...row.offer, companyId: "dominant" } }))), null);
assert.equal(get({}, records.map(row => ({ ...row, request: { ...row.request, companyId: "dominant" } }))), null);
assert.equal(get({}, records.map((row, i) => i < 2 ? { ...row, request: { ...row.request, budgetMax: amount(23000) } } : row))?.budget, null);
// If only a floor was recorded, it cannot be advertised as a typical limit.
for (const patch of [
  { budgetMax: null, budgetMin: amount(19000) },
  { budgetMin: amount(20000) },
  { priceObservations: [{ price: amount(19000), currency: "USD" as const }] },
  { priceObservations: [] },
  { priceObservations: [...records[0].request.priceObservations, ...records[0].request.priceObservations] },
]) {
  const rows = records.map(row => ({ ...row, request: { ...row.request, ...patch } }));
  assert.deepEqual(get({}, rows), { ...summary, budget: null });
}
assert.deepEqual(get({}, records.map(row => ({
  ...row, request: { ...row.request, budgetMin: amount(12000) },
}))), summary);
for (const change of [
  { text: text.replace("21 × 28 × 7", "21 × 28 × 8") }, { text: text.replace("250 g", "300 g") },
  { text: text.replace("mat", "parlak") }, { quantity: "5.000 adet" }, { quantity: "1.000 paket" },
  { product: "kartvizit" }, { budget: "850 USD" }, { delivery: "14 gün" },
  { city: "" }, { text: "1.000 adet çanta" }, { details: "Ek işlem · Yaldız" },
  { details: "Toplam bütçe · 450 dolar" }, { budget: "500 euro" },
]) assert.equal(get(change), null, JSON.stringify(change));

function rejected(change: (row: Row) => void) {
  const rows = Array.from({ length: 10 }, (_, i) => example(i));
  assert.equal(get({}, rows)?.count, 10);
  change(rows[0]);
  assert.equal(get({}, rows), null);
}
rejected(row => { row.offer.priceObservations[0].metadata = null; });
rejected(row => { row.request.discoveryProjection = null; });
rejected(row => { row.request.rawInput = null; });
rejected(row => { row.request.professionalDescription += "\nAlternatif fiyat · Diğer boy için ayrı fiyat verin."; });
rejected(row => { row.offer.deliveryDays = 3; });
rejected(row => { row.offer.submittedAt = null; });
rejected(row => { row.offer.acceptedAt = null; });
rejected(row => { row.offer.submittedAt = new Date(4); });
rejected(row => { row.completedAt = new Date(1); });
rejected(row => { row.offer.negotiations[0].respondedAt = null; });
rejected(row => { row.offer.negotiations[0].respondedAt = new Date(5); });
rejected(row => { row.offer.priceObservations[1].price = amount(900); });
rejected(row => { row.offer.priceObservations[0].currency = "USD"; });
rejected(row => { row.offer.negotiations[0].status = "PENDING"; });
rejected(row => { row.offer.negotiations[0].amount = amount(7000); });
rejected(row => { row.offer.negotiations.length = 0; });
rejected(row => { row.offer.submittedById = row.buyerUserId; });
rejected(row => { row.offer.requestId = "other"; });
rejected(row => { row.agreedPrice = amount(7300); });
for (const patch of [{ vat: "UNKNOWN" }, { shipping: "UNKNOWN" }, { scope: "PARTIAL" }, { quantity: 500 }]) {
  rejected(row => {
    const metadata = row.offer.priceObservations[0].metadata as { offerCostV1: object };
    Object.assign(metadata.offerCostV1, patch);
  });
}

// Non-printing requests still require a matching set of technical details and
// an explicit, full-scope quantity. A different model must not join the cohort.
const phone = "1.000 adet sıfır iPhone 15 Pro 256 GB arıyorum.";
const tech = records.map(row => ({ ...row, request: { ...row.request, rawInput: phone, discoveryProjection: null } }));
assert.deepEqual(get({ category: "technology", text: phone, product: "" }, tech), summary);
assert.equal(get({ category: "technology", text: phone.replace("256", "512"), product: "" }, tech), null);
const sparse = records.map((row, i) => ({
  requestId: row.requestId, buyer: row.buyerUserId, seller: row.offer.submittedById,
  budget: i > 2 ? 5000 : null, first: 5000, agreed: i > 2 ? 4000 : 5000, negotiated: i > 2,
}));
assert.equal(summarizeHistory(sparse)?.discount, null);
assert.equal(summarizeHistory(sparse)?.budget, null);
assert.equal(summarizeHistory(sparse.map(t => ({ ...t, negotiated: true, agreed: 5500 })))?.discount, -10);
console.log("PASS Maira comparable agreements, scope, anonymity, cohorts, counterparties and negotiated medians");
