// Use node --import tsx scripts/verify-deal-cancellation-v1.cjs in an empty, disposable local PostgreSQL database.
const assert = require("node:assert/strict");
const { mock } = require("node:test");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.TALEPO_VERIFY_ALLOW_DB, "1");
assert.equal(process.env.DATABASE_URL, process.env.DIRECT_URL);
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/talepo_guard_test");
assert.equal(url.search, "");
process.env.EMAIL_PROVIDER = "none";
delete process.env.OPENAI_API_KEY;
const { prisma: db } = require("../src/lib/prisma");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
const { acceptOffer } = require("../src/server/offer/offer-service");
const { deleteRequest, RequestDeleteNotAllowedError } = require("../src/server/request/delete-request");
const { changeArchive, archivedRequestIds } = require("../src/server/request/personal-archive");
const { cloneRequestAsDraft } = require("../src/server/request/clone-request-as-draft");
const { inviteForRequote, requoteOptions } = require("../src/server/request/requote");
const {
  confirmDealCompletion, changeDealCancellation, pendingCancellation,
} = require("../src/server/price-intelligence/deal-outcome");
const { sendMessage } = require("../src/server/message/send-message");
const { CANCELLATION_REASONS } = require("../src/lib/offer/deal-cancellation");

let who = "buyer";
const actors = ["buyer", "printer", "other"];
const reason = CANCELLATION_REASONS[0];
async function newDeal(id) {
  who = "buyer";
  await db.request.create({ data: {
    id, title: "Kraft çanta", description: "10.000 adet", createdById: who, companyId: "buyerCo",
    categoryId: "cat", status: "RECEIVING_OFFERS", publishedAt: new Date(),
    expiresAt: new Date(Date.now() + 7 * 86400000), currency: "TRY", budgetMax: 100000,
  } });
  for (const seller of ["printer", "other"]) {
    await db.offer.create({ data: {
      id: id + seller, requestId: id, description: "Kraft çanta", submittedById: seller,
      companyId: seller + "Co", amount: 96000, deliveryDays: 7, status: "SUBMITTED", submittedAt: new Date(),
    } });
  }
  await acceptOffer(who, id + "printer");
  return db.dealOutcome.findUniqueOrThrow({ where: { offerId: id + "printer" } });
}

async function main() {
  assert.equal(await db.user.count(), 0);
  mock.method(require("next/headers"), "cookies", async () => ({
    get: key => key === "talepo_company_id" && who ? { value: who + "Co" } : undefined,
  }));
  for (const id of actors) {
    await db.user.create({ data: { id, membershipNumber: "test-" + id, planTier: "PROFESSIONAL" } });
    await db.company.create({ data: {
      id: id + "Co", slug: id, name: id + "Company", createdById: id,
      members: { create: { userId: id, role: "OWNER", status: "ACTIVE" } },
      planTier: "PROFESSIONAL", status: "ACTIVE",
    } });
  }
  await db.category.create({ data: { id: "cat", slug: "printing", name: "Matbaa" } });
  for (const id of actors) await db.companyCategory.create({ data: { companyId: id + "Co", categoryId: "cat" } });
  const deal = await newDeal("req");
  const cancel = (action, proposalId) => changeDealCancellation(who, deal.id, action, { reason, proposalId });
  const conversationId = deal.conversationId;
  const loader = createLoader({
    "@/lib/prisma": { prisma: db },
    "@/lib/panel/company-workspace": require("../src/lib/panel/company-workspace"),
    "@/server/auth/require-user": { requireUser: async () => ({ id: who || "buyer" }) },
    "@/components/panel/signal/SignalActivityShell": { SignalActivityShell: "section" },
    "@/components/panel/ConversationCategoryArt": { ConversationCategoryArt: "aside" },
    "./conversation-access": require("../src/server/message/conversation-access"),
    "../notifications/create-notification": require("../src/server/notifications/create-notification"),
    "./moderate-message-image": {
      moderateMessageImage: async dataUrl => ({ ok: true, dataUrl, byteLength: 1, mimeType: "image/png" }),
    },
  });
  const page = loader("src/app/panel/mesajlar/page.tsx").default;
  const { sendImageMessages } = loader("src/server/message/send-image-message.ts");
  const photo = () => sendImageMessages(who, conversationId, { images: [{ imageDataUrl: "data:image/png;base64,YQ==" }] });
  assert.equal((await photo())[0].senderCompanyId, "buyerCo");
  who = "printer";
  assert.equal((await photo())[0].senderCompanyId, "printerCo");
  await sendMessage(who, conversationId, "Ürünleri teslim ettim.");
  await confirmDealCompletion(who, deal.id);
  who = "buyer";
  assert.equal((await page()).props.summary, "1 yazışmada yeni gelişme var.");
  await assert.rejects(deleteRequest(who, "req"), RequestDeleteNotAllowedError);
  await changeArchive(who, "req", true);
  assert.ok((await archivedRequestIds(who)).has("req"));
  assert.ok(!(await archivedRequestIds("printer")).has("req"));
  await changeArchive(who, "req", false);
  assert.ok(!(await archivedRequestIds(who)).has("req"));
  assert.equal((await db.request.findUniqueOrThrow({ where: { id: "req" } })).deletedAt, null);
  console.log("PASS company inbox, bilateral photos, protected agreement and personal archive");

  who = "other";
  await assert.rejects(cancel("REQUEST_CANCEL"));
  who = "printer";
  await assert.rejects(changeDealCancellation(who, deal.id, "REQUEST_CANCEL", { reason: "" }));
  await cancel("REQUEST_CANCEL");
  const first = await pendingCancellation(deal);
  await assert.rejects(cancel("APPROVE_CANCEL", first.id));
  who = "buyer";
  await assert.rejects(confirmDealCompletion(who, deal.id));
  await assert.rejects(cancel("WITHDRAW_CANCEL", first.id));
  await cancel("OBJECT_CANCEL", first.id);
  assert.equal(await pendingCancellation(deal), null);
  await sendMessage(who, conversationId, "Görüşmeye devam edelim.");
  await cancel("REQUEST_CANCEL");
  await cancel("WITHDRAW_CANCEL", (await pendingCancellation(deal)).id);
  who = "printer";
  await cancel("REQUEST_CANCEL");
  who = "buyer";
  await assert.rejects(cancel("APPROVE_CANCEL", first.id));
  const proposal = await pendingCancellation(deal);
  const replies = await Promise.allSettled([cancel("APPROVE_CANCEL", proposal.id), cancel("APPROVE_CANCEL", proposal.id)]);
  assert.equal(replies.filter(result => result.status === "fulfilled").length, 1);
  assert.equal((await db.request.findUniqueOrThrow({ where: { id: "req" } })).status, "CANCELLED");
  assert.equal((await db.dealOutcome.findUniqueOrThrow({ where: { id: deal.id } })).status, "CANCELLED");
  await assert.rejects(confirmDealCompletion(who, deal.id));
  await assert.rejects(sendMessage(who, conversationId, "Merhaba"));
  await assert.rejects(photo());
  console.log("PASS mutual approval, objection, withdrawal, stale response, concurrent reply and closure");

  const draft = await cloneRequestAsDraft(who, "req", { idempotencyKey: "test-requote" });
  assert.equal(await requoteOptions(who, draft.id), null);
  await db.request.update({ where: { id: draft.id }, data: {
    status: "PUBLISHED", publishedAt: new Date(), expiresAt: new Date(Date.now() + 7 * 86400000),
  } });
  const options = await requoteOptions(who, draft.id);
  assert.deepEqual(options?.firms.map(firm => firm.id), ["otherCo"]);
  await db.offer.create({ data: {
    id: "fresh", requestId: draft.id, description: "Yeni bir teklif", submittedById: "printer",
    companyId: "printerCo", amount: 98000, status: "SUBMITTED", submittedAt: new Date(),
  } });
  assert.deepEqual((await requoteOptions(who, draft.id))?.firms.map(firm => firm.id), ["otherCo"]);
  assert.equal(await db.notification.count({ where: { requestId: draft.id } }), 0);
  assert.equal(await inviteForRequote(who, draft.id, "printerCo", options.version), false);
  assert.equal(await inviteForRequote(who, draft.id, "otherCo", "stale"), false);
  const invite = () => inviteForRequote(who, draft.id, "otherCo", options.version);
  assert.equal((await Promise.all([invite(), invite()])).filter(Boolean).length, 1);
  assert.equal(await db.notification.count({ where: { requestId: draft.id } }), 1);
  assert.equal((await db.offer.findUniqueOrThrow({ where: { id: "reqother" } })).status, "REJECTED");
  assert.equal(await db.offer.count({ where: { requestId: draft.id, companyId: "otherCo" } }), 0);
  console.log("PASS new publication, explicit invitation, no duplicate or revived offers");

  const done = await newDeal("done");
  await changeArchive(who, "done", true);
  await confirmDealCompletion(who, done.id);
  who = "printer";
  const completed = await confirmDealCompletion(who, done.id);
  assert.equal(completed.status, "COMPLETED");
  await assert.rejects(changeDealCancellation(who, done.id, "REQUEST_CANCEL", { reason }));
  await sendMessage(who, done.conversationId, "Teşekkürler");
  console.log("PASS bilateral completion remains available after archive");
}

main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => { mock.restoreAll(); await db.$disconnect(); });
