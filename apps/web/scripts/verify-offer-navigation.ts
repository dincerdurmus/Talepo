import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  conversationOfferHref, outgoingListHref, outgoingPage, outgoingSelection,
} from "../src/lib/offer/offer-navigation";

const offer = {
  id: "offer-1", status: "SUBMITTED", companyId: null, submittedById: "seller",
  isModerationHidden: false,
  request: { id: "request-1", createdById: "buyer", isModerationHidden: false, deletedAt: null },
};
const buyer = { userId: "buyer", workspaceId: null, offer };
const seller = { userId: "seller", workspaceId: null, offer };
const firmOffer = { ...offer, companyId: "firm" };
assert.equal(conversationOfferHref(buyer), "/panel/gelen-teklifler/request-1?teklif=offer-1");
assert.equal(conversationOfferHref(seller), "/panel/teklifler?durum=tumu&teklif=offer-1");
assert.equal(conversationOfferHref({ ...seller, workspaceId: "firm" }), null);
assert.equal(conversationOfferHref({ ...seller, offer: firmOffer }), null);
assert.equal(conversationOfferHref({ ...seller, offer: firmOffer, workspaceId: "other" }), null);
assert.equal(conversationOfferHref({ userId: "member", offer: firmOffer, workspaceId: "firm" }), conversationOfferHref(seller));
assert.equal(conversationOfferHref({ ...buyer, offer: { ...offer, isModerationHidden: true } }), null);
assert.equal(conversationOfferHref({ ...buyer, offer: { ...offer, request: { ...offer.request, deletedAt: new Date() } } }), null);
assert.equal(conversationOfferHref({ ...seller, offer: { ...offer, status: "DRAFT" } }), null);

const rows = Array.from({ length: 107 }, (_, i) => ({ id: String(i + 1) }));
assert.equal(outgoingPage(rows, null).ids.length, 50);
assert.equal(outgoingPage(rows, "50", "2").page, 1);
assert.equal(outgoingPage(rows, "51").page, 2);
assert.equal(outgoingPage(rows, "107").page, 3);
assert.deepEqual(outgoingPage(rows, null, "999").ids, rows.slice(100).map(row => row.id));
assert.equal(outgoingPage(rows, null, "-2").page, 1);
assert.deepEqual(outgoingPage([], null), { ids: [], page: 1, pageCount: 1 });
assert.equal(outgoingListHref("unread", true, false), "/panel/teklifler?gorunum=arsiv");
assert.equal(outgoingListHref("sent", false, true, 2), "/panel/teklifler?durum=gonderilen&liste=kart&sayfa=2");
assert.equal(outgoingListHref("all", false, false), "/panel/teklifler");

const selected = { id: "a", status: "SUBMITTED", negotiations: [] };
const unread = { filter: "unread" as const, explicit: true };
assert.deepEqual(outgoingSelection(selected, unread, false, new Set(), new Set()), {
  activeFilter: "all", targetArchive: false, redirect: true,
});
assert.equal(outgoingSelection(selected, unread, false, new Set(), new Set(["a"])).redirect, false);
assert.equal(outgoingSelection(null, unread, true, new Set(), new Set()).activeFilter, "all");
const read = (path: string) => readFileSync(join(__dirname, "../src", path), "utf8");
const detail = read("app/panel/talepler/[id]/page.tsx");
const form = read("app/panel/talepler/[id]/teklif/page.tsx");
assert.match(detail, /!requestOpenForOffers && existingOffer\?\.status !== "ACCEPTED"/);
assert.match(detail, /Talebimi yönet/);
assert.match(form, /!requestOpenForOffers && existingOffer\?\.status !== "ACCEPTED".*?redirect\(/s);
assert.match(read("components/panel/IncomingOfferInboxFilters.tsx"), /filter: "all",\s*archiveView: true/);
const workspace = read("components/panel/IncomingOfferWorkspace.tsx");
assert.match(read("app/panel/gelen-teklifler/[requestId]/page.tsx"), /initialOfferId=\{highlightOfferId\}/);
assert.match(workspace, /key=\{selected.card.id\}/);
assert.match(workspace, /active=\{mobileView === "detail"\}/);
assert.match(workspace, /tur: offerId === initialOfferId \? highlightNegotiationId : null/);
console.log("PASS — conversation links, seller paging, filters, archive, closed requests");
