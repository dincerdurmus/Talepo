import { buildIncomingRequestWorkspacePath } from "./incoming-offer-inbox";
import {
  buildOutgoingOffersPath,
  classifyOutgoingOfferInbox,
  offerMatchesOutgoingInboxFilter,
  resolveOutgoingOfferInboxFilter,
  type OutgoingOfferInboxFilter,
  type OutgoingOfferInboxInput,
} from "./outgoing-offer-inbox";

export function conversationOfferHref({
  offer, userId, workspaceId,
}: {
  userId: string;
  workspaceId: string | null;
  offer: {
    id: string;
    companyId: string | null;
    submittedById: string;
    status: string;
    isModerationHidden: boolean;
    request: {
      id: string;
      createdById: string;
      deletedAt: Date | null;
      isModerationHidden: boolean;
    };
  };
}) {
  if (offer.status === "DRAFT") return null;
  const { request } = offer;
  if (request.createdById === userId) {
    if (request.deletedAt || request.isModerationHidden || offer.isModerationHidden ||
      (!offer.companyId && offer.submittedById === userId)) return null;
    return buildIncomingRequestWorkspacePath({ requestId: request.id, teklif: offer.id });
  }
  // A participant can still read an old thread while working in a different account.
  if (offer.companyId !== workspaceId || (!workspaceId && offer.submittedById !== userId)) return null;
  return buildOutgoingOffersPath({ filter: "all", teklif: offer.id });
}

export function outgoingSelection(
  selected: (OutgoingOfferInboxInput & { id: string }) | null,
  parsed: { filter: OutgoingOfferInboxFilter; explicit: boolean },
  archive: boolean,
  archivedIds: ReadonlySet<string>,
  unreadIds: ReadonlySet<string>,
) {
  const targetArchive = selected ? archivedIds.has(selected.id) : archive;
  const bucket = selected ? classifyOutgoingOfferInbox(selected) : null;
  const resolved = resolveOutgoingOfferInboxFilter({
    requested: parsed.filter,
    explicit: parsed.explicit,
    highlightBucket: bucket,
  });
  const hidden = selected && bucket && !offerMatchesOutgoingInboxFilter(
    bucket, resolved.filter, { offerId: selected.id, unreadOfferIds: unreadIds },
  );
  const activeFilter: OutgoingOfferInboxFilter = targetArchive || hidden ? "all" : resolved.filter;
  return { targetArchive, activeFilter, redirect: targetArchive !== archive || activeFilter !== parsed.filter };
}

export function outgoingPage<T extends { id: string }>(
  rows: readonly T[],
  selectedId: string | null,
  pageParam?: string,
) {
  const size = 50;
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const selectedIndex = selectedId ? rows.findIndex(row => row.id === selectedId) : -1;
  const requested = Number(pageParam);
  const page = selectedIndex >= 0
    ? Math.floor(selectedIndex / size) + 1
    : Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pageCount) : 1;
  const offset = (page - 1) * size;
  return { page, pageCount, ids: rows.slice(offset, offset + size).map(row => row.id) };
}

// Changing tabs clears the selected card and its negotiation. Otherwise its
// deep link can immediately redirect the user back to the previous filter.
export function outgoingListHref(
  filter: OutgoingOfferInboxFilter,
  archive: boolean,
  cards: boolean,
  page = 1,
) {
  const path = buildOutgoingOffersPath({ filter: archive ? "all" : filter, archiveView: archive });
  const extra = new URLSearchParams();
  if (cards) extra.set("liste", "kart");
  if (page > 1) extra.set("sayfa", String(page));
  return extra.size ? path + (path.includes("?") ? "&" : "?") + extra : path;
}
