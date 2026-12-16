import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import {
  IncomingOfferInboxEmpty,
  IncomingOfferInboxFilters,
} from "@/components/panel/IncomingOfferInboxFilters";
import { IncomingRequestInboxCard, IncomingRequestRow } from "@/components/panel/IncomingRequestInboxCard";
import { MarkAllOfferInboxReadButton } from "@/components/panel/MarkAllOfferInboxReadButton";
import { OfferInboxShell } from "@/components/panel/offer-inbox/OfferInboxShell";
import { OfferInboxToolbar } from "@/components/panel/offer-inbox/OfferInboxToolbar";
import { PanelSplit } from "@/components/panel/trade/PanelSplit";
import {
  buildIncomingOffersInboxPath,
  buildIncomingRequestWorkspacePath,
  parseIncomingOfferInboxDurum,
  resolveIncomingOfferInboxFilter,
} from "@/lib/offer/incoming-offer-inbox";
import {
  aggregateIncomingRequestGroups,
  countArchivedRequestGroups,
  countIncomingRequestInboxFilters,
  requestGroupMatchesInboxFilter,
  sortIncomingRequestGroups,
  type IncomingRequestOfferRow,
  type IncomingRequestSummary,
} from "@/lib/offer/incoming-request-inbox";
import { mapIncomingRequestOfferRow, mapIncomingRequestSummary } from "@/lib/offer/incoming-offer-mapper";
import { filterOffersByArchiveView, parseOfferArchiveView } from "@/lib/offer/offer-archive";
import { requireUser } from "@/server/auth/require-user";
import {
  loadBuyerIncomingOfferById,
  loadBuyerIncomingOffers,
} from "@/server/offer/load-buyer-incoming-offers";

export default async function IncomingOffersInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ teklif?: string; tur?: string; durum?: string; gorunum?: string }>;
}) {
  const user = await requireUser();
  const { teklif, tur, durum, gorunum } = await searchParams;
  const archiveView = parseOfferArchiveView(gorunum) === "archive";
  const highlightOfferId = teklif?.trim() || null;
  const highlightNegotiationId = tur?.trim() || null;
  const parsedDurum = parseIncomingOfferInboxDurum(durum);

  if (highlightOfferId) {
    const resolved = await loadBuyerIncomingOfferById(user.id, highlightOfferId);
    if (!resolved) notFound();
    redirect(
      buildIncomingRequestWorkspacePath({
        requestId: resolved.requestId,
        filter: parsedDurum.filter,
        teklif: highlightOfferId,
        tur: highlightNegotiationId,
        archiveView,
      }),
    );
  }

  const { offers, archivedOfferIds, unreadOfferIds } =
    await loadBuyerIncomingOffers(user.id);

  const resolvedFilter = resolveIncomingOfferInboxFilter({
    requested: parsedDurum.filter,
    explicit: parsedDurum.explicit,
    highlightBucket: null,
  });
  if (resolvedFilter.redirect) {
    redirect(
      buildIncomingOffersInboxPath({
        filter: resolvedFilter.filter,
        archiveView,
      }),
    );
  }

  const activeFilter = archiveView ? "all" : resolvedFilter.filter;
  // Each offer is already scoped to the signed-in buyer. Reuse those rows
  // for the counters and previews, without fetching each seller separately.
  const rows = offers.map(mapIncomingRequestOfferRow);
  const requestByOffer = new Map(offers.map((offer) => [offer.id, offer.request]));
  const sellerNames = new Map(offers.map((offer) => [
    offer.id, (offer.company ? offer.company.name : offer.submittedBy.name) || "Satıcı",
  ]));
  const summaries = new Map<string, IncomingRequestSummary>();
  const getRequest = (offer: IncomingRequestOfferRow) => {
    const request = requestByOffer.get(offer.id)!;
    const saved = summaries.get(request.id);
    if (saved) return saved;
    const summary = mapIncomingRequestSummary(request);
    const result = { ...summary, district: summary.district ?? null };
    summaries.set(request.id, result);
    return result;
  };
  const groupOffers = (view: "active" | "archive") => aggregateIncomingRequestGroups({
    offers: filterOffersByArchiveView(rows, archivedOfferIds, view),
    unreadOfferIds,
    getRequest,
  });
  const activeGroups = groupOffers("active");
  const allGroups = archiveView ? groupOffers("archive") : activeGroups;
  const inboxCounts = countIncomingRequestInboxFilters(activeGroups, unreadOfferIds);
  const archiveCount = countArchivedRequestGroups(
    rows, archivedOfferIds, (offer) => requestByOffer.get(offer.id)!.id,
  );

  const filteredGroups = sortIncomingRequestGroups(
    allGroups.filter((group) =>
      requestGroupMatchesInboxFilter(group, activeFilter, unreadOfferIds),
    ),
  );

  const totalRequests = filteredGroups.length;
  const totalOffers = filteredGroups.reduce(
    (sum, group) => sum + group.totalOffers,
    0,
  );
  const unreadCount = unreadOfferIds.size;
  const emptyInbox = offers.length === 0;

  return (
    <OfferInboxShell
      tone="incoming"
      eyebrow="ALICI"
      title="Gelen teklifler"
      description="Teklifleri talep bazında inceleyin. Karşılaştırma ve yanıt seçenekleri teklif çalışma alanında yer alır."
      summary={emptyInbox ? "" : `${totalRequests} talep · ${totalOffers} teklif`}
      actions={unreadCount > 0 ? (
        <MarkAllOfferInboxReadButton unreadCount={unreadCount} role="buyer" />
      ) : null}
      toolbar={emptyInbox ? null : (
        <OfferInboxToolbar
          filters={
            <IncomingOfferInboxFilters
              active={activeFilter}
              counts={inboxCounts}
              archiveView={archiveView}
              archiveCount={archiveCount}
            />
          }
        />
      )}
    >
      {emptyInbox ? (
        <section className="px-4 py-16 text-center">
          <h2 className="text-xl font-normal tracking-tight">Henüz gelen teklif yok</h2>
          <p className="mt-2 text-sm text-[#526e67]">
            Taleplerinize gelen teklifleri burada inceleyebilirsiniz.
          </p>
          <Link href="/panel/taleplerim" className="trade-primary mt-6">Taleplerim</Link>
        </section>
      ) : filteredGroups.length === 0 ? (
        <IncomingOfferInboxEmpty filter={activeFilter} archiveView={archiveView} />
      ) : archiveView ? (
        <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-label="Arşivlenen teklifler">
          {filteredGroups.map((group) => (
            <IncomingRequestInboxCard
              key={group.request.id}
              group={group}
              filter={activeFilter}
              archiveView
              sellerNames={sellerNames}
              unreadOfferIds={unreadOfferIds}
            />
          ))}
        </section>
      ) : (
        <PanelSplit
          key={activeFilter}
          label="Gelen teklif talepleri"
          header={
            <span className="flex w-full justify-between">
              <span>Talep</span>
              <span>Fiyat aralığı</span>
            </span>
          }
          items={filteredGroups.map((group) => ({
            id: group.request.id,
            row: <IncomingRequestRow group={group} />,
            detail: (
              <IncomingRequestInboxCard
                group={group}
                filter={activeFilter}
                sellerNames={sellerNames}
                unreadOfferIds={unreadOfferIds}
              />
            ),
          }))}
        />
      )}
    </OfferInboxShell>
  );
}
