import { offerDisplayState } from "@/server/offer/offer-display";
import { offerCostObservation, readOfferCost } from "@/lib/offer/offer-cost";
import { formatOfferMoney } from "@/lib/offer/budget-offer-compare";
import { QuietHint } from "@/components/panel/QuietHint";
import Link from "next/link";
import { requestPublicationState } from "@/server/request/public-visibility";
import { redirect } from "next/navigation";
import { TradeDetailHeader } from "@/components/panel/trade/TradeDetailHeader";
import { ArrowLeft, CheckCircle2 } from "lucide-react";

import type { IncomingRequestSummaryData } from "@/components/panel/IncomingOfferCompareGroup";
import {
  OfferIntelligenceHub,
  type OfferIntelligenceReadyItem,
} from "@/components/panel/OfferIntelligenceHub";
import {
  OutgoingOfferInboxEmpty,
  OutgoingOfferInboxFilters,
} from "@/components/panel/OutgoingOfferInboxFilters";
import { MarkAllOfferInboxReadButton } from "@/components/panel/MarkAllOfferInboxReadButton";
import { OutgoingOfferCompareGroup } from "@/components/panel/OutgoingOfferCompareGroup";
import type { OutgoingOfferCardData } from "@/components/panel/OutgoingOfferCard";
import { OfferInboxToolbar } from "@/components/panel/offer-inbox/OfferInboxToolbar";
import { OfferInboxShell } from "@/components/panel/offer-inbox/OfferInboxShell";
import { OfferCardSeenMarker } from "@/components/panel/OfferCardSeenMarker";
import { PanelSplit } from "@/components/panel/trade/PanelSplit";
import { OutgoingViewSwitch } from "@/components/panel/offer-inbox/OutgoingViewSwitch";
import { OutgoingListHeader, OutgoingListRow, OutgoingOfferPreview } from "@/components/panel/offer-inbox/OutgoingOfferPreview";
import { OutgoingOfferTable, type OutgoingOfferTableRow } from "@/components/panel/offer-inbox/OutgoingOfferTable";
import { EmptyIllustration } from "@/components/visuals/EmptyIllustration";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { hasFeature } from "@/lib/membership/entitlements";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { OFFER_INTELLIGENCE_FEATURE } from "@/lib/monetization/offer-intelligence";
import { formatRequestQuantity } from "@/lib/offer/budget-offer-compare";
import { scoreOfferCompleteness } from "@/lib/offer/offer-completeness";
import {
  offerNegotiationListInclude,
  toOfferNegotiationDtos,
} from "@/lib/offer/offer-negotiation";
import { listUnreadOutgoingOfferIds } from "@/lib/offer/offer-event-unread";
import {
  filterOffersByArchiveView,
  parseOfferArchiveView,
} from "@/lib/offer/offer-archive";
import {
  isSellerActionableOutgoingOffer,
  OUTGOING_OFFER_INBOX_EMPTY,
  buildOutgoingOffersPath,
  classifyOutgoingOfferInbox,
  countOutgoingOfferInbox,
  offerMatchesOutgoingInboxFilter,
  parseOutgoingOfferInboxDurum,
} from "@/lib/offer/outgoing-offer-inbox";
import { outgoingListHref, outgoingPage, outgoingSelection } from "@/lib/offer/offer-navigation";
import type { Prisma } from "@/generated/prisma/client";
import { getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { prisma } from "@/lib/prisma";
import { formatListingBudget } from "@/lib/visuals/category-visuals";
import { requireUser } from "@/server/auth/require-user";
import { listArchivedOfferIds } from "@/server/offer/offer-archive-service";
import {
  getRequestOfferIntelligenceBatch,
  OfferIntelligenceLookupError,
} from "@/server/monetization/offer-intelligence";

function toNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export default async function OffersPage({
  searchParams,
}: {
  searchParams: Promise<{
    gonderildi?: string;
    guncellendi?: string;
    teklif?: string;
    tur?: string;
    durum?: string;
    gorunum?: string;
    liste?: string;
    sayfa?: string;
    ayrinti?: string;
  }>;
}) {
  const user = await requireUser();
  const workspace = await getCompanyWorkspace(user.id);
  const { gonderildi, guncellendi, teklif, tur, durum, gorunum, liste, sayfa, ayrinti } =
    await searchParams;
  const archiveView = parseOfferArchiveView(gorunum) === "archive";
  const justSubmitted = gonderildi === "1";
  const justUpdated = guncellendi === "1";
  const highlightOfferId = teklif?.trim() || null;
  const highlightNegotiationId = tur?.trim() || null;
  const parsedDurum = parseOutgoingOfferInboxDurum(durum);

  const scope: Prisma.OfferWhereInput = workspace
    ? { companyId: workspace.companyId, status: { not: "DRAFT" } }
    : { submittedById: user.id, companyId: null, status: { not: "DRAFT" } };
  const orderBy: Prisma.OfferOrderByWithRelationInput[] = [
    { submittedAt: "desc" }, { createdAt: "desc" }, { id: "desc" },
  ];
  // Filter and locate older deep links before loading the visible page's media and history.
  const [inbox, archivedOfferIds, unreadOfferIds] = await Promise.all([
    prisma.offer.findMany({
      where: scope,
      orderBy,
      select: {
        id: true,
        status: true,
        validUntil: true,
        request: {
          select: {
            status: true, publishedAt: true, expiresAt: true,
            deletedAt: true, categoryPausedAt: true, isModerationHidden: true,
            category: { select: { isActive: true } },
          },
        },
        negotiations: {
          where: { status: "PENDING" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { status: true, proposedBySide: true },
        },
      },
    }),
    listArchivedOfferIds({ userId: user.id, companyId: workspace?.companyId ?? null }),
    listUnreadOutgoingOfferIds(user.id, workspace?.companyId ?? null),
  ]);

  const now = new Date();
  const offers = inbox.map((offer) => offerDisplayState(offer, now));
  const highlightOffer = highlightOfferId
    ? (offers.find((row) => row.id === highlightOfferId) ?? null)
    : null;

  const { targetArchive, activeFilter, redirect: changeView } = outgoingSelection(
    highlightOffer, parsedDurum, archiveView, archivedOfferIds, unreadOfferIds,
  );
  if (changeView) {
    const target = buildOutgoingOffersPath({
      filter: activeFilter,
      teklif: highlightOfferId,
      tur: highlightNegotiationId,
      gonderildi: justSubmitted ? "1" : null,
      guncellendi: justUpdated ? "1" : null,
      archiveView: targetArchive,
    });
    redirect(ayrinti === "1" && highlightOffer ? target + "&ayrinti=1" : target);
  }

  const visibleOffers = filterOffersByArchiveView(
    offers,
    archivedOfferIds,
    archiveView ? "archive" : "active",
  );
  const inboxCounts = countOutgoingOfferInbox(
    filterOffersByArchiveView(offers, archivedOfferIds, "active"),
    unreadOfferIds,
  );
  const actionRequiredCount = visibleOffers.filter(isSellerActionableOutgoingOffer)
    .length;
  const matching = visibleOffers.filter((offer) =>
    offerMatchesOutgoingInboxFilter(
      classifyOutgoingOfferInbox(offer),
      activeFilter,
      { offerId: offer.id, unreadOfferIds },
    ),
  );

  const { page, pageCount, ids } = outgoingPage(matching, highlightOfferId, sayfa);
  const rows = ids.length ? await prisma.offer.findMany({
    where: { ...scope, id: { in: ids } },
    orderBy,
    include: {
      priceObservations: offerCostObservation,
      request: {
        select: {
          id: true,
          title: true,
          city: true,
          district: true,
          status: true,
          isUrgent: true,
          expiresAt: true,
          publishedAt: true,
          categoryPausedAt: true,
          isModerationHidden: true,
          deletedAt: true,
          coverImageUrl: true,
          budgetMin: true,
          budgetMax: true,
          currency: true,
          category: { select: { name: true, slug: true, isActive: true } },
          fieldValues: {
            where: { field: { key: { in: ["quantity", "commonQuantity"] } } },
            take: 1,
            select: { textValue: true, numberValue: true },
          },
        },
      },
      conversation: { select: { id: true } },
      media: {
        orderBy: { sortOrder: "asc" },
        select: { id: true },
      },
      negotiations: offerNegotiationListInclude,
    },
  }) : [];
  const listed = rows.map((offer) => offerDisplayState(offer, now));

  /*
   * Firma hesabında Tekliflerim önce tablo olarak açılır (kurucu, 2026-12-06:
   * onaylı firma tasarımı). Bir teklif vurgulanınca ya da "Kart" seçilince
   * ayrıntılı kartlar gelir; pazarlık ve düzeltme orada kalır.
   */
  const showTable = Boolean(workspace) && !highlightOffer && liste !== "kart";
  const selectedOffer = listed.find(offer => offer.id === highlightOfferId);
  const fullOffer = ayrinti === "1" || highlightNegotiationId ? selectedOffer : null;
  const negotiating = Boolean(fullOffer && ["SUBMITTED", "VIEWED"].includes(fullOffer.status) &&
    fullOffer.negotiations.some(round => round.status === "PENDING"));
  const listToggleHref = (mode: "tablo" | "kart") =>
    outgoingListHref(activeFilter, archiveView, mode === "kart", page);
  const pageHref = (next: number) =>
    outgoingListHref(activeFilter, archiveView, Boolean(workspace) && !showTable, next);

  const entitlements = await resolveEntitlements(
    user.id,
    await getCompanyContextOptions(),
  );
  const hasOfferIntelligence = hasFeature(
    entitlements.features,
    OFFER_INTELLIGENCE_FEATURE,
  );

  let intelligenceHubMode: "locked" | "empty" | "ready" = "locked";
  const readyIntelligence: OfferIntelligenceReadyItem[] = [];

  if (!hasOfferIntelligence) {
    intelligenceHubMode = "locked";
  } else {
    const requestMeta = new Map<string, string>();
    for (const offer of listed) {
      if (!requestMeta.has(offer.request.id)) {
        requestMeta.set(offer.request.id, offer.request.title);
      }
    }

    const results = await getRequestOfferIntelligenceBatch({
      entitlements,
      requestIds: [...requestMeta.keys()],
    });
    for (const [requestId, requestTitle] of requestMeta) {
      const intelligence = results.get(requestId);
      if (!intelligence || intelligence instanceof OfferIntelligenceLookupError) continue;
      if (
        intelligence.state === "READY" &&
        intelligence.min != null && intelligence.max != null &&
        intelligence.median != null && intelligence.average != null
      ) {
        readyIntelligence.push({ requestId, requestTitle, intelligence });
      }
    }
    intelligenceHubMode =
      readyIntelligence.length > 0 ? "ready" : "empty";
  }

  const rowFor = (offer: (typeof listed)[number]): OutgoingOfferTableRow => ({
    id: offer.id,
    title: offer.request.title,
    meta: [offer.request.city, offer.request.district].filter(Boolean).join(" · ") || offer.request.category.name,
    amountLabel: formatOfferMoney(Number(offer.amount), offer.currency),
    sentLabel: (offer.submittedAt ?? offer.createdAt).toLocaleDateString("tr-TR", {
      day: "numeric", month: "short", timeZone: "Europe/Istanbul",
    }),
    bucket: classifyOutgoingOfferInbox(offer),
    cancelled: offer.status === "CANCELLED",
    unread: unreadOfferIds.has(offer.id),
    actionRequired: isSellerActionableOutgoingOffer(offer),
    conversationHref: offer.conversation && ["ACCEPTED", "CANCELLED"].includes(offer.status)
      ? `/panel/mesajlar/${offer.conversation.id}` : null,
    href: buildOutgoingOffersPath({ filter: activeFilter, teklif: offer.id, archiveView }),
  });

  // Keep the full comparison, history and write controls behind an explicit
  // detail link. Negotiation notifications go straight to the matching round.
  const comparisonFor = (offer: (typeof listed)[number]) => {
    const publication = requestPublicationState(offer.request);
    const canRevise = publication.isPublished && ["SUBMITTED", "VIEWED"].includes(offer.status);
    const completeness = scoreOfferCompleteness({
      amount: offer.amount,
      deliveryDays: offer.deliveryDays,
      title: offer.title,
      description: offer.description,
      validUntil: offer.validUntil,
    });
    const quantity = offer.request.fieldValues[0];
    const budgetMin = toNumber(offer.request.budgetMin);
    const budgetMax = toNumber(offer.request.budgetMax);
    const request: IncomingRequestSummaryData = {
      isPublished: publication.isPublished,
      id: offer.request.id,
      title: offer.request.title,
      city: offer.request.city,
      district: offer.request.district,
      status: offer.request.status,
      coverImageUrl: offer.request.coverImageUrl,
      categorySlug: offer.request.category.slug,
      categoryName: offer.request.category.name,
      quantityLabel: formatRequestQuantity({
        textValue: quantity?.textValue ?? null,
        numberValue: toNumber(quantity?.numberValue),
      }),
      budgetMin,
      budgetMax,
      currency: offer.request.currency,
      budgetLabel: formatListingBudget(
        budgetMin,
        budgetMax,
        offer.request.currency,
      ),
    };
    const card: OutgoingOfferCardData = {
      id: offer.id,
      requestId: offer.request.id,
      amount: Number(offer.amount),
      cost: readOfferCost(offer),
      currency: offer.currency,
      deliveryDays: offer.deliveryDays,
      title: offer.title,
      description: offer.description,
      status: offer.status,
      createdAt: offer.createdAt.toISOString(),
      updatedAt: offer.updatedAt.toISOString(),
      validUntil: offer.validUntil?.toISOString() ?? null,
      categorySlug: offer.request.category.slug,
      closedReason: offer.closedReason,
      conversationId: offer.conversation?.id ?? null,
      mediaIds: offer.media.map((item) => item.id),
      negotiations: toOfferNegotiationDtos(offer.negotiations),
    };

    return (
      <OutgoingOfferCompareGroup
        key={offer.id}
        request={request}
        offer={card}
        completeness={completeness}
        canMutate={canRevise}
        negotiating={negotiating}
        highlight={highlightOfferId === offer.id}
        isUnread={unreadOfferIds.has(offer.id)}
        archivedOfferIds={archivedOfferIds}
        archiveView={archiveView}
        highlightNegotiationId={
          highlightOfferId === offer.id ? highlightNegotiationId : null
        }
      />
    );
  };

  const summary = workspace && !archiveView && inboxCounts.all > 0
    ? `${inboxCounts.sent} yanıt bekliyor · ${inboxCounts.negotiating} pazarlıkta · %${Math.round(inboxCounts.accepted / inboxCounts.all * 100)} kabul oranı`
    : actionRequiredCount > 0
      ? `${actionRequiredCount} teklifte yanıtınız bekleniyor.`
      : "";

  return (
    <OfferInboxShell
      tone="outgoing"
      detailHeader={negotiating && fullOffer ? (
        <TradeDetailHeader
          title="Pazarlık"
          requestTitle={fullOffer.request.title}
          requestHref={`/panel/talepler/${fullOffer.request.id}`}
          city={fullOffer.request.city}
          district={fullOffer.request.district}
          navigation={
            <Link href={rowFor(fullOffer).href} aria-label="Teklif listesine dön">
              <ArrowLeft size={17} aria-hidden /> Tekliflerim
            </Link>
          }
        />
      ) : null}
      eyebrow="SATICI"
      title="Tekliflerim"
      description="Gönderdiğiniz teklifleri ve pazarlıkları takip edin."
      summary={summary}
      actions={
        <>
          {unreadOfferIds.size > 0 ? (
            <MarkAllOfferInboxReadButton unreadCount={unreadOfferIds.size} role="seller" />
          ) : null}
          {workspace && offers.length > 0 ? (
            <OutgoingViewSwitch table={showTable} tableHref={listToggleHref("tablo")} cardsHref={listToggleHref("kart")} />
          ) : null}
        </>
      }
      toolbar={
        offers.length === 0 ? null : (
          <OfferInboxToolbar
            filters={
              <OutgoingOfferInboxFilters
                active={activeFilter}
                counts={inboxCounts}
                cards={Boolean(workspace) && !showTable}
                archiveView={archiveView}
                archiveCount={offers.length - inboxCounts.all}
              />
            }
          />
        )
      }
    >
      {highlightOfferId && !highlightOffer ? (
        <p role="status" className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Bu teklif etkin hesabınızda bulunamadı. Başka bir hesapla teklif verdiyseniz o hesaba geçin.
        </p>
      ) : null}
      {(justSubmitted || justUpdated) && (
        <section className="mb-5 rounded-[1.35rem] border border-[#0f1f1d]/8 bg-white px-5 py-4">
          <p className="flex items-center gap-2 text-sm font-[440] text-[#0f1f1d]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0f766e]" />
            {justUpdated
              ? "Teklif notunuz güncellendi"
              : "Teklifiniz alıcıya iletildi"}
          </p>
          <p className="mt-1.5 text-sm leading-6 text-[#0f1f1d]/55">
            {justUpdated
              ? "Alıcı güncel açıklamanızı görür. Tutar ve teslim süresi aynı kalır."
              : "Alıcı teklifi Gelen teklifler’den görür. Kabul veya pazarlık ile süreç ilerler. Ürün fotoğrafları gönderimden sonra değişmez."}
          </p>
        </section>
      )}

      {offers.length === 0 ? (
        <section className="px-4 py-16 text-center">
          <EmptyIllustration variant="offers" className="mx-auto" />
          <h2 className="mt-6 text-xl font-[440] tracking-tight text-[#0f1f1d]">
            {OUTGOING_OFFER_INBOX_EMPTY.all}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#526e67]">
            Açık bir talebe teklif verdiğinizde süreci buradan takip edebilirsiniz.
          </p>
          <Link
            href="/panel/talepler"
            className="trade-primary mt-6"
          >
            Talepleri keşfet
          </Link>
        </section>
      ) : listed.length === 0 ? (
        <OutgoingOfferInboxEmpty filter={activeFilter} archiveView={archiveView} />
      ) : showTable ? (
        <OutgoingOfferTable rows={listed.map(rowFor)} />
      ) : fullOffer ? (
        <section aria-label="Teklif ayrıntısı">
          {!negotiating && (
            <Link className="trade-secondary mb-3" href={rowFor(fullOffer).href}>← Teklif listesine dön</Link>
          )}
          {comparisonFor(fullOffer)}
        </section>
      ) : (
        <PanelSplit
          key={`${activeFilter}:${page}:${archiveView}`}
          label="Tekliflerim"
          header={<OutgoingListHeader />}
          initialId={selectedOffer?.id}
          items={listed.map(offer => {
            const row = rowFor(offer);
            const cover = {
              city: offer.request.city,
              district: offer.request.district,
              categorySlug: offer.request.category.slug,
              coverImageUrl: offer.request.coverImageUrl,
            };
            return {
              id: offer.id,
              row: <OutgoingListRow row={row} cover={cover} />,
              whenOpened: row.unread ? (
                <OfferCardSeenMarker key={offer.id} offerId={offer.id} role="seller" active />
              ) : null,
              detail: (
                <OutgoingOfferPreview
                  row={row}
                  cover={cover}
                  published={offer.request.isPublished}
                  closedReason={offer.closedReason}
                  deliveryDays={offer.deliveryDays}
                  negotiations={toOfferNegotiationDtos(offer.negotiations)}
                />
              ),
            };
          })}
        />
      )}

      {!fullOffer && pageCount > 1 ? (
        <nav aria-label="Teklif sayfaları" className="mt-5 flex items-center justify-center gap-4 text-sm font-[440] text-teal-900">
          {page > 1 ? <Link href={pageHref(page - 1)} className="py-3 hover:underline">Önceki</Link> : null}
          <span aria-current="page">Sayfa {page} / {pageCount}</span>
          {page < pageCount ? <Link href={pageHref(page + 1)} className="py-3 hover:underline">Sonraki</Link> : null}
        </nav>
      ) : null}

      {intelligenceHubMode === "locked" ? !archiveView && listed.some(o => ["SUBMITTED","VIEWED"].includes(o.status)) ? (
        <QuietHint kind="price"/>
      ) : null : listed.length > 0 ? (
        <OfferIntelligenceHub
          mode={intelligenceHubMode}
          readyItems={readyIntelligence}
        />
      ) : null}
    </OfferInboxShell>
  );
}
