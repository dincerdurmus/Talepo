"use client";

import { costComparisonWarning } from "@/lib/offer/offer-cost";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

import {
  IncomingOfferCard,
  type IncomingOfferCardData,
} from "@/components/panel/IncomingOfferCard";
import { IncomingOfferWorkspaceListItem } from "@/components/panel/IncomingOfferWorkspaceListItem";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { TradeDetailHeader } from "@/components/panel/trade/TradeDetailHeader";
import { currentPendingNegotiation } from "@/lib/offer/outgoing-offer-inbox";
import { OfferCardSeenMarker } from "@/components/panel/OfferCardSeenMarker";
import { OfferCompareToggle } from "@/components/panel/OfferCompareToggle";
import { OfferDecisionStrip } from "@/components/panel/OfferDecisionStrip";
import { OfferGroupLiveUnreadProvider } from "@/components/panel/OfferGroupLiveUnreadContext";
import type { IncomingRequestSummaryData } from "@/components/panel/IncomingOfferCompareGroup";
import type { OfferCompleteness } from "@/lib/offer/offer-completeness";
import { canArchiveOffer } from "@/lib/offer/offer-archive";
import { isActionRequiredOffer } from "@/lib/offer/offer-card-status";
import { buildIncomingRequestWorkspacePath, type IncomingOfferInboxFilter } from "@/lib/offer/incoming-offer-inbox";
import type { ProviderTrust } from "@/lib/offer/provider-trust";

type WorkspaceOffer = {
  card: IncomingOfferCardData;
  trust?: ProviderTrust;
  completeness?: OfferCompleteness;
  rank?: number;
  actionable: boolean;
};

export function IncomingOfferWorkspace({
  request,
  offers,
  initialOfferId,
  implicitFilterHref,
  initialCompareOpen = false,
  filter,
  highlightNegotiationId,
  inboxBackHref,
  archiveView = false,
  unreadOfferIds,
  archivedOfferIds,
  requestStats,
}: {
  request: IncomingRequestSummaryData;
  offers: WorkspaceOffer[];
  initialOfferId: string | null;
  implicitFilterHref?: string;
  initialCompareOpen?: boolean;
  filter: IncomingOfferInboxFilter;
  highlightNegotiationId?: string | null;
  inboxBackHref: string;
  archiveView?: boolean;
  unreadOfferIds: string[];
  archivedOfferIds: string[];
  requestStats: {
    totalOffers: number;
    unreadCount: number;
    actionRequiredCount: number;
  };
}) {
  const unreadSet = new Set(unreadOfferIds);
  const archivedSet = new Set(archivedOfferIds);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const comparePanelId = useId();

  const defaultOfferId =
    initialOfferId && offers.some((row) => row.card.id === initialOfferId)
      ? initialOfferId
      : offers[0]?.card.id ?? null;

  const [selectedOfferId, setSelectedOfferId] = useState(defaultOfferId);
  const [mobileView, setMobileView] = useState<"list" | "detail">(
    initialOfferId ? "detail" : "list",
  );
  const [comparisonToggled, setComparisonToggled] = useState(false);

  const [seenGeneration, setSeenGeneration] = useState<string | null>(null);

  const selected = offers.find((row) => row.card.id === selectedOfferId) ?? null;

  useEffect(() => {
    if (!implicitFilterHref || !initialOfferId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("teklif")?.trim() !== initialOfferId || url.searchParams.get("durum")?.trim()) return;
    // Canonicalize the current entry without replacing a streamed page or adding a Back step.
    window.history.replaceState(null, "", implicitFilterHref + url.hash);
  }, [implicitFilterHref, initialOfferId]);

  const selectOffer = useCallback(
    (offerId: string) => {
      setComparisonToggled(initialCompareOpen);
      setSelectedOfferId(offerId);
      setMobileView("detail");
      window.scrollTo({ top: 0, behavior: "instant" });
      const url = buildIncomingRequestWorkspacePath({
        requestId: request.id,
        teklif: offerId,
        tur: offerId === initialOfferId ? highlightNegotiationId : null,
        filter,
        archiveView,
      });
      window.history.replaceState(null, "", url);
    },
    [archiveView, filter, highlightNegotiationId, initialOfferId, initialCompareOpen, request.id],
  );

  const returnToOfferList = useCallback(() => {
    setComparisonToggled(initialCompareOpen);
    setMobileView("list");
    window.history.replaceState(null, "", buildIncomingRequestWorkspacePath({
      requestId: request.id, filter, archiveView,
    }));
    window.requestAnimationFrame(() => {
      const selectedButton = selectedOfferId
        ? document.querySelector<HTMLElement>(
            `#workspace-offer-${selectedOfferId} button`,
          )
        : null;
      if (selectedButton) {
        selectedButton.focus();
        return;
      }
      listHeadingRef.current?.focus();
    });
  }, [archiveView, filter, initialCompareOpen, request.id, selectedOfferId]);

  const detailOfferId = selected?.card.id;
  useEffect(() => {
    if (mobileView !== "detail" || !detailOfferId) return;
    detailHeadingRef.current?.focus({ preventScroll: true });
  }, [mobileView, detailOfferId]);

  // Keep the server's completeness calculation and order, including validity and title.
  const rankedForCompare = offers.flatMap(({ card, completeness, trust, actionable }) =>
    actionable && completeness ? [{ card, completeness, trust }] : [],
  );

  const compareOpen = comparisonToggled !== initialCompareOpen && rankedForCompare.length >= 2;
  const selectedUnread = selected ? unreadSet.has(selected.card.id) : false;

  const statsLine = [
    `${requestStats.totalOffers} teklif`,
    requestStats.unreadCount > 0 ? `${requestStats.unreadCount} yeni` : null,
    requestStats.actionRequiredCount > 0
      ? `${requestStats.actionRequiredCount} yanıtınız bekleniyor`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const pending = selected?.actionable ? currentPendingNegotiation(selected.card.negotiations) : null;
  const focused = mobileView === "detail" && selected != null && !compareOpen;
  const requestHref = `/panel/taleplerim/${request.id}`;
  const decision = selected ? (
    <OfferDecisionStrip
      viewer="buyer"
      offer={{
        status: selected.card.status,
        negotiations: selected.card.negotiations,
      }}
      amount={selected.card.amount}
      currency={selected.card.currency}
      costWarning={costComparisonWarning([selected.card], request.quantityLabel)}
      budgetMin={request.budgetMin}
      budgetMax={request.budgetMax}
      requestCurrency={request.currency}
    />
  ) : null;

  function toggleComparison() {
    if (compareOpen) {
      returnToOfferList();
      return;
    }
    setComparisonToggled(!initialCompareOpen);
    window.history.replaceState(null, "", buildIncomingRequestWorkspacePath({
      requestId: request.id, filter, archiveView, compare: true,
    }));
    window.requestAnimationFrame(() => document.getElementById(comparePanelId)?.focus());
  }

  return (
    <div className="trade-workspace pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
      <TradeDetailHeader
        title={compareOpen ? "Teklifleri karşılaştır" : focused ? (pending ? "Pazarlık" : "Teklif ayrıntısı") : "Gelen teklifler"}
        requestTitle={request.title}
        requestHref={requestHref}
        city={request.city}
        district={request.district}
        navigation={
          <>
            {focused ? (
              <button type="button" onClick={returnToOfferList}>
                <ArrowLeft size={17} aria-hidden /> Teklif listesine dön
              </button>
            ) : (
              <Link href={inboxBackHref} aria-label="Gelen tekliflere dön">
                <ArrowLeft size={17} aria-hidden /> Gelen teklifler
              </Link>
            )}
            {rankedForCompare.length >= 2 ? (
              <button
                type="button"
                aria-expanded={compareOpen}
                aria-controls={comparePanelId}
                aria-label={compareOpen ? "Teklifleri karşılaştır · Listeye dön" : "Teklifleri karşılaştır"}
                onClick={toggleComparison}
              >
                {compareOpen ? "Listeye dön" : "Karşılaştır"}
              </button>
            ) : focused ? <Link href={inboxBackHref}>Gelen tekliflere dön</Link> : null}
          </>
        }
      />
      {rankedForCompare.length >= 2 && (
        <div id={comparePanelId} hidden={!compareOpen} tabIndex={-1} className="outline-none">
          {compareOpen ? (
            <OfferCompareToggle
              requestId={request.id}
              offers={rankedForCompare}
              requestedQuantity={request.quantityLabel}
              onSelect={selectOffer}
            />
          ) : null}
        </div>
      )}
      {focused ? (
        <section className="trade-offer-detail" aria-label="Seçilen teklif">
          {selectedUnread ? (
            <OfferCardSeenMarker
              key={selected.card.id}
              offerId={selected.card.id}
              role="buyer"
              active={mobileView === "detail"}
              enabled={seenGeneration !== selected.card.id}
              onSeen={setSeenGeneration}
            />
          ) : null}
          <h2 ref={detailHeadingRef} className="sr-only" tabIndex={-1}>
            Seçilen teklif · {selected.card.companyName || selected.card.submittedByName || "Satıcı"}
          </h2>
          <div className={pending ? "" : "trade-offer-sheet"}>
            <OfferGroupLiveUnreadProvider isUnread={selectedUnread}>
              <IncomingOfferCard
                key={JSON.stringify([selected.card.id, selected.card.updatedAt, pending?.id])}
                negotiationContext={<div className="trade-original-info">{decision}</div>}
                offer={selected.card}
                actionable={selected.actionable}
                completeness={selected.completeness}
                trust={selected.trust}
                rank={selected.rank}
                isUnread={selectedUnread}
                compareStripLayout
                decisionDesk
                canArchive={canArchiveOffer({
                  offer: {
                    status: selected.card.status,
                    negotiations: selected.card.negotiations,
                  },
                  isUnread: selectedUnread,
                  isActionRequired: isActionRequiredOffer("buyer", {
                    status: selected.card.status,
                    negotiations: selected.card.negotiations,
                  }),
                })}
                isArchived={
                  archivedSet.has(selected.card.id) || archiveView
                }
                highlightNegotiationId={
                  selectedOfferId === initialOfferId
                    ? highlightNegotiationId
                    : null
                }
              />
            </OfferGroupLiveUnreadProvider>
          </div>
        </section>
      ) : !compareOpen ? (
        <>
          <div className="trade-workspace-overview">
            <div className="h-14 w-[78px] overflow-hidden rounded-xl sm:h-16 sm:w-[88px]">
              <RequestGeoCover
                title={request.title}
                city={request.city}
                district={request.district}
                categorySlug={request.categorySlug}
                coverImageUrl={request.coverImageUrl}
                thumb
                animated
              />
            </div>
            <div>
              <p>{[request.quantityLabel, request.budgetLabel].filter(Boolean).join(" · ")}</p>
              <p>{statsLine}</p>
            </div>
            <Link href={requestHref} className="trade-secondary">Talebi aç <ArrowRight size={16} aria-hidden /></Link>
          </div>
          <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(260px,30%)_minmax(0,1fr)] lg:items-start">
            <section className="trade-workspace-list min-w-0 space-y-2" aria-label="Teklif listesi">
              <h2 ref={listHeadingRef} tabIndex={-1} className="outline-none">
                {archiveView ? "Arşivlenen teklifler" : "Teklifler"}
              </h2>
              {offers.map((row) => {
                const firmName =
                  row.card.companyName || row.card.submittedByName || "Satıcı";
                return (
                  <div key={row.card.id} id={`workspace-offer-${row.card.id}`}>
                    <IncomingOfferWorkspaceListItem
                      firmName={firmName}
                      companyVerified={row.card.companyVerified}
                      amount={row.card.amount}
                      currency={row.card.currency}
                      costWarning={costComparisonWarning([row.card], request.quantityLabel)}
                      deliveryDays={row.card.deliveryDays}
                      status={row.card.status}
                      negotiations={row.card.negotiations}
                      description={row.card.description}
                      createdAt={row.card.createdAt ?? new Date().toISOString()}
                      updatedAt={row.card.updatedAt ?? undefined}
                      photoCount={row.card.mediaIds.length}
                      budgetMin={request.budgetMin}
                      budgetMax={request.budgetMax}
                      requestCurrency={request.currency}
                      trust={row.trust}
                      isSelected={selectedOfferId === row.card.id}
                      isUnread={unreadSet.has(row.card.id)}
                      onSelect={() => selectOffer(row.card.id)}
                    />
                  </div>
                );
              })}

            </section>
            {selected ? (
              <aside className="sticky top-5 hidden min-w-0 space-y-5 rounded-2xl border border-[#dde7e4] bg-white p-6 lg:block">
                <h2 className="text-[26px] leading-tight font-[350] tracking-tight [overflow-wrap:anywhere]">
                  {selected.card.companyName || selected.card.submittedByName || "Satıcı"}
                </h2>
                {decision}
                {selected.card.description && <p className="line-clamp-4 [overflow-wrap:anywhere]">{selected.card.description}</p>}
                <button className="trade-primary" type="button" onClick={() => selectOffer(selected.card.id)}>
                  {pending ? "Pazarlığı aç" : "Teklifi incele"}
                </button>
              </aside>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
