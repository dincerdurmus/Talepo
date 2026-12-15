import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { BuyerReorder, PurchaseMemory } from "../src/components/panel/my-requests/BuyerReorder";
import { nextReorderDate, reorderInterval, reusableField, reusableFields, REMINDER_SCOPE } from "../src/lib/request/reorder";
import { canWriteToDatabase } from "../src/lib/verification/db-guard";

const row = (key: string, textValue: string) => ({
  field: { key, isActive: true }, textValue, dateValue: null, jsonValue: null,
  numberValue: null, booleanValue: null,
});
for (const unsafe of [
  row("budget", "500"), row("city", "Bursa"), row("notes", "Özel bilgi"), row("contact", "Ada"),
  row("color", "250 TL"), row("material", "1000usd"), row("quantity", "0555 000 0000"),
  row("productName", "malzeme@ornek.test"), row("model", "whatsapp"), row("brand", "https://ornek.test"),
  row("productName", "Ocak 2026"), row("color", "TL500"), row("brand", "ACME Ltd."),
  row("printType", "21/12/2026"), row("brand", "TR12 1234 1234 1234 1234 1234 12"),
  row("productName", "3 hafta teslim"), row("productName", "özellik\nbilgi"),
  { ...row("color", "mavi"), jsonValue: { mode: "UNKNOWN" } },
  { ...row("color", "mavi"), dateValue: new Date() },
  { ...row("color", "mavi"), field: { key: "color", isActive: false } },
]) assert.equal(reusableField(unsafe), null);
assert.equal(reusableField(row("material", "Kuşe kâğıt"))?.value, "Kuşe kâğıt");
assert.equal(reusableField(row("dimensions", "10 × 20 cm"))?.value, "10 × 20 cm");
assert.deepEqual(reusableFields([row("model", "X"), row("model", "Y")]), []);
assert.equal(reorderInterval("60"), 60);
assert.equal(reorderInterval(0), null);
assert.equal(reorderInterval("daily"), null);
const day = 86_400_000;
assert.equal(nextReorderDate(new Date(0), 30, new Date(60 * day)).getTime(), 90 * day);
assert.equal(renderToStaticMarkup(h(PurchaseMemory)), "");
const html = renderToStaticMarkup(h(AppRouterContext.Provider, { value: {} as AppRouterInstance },
  h(BuyerReorder, { data: {
    requestId: "sample", fields: reusableFields([row("material", "Karton")]),
    savedKeys: [], saved: false, days: null, next: null,
  } }),
));
assert.match(html, /Maira bu özellikleri hatırlasın mı/);
assert.match(html, /Yeni taslak oluştur/);
assert.match(html, /Hatırlatmayı aç/);
assert.doesNotMatch(html, /Hatırlatmayı kapat/);
console.log("PASS reusable specification limits, reminder periods, explicit consent controls");

// Only an empty, disposable, local test database may be used.
async function databaseTest() {
  assert.equal(process.env.NODE_ENV, "test");
  assert.ok(canWriteToDatabase().allowed);
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/talepo_guard_test");
  assert.ok(["postgresql:", "postgres:"].includes(url.protocol) && !url.search && !url.hash);

  const { prisma: db } = await import("../src/lib/prisma");
  try {
    const { canInvitePreviousSupplier, changeReorder, loadSavedPurchases, loadReorderSettings, previousPurchase, MEMORY_SCOPE, ReorderError } =
      await import("../src/server/request/reorder");
    const { invitePreferredCompany } = await import("../src/server/request/no-offer-recovery");
    const { deliverReorderReminders } = await import("../src/server/request/reorder-reminders");
    assert.equal(await db.user.count(), 0, "Use a fresh test database");
    const buyer = { userId: "alici", companyId: null };
    const other = { userId: "diger", companyId: null };
    const now = new Date();
    await db.user.createMany({ data: ["alici", "diger"].map((id) => ({ id, membershipNumber: "test-" + id })) });
    await db.category.create({ data: { id: "cat", name: "Matbaa", slug: "printing" } });
    await db.requestForm.create({ data: {
      id: "form", name: "Matbaa", categoryId: "cat", fields: {
        create: ["quantity", "paperWeight", "color", "delivery", "budget", "brand"].map((key, sortOrder) => ({
          key, id: key, label: key, type: "SHORT_TEXT", sortOrder,
        })),
      },
    } });
    await db.company.create({ data: {
      id: "firm", name: "Örnek firma", slug: "ornek", status: "ACTIVE", createdById: other.userId,
    } });
    const old = await db.request.create({ data: {
      id: "old", createdById: buyer.userId, categoryId: "cat", formId: "form",
      title: "Çok gizli 99 TL", description: "555 000 11 22", rawInput: "Adres bilgilerim",
      professionalDescription: "Fiyat 99 TL", city: "İzmir", budgetMin: 99, budgetMax: 151,
      currency: "USD", deadlineAt: now, isUrgent: true, completedAt: now, status: "COMPLETED",
      fieldValues: { create: [
        ["quantity", "300 adet"], ["paperWeight", "120 gr"], ["color", "mavi"],
        ["delivery", "yarın"], ["budget", "99"], ["brand", "mail@ornek.test"],
      ].map(([fieldId, textValue]) => ({ fieldId, textValue })) },
    } });
    const save = { action: "save", keys: ["paperWeight", "color"] } as const;
    const use = { action: "use", keys: [...save.keys] } as const;
    const command = { action: save.action, keys: [...save.keys] };
    assert.equal((await loadReorderSettings(buyer, old.id))?.saved, false);
    assert.deepEqual(await loadSavedPurchases(buyer), []);
    assert.equal(await deliverReorderReminders(now), 0);
    assert.equal(await loadReorderSettings(other, old.id), null);
    await assert.rejects(changeReorder(other, old.id, command), ReorderError);
    await assert.rejects(changeReorder(buyer, old.id, { action: "repeat", keys: ["budget"] }, "unsafe"), ReorderError);
    await assert.rejects(changeReorder(buyer, old.id, use, "fresh"), ReorderError);
    await changeReorder(buyer, old.id, command);
    const memory = await db.idempotencyRecord.findFirstOrThrow({ where: { scope: MEMORY_SCOPE } });
    assert.doesNotMatch(memory.resourceId, /mavi|120 gr|555|gizli/);
    assert.deepEqual(await loadSavedPurchases(other), []);
    assert.deepEqual(await loadSavedPurchases({ ...buyer, companyId: "firm" }), []);
    await changeReorder(other, old.id, { action: "forget" });
    assert.deepEqual((await loadSavedPurchases(buyer))[0].fields.map((f) => f.value), ["120 gr", "mavi"]);
    await changeReorder(buyer, old.id, { action: "save", keys: ["color"] });
    await assert.rejects(changeReorder(buyer, old.id, use, "stale-edit"), ReorderError);
    await changeReorder(buyer, old.id, command);
    const [a, b] = await Promise.all([
      changeReorder(buyer, old.id, use, "retry-key"),
      changeReorder(buyer, old.id, use, "retry-key"),
    ]);
    assert.ok(a.draftId && a.draftId === b.draftId);
    const draft = await db.request.findUniqueOrThrow({ where: { id: a.draftId }, include: { fieldValues: true } });
    assert.equal(draft.status, "DRAFT");
    assert.equal(draft.isUrgent, false);
    assert.deepEqual(draft.fieldValues.map((r) => r.fieldId).sort(), ["color", "paperWeight"]);
    assert.equal(await db.request.count(), 2);
    assert.equal(await db.notification.count(), 0);
    assert.equal(await db.requestMatch.count(), 0);
    for (const item of [draft.budgetMin, draft.budgetMax, draft.publishedAt, draft.rawInput, draft.city,
      draft.deadlineAt, draft.discoveryProjection, draft.professionalDescription]) assert.equal(item, null);
    assert.doesNotMatch(draft.title + draft.description, /555|99 TL|Adres/);
    await db.requestFieldValue.updateMany({ where: { requestId: old.id, fieldId: "color" }, data: { textValue: "sarı" } });
    await assert.rejects(changeReorder(buyer, old.id, use, "stale-data"), ReorderError);
    assert.deepEqual((await loadSavedPurchases(buyer))[0].fields, []);
    await changeReorder(buyer, old.id, { action: "forget" });
    assert.deepEqual(await loadSavedPurchases(buyer), []);
    await assert.rejects(changeReorder(buyer, old.id, use, "forgot"), ReorderError);
    const repeated = await changeReorder(buyer, old.id, { action: "repeat", keys: ["quantity"] }, "no-memory");
    assert.ok(repeated.draftId);
    assert.deepEqual(await loadSavedPurchases(buyer), []);

    const offer = await db.offer.create({ data: {
      requestId: old.id, companyId: "firm", amount: 749.25, status: "ACCEPTED",
      submittedById: other.userId, description: "Örnek", acceptedAt: now,
    } });
    const deal = await db.dealOutcome.create({ data: {
      requestId: old.id, buyerUserId: buyer.userId, companyId: "firm", offerId: offer.id,
      agreedPrice: 749.25, status: "COMPLETED", buyerConfirmedAt: now, completedAt: now,
    } });
    assert.equal(await previousPurchase(buyer, draft.id), null);
    await db.dealOutcome.update({ where: { id: deal.id }, data: { confirmationLevel: "BOTH_CONFIRMED", supplierConfirmedAt: now } });
    assert.equal(Number((await previousPurchase(buyer, draft.id))?.agreedPrice), 749.25);
    assert.equal(await previousPurchase(other, draft.id), null);
    assert.equal(await previousPurchase(buyer, draft.id, true), null);
    await db.request.update({ where: { id: draft.id }, data: { status: "PUBLISHED", publishedAt: now } });
    assert.equal((await previousPurchase(buyer, draft.id, true))?.company?.id, "firm");
    assert.equal(await canInvitePreviousSupplier(buyer.userId, draft.id, "firm"), false);
    await db.company.update({ where: { id: "firm" }, data: {
      planTier: "PROFESSIONAL", categories: { create: { categoryId: "cat" } },
      members: { create: { userId: other.userId, status: "ACTIVE", role: "OWNER" } },
    } });
    assert.equal(await canInvitePreviousSupplier(buyer.userId, draft.id, "firm"), true);
    assert.equal(await invitePreferredCompany(other.userId, draft.id, "firm"), false);
    assert.equal(await invitePreferredCompany(buyer.userId, draft.id, "firm"), true);
    assert.equal(await invitePreferredCompany(buyer.userId, draft.id, "firm"), false);
    assert.equal(await canInvitePreviousSupplier(buyer.userId, draft.id, "firm"), false);
    const invite = await db.notification.findFirstOrThrow({ where: { userId: other.userId, requestId: draft.id } });
    assert.doesNotMatch(invite.message, /749|555|Adres/);
    await db.offer.update({ where: { id: offer.id }, data: { isModerationHidden: true } });
    assert.equal(await previousPurchase(buyer, draft.id), null);

    await changeReorder(buyer, old.id, { action: "remind", days: 30 });
    const schedule = await db.idempotencyRecord.findFirstOrThrow({ where: { scope: REMINDER_SCOPE } });
    const due = (n: number) => new Date(schedule.createdAt.getTime() + n * day);
    assert.equal(await deliverReorderReminders(due(29)), 0);
    const sent = await Promise.all([deliverReorderReminders(due(30)), deliverReorderReminders(due(30))]);
    assert.equal(sent[0] + sent[1], 1);
    assert.equal(await deliverReorderReminders(due(59)), 0);
    assert.equal(await deliverReorderReminders(due(95)), 1);
    assert.equal(await db.notification.count({ where: { userId: buyer.userId, requestId: old.id } }), 2);
    await changeReorder(buyer, old.id, { action: "remind", days: 60 });
    assert.equal(await deliverReorderReminders(due(45)), 0);
    await changeReorder(buyer, old.id, { action: "cancel" });
    assert.equal(await deliverReorderReminders(due(999)), 0);
    assert.deepEqual(await loadSavedPurchases(buyer), []);

    // The calculator stores product answers outside the category form. The
    // exact customer flow must recover only approved labels and technical data.
    const { createTextOnlyState } = await import("../src/lib/request-composer");
    const { buildDiscoveryProjectionFromState } = await import("../src/lib/discovery");
    const { resolveCreateProjection } = await import("../src/lib/discovery/server-authority");
    const rawInput = "İstanbul Zeytinburnu'nda 10.000 adet 20x15x5 cm tek renk baskılı kraft kutu istiyorum. Bütçe 100.000 TL.";
    const discoveryProjection = buildDiscoveryProjectionFromState(createTextOnlyState(rawInput));
    const projection = resolveCreateProjection({
      rawInput, description: rawInput, fields: [], category: { slug: "printing" }, discoveryProjection,
    }).projection!;
    await db.request.create({ data: {
      id: "kraft", createdById: buyer.userId, categoryId: "cat", formId: "form",
      status: "COMPLETED", title: "Gizli bilgi", description: "Özel adres",
      rawInput, city: "İstanbul", discoveryProjection: projection,
      fieldValues: { create: [{ fieldId: "quantity", textValue: "10000 adet" }] },
    } });
    const settings = await loadReorderSettings(buyer, "kraft");
    assert.equal(settings?.fields.find((f) => f.key === "productName")?.value, "kraft kutu");
    assert.equal(settings?.fields.find((f) => f.key === "boxPrintCoverage")?.value, "Tek renk");
    const kraft = await changeReorder(buyer, "kraft", {
      action: "repeat", keys: ["productName", "boxPrintCoverage", "quantity"],
    }, "fresh-box");
    const box = await db.request.findUniqueOrThrow({ where: { id: kraft.draftId }, include: { fieldValues: true } });
    assert.equal(box.title, "Tek renk baskılı kraft kutu");
    assert.equal(box.description, box.title);
    assert.equal(box.rawInput, null);
    assert.equal(box.city, null);
    assert.equal(box.discoveryProjection, null);
    assert.deepEqual(box.fieldValues.map((r) => r.textValue), ["10000 adet"]);
    const plain = await changeReorder(buyer, "kraft", { action:"repeat", keys:["productName"] }, "without-print");
    assert.equal((await db.request.findUniqueOrThrow({ where:{ id: plain.draftId } })).title, "Kraft kutu");
    await db.request.update({ where: { id: "kraft" }, data: { discoveryProjection: {
      ...projection, attributes: { ...projection.attributes, boxPrintCoverage: "İç / dış baskı" },
    } } });
    const both = await changeReorder(buyer, "kraft", {
      action: "repeat", keys: ["productName", "boxPrintCoverage"],
    }, "two-sided");
    assert.equal((await db.request.findUniqueOrThrow({ where: { id: both.draftId } })).title, "İç ve dış baskılı kraft kutu");
    await db.request.update({ where: { id: "kraft" }, data: { discoveryProjection: {
      ...projection, attributes: { productType: "kraft kutu fiyat 500 TL", boxPrintCoverage: "Adres bilgisi" },
    } } });
    assert.deepEqual((await loadReorderSettings(buyer, "kraft"))?.fields.map((field) => field.key), ["quantity"]);
    console.log("PASS kraft reorder retains only explicitly selected catalog product, print and quantity");

    // Exercise both HTTP writes with a disposable session. No real account or token.
    const local = createRequire(import.meta.url);
    mock.method(local("next-auth/next"), "getServerSession", async () => ({ user: { id: buyer.userId } }));
    mock.method(local("next/headers"), "cookies", async () => ({ get: () => undefined }));
    const { POST } = await import("../src/app/api/buyer/reorder/route");
    const { PATCH } = await import("../src/app/api/requests/[id]/route");
    const start = () => new Request("http://localhost/api/buyer/reorder", {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": "route-check" },
      body: JSON.stringify({ requestId: old.id, action: "repeat", keys: ["quantity"], userId: other.userId }),
    });
    const response = await POST(start());
    assert.equal(response.status, 200);
    const via = await response.json();
    const editable = await db.request.findUniqueOrThrow({ where: { id: via.draftId } });
    assert.equal(editable.createdById, buyer.userId);
    assert.equal(editable.status, "DRAFT");
    await db.user.update({ where: { id: buyer.userId }, data: { moderationRestrictedUntil: due(15) } });
    assert.equal((await POST(start())).status, 403);
    const blocked = await PATCH(new Request("http://localhost/api/requests/" + editable.id, {
      method: "PATCH", body: JSON.stringify({}),
    }), { params: Promise.resolve({ id: editable.id }) });
    assert.equal(blocked.status, 403);
    assert.equal((await db.request.findUniqueOrThrow({ where: { id: editable.id } })).status, "DRAFT");
    await db.user.update({ where: { id: buyer.userId }, data: { moderationRestrictedUntil: null } });
    mock.restoreAll();

    const workspace = { ...buyer, companyId: "firm" };
    await db.request.update({ where: { id: old.id }, data: { companyId: "firm" } });
    await db.companyMember.create({ data: { ...workspace, role: "VIEWER", status: "ACTIVE" } });
    await assert.rejects(changeReorder(workspace, old.id, command), ReorderError);
    await db.companyMember.updateMany({ where: workspace, data: { role: "MEMBER" } });
    await changeReorder(workspace, old.id, command);
    await changeReorder(workspace, old.id, { action: "remind", days: 30 });
    assert.equal((await loadSavedPurchases(workspace)).length, 1);
    assert.deepEqual(await loadSavedPurchases(buyer), []);
    await db.companyMember.updateMany({ where: workspace, data: { status: "REMOVED" } });
    assert.equal(await deliverReorderReminders(due(120)), 0);
    assert.deepEqual(await loadSavedPurchases(workspace), []);
    console.log("PASS consent, edit, revocation, race-safe drafts, scoped deal history and invitation, recurring notifications, moderation and workspace isolation");
  } finally {
    await db.$disconnect();
  }
}
if (process.env.TALEPO_VERIFY_ALLOW_DB === "1") databaseTest().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
