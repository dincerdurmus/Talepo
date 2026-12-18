import {
  aggregateIncomingRequestGroups,
  sortIncomingRequestGroups,
  type IncomingRequestGroup,
} from "@/lib/offer/incoming-request-inbox";
import { mapIncomingRequestOfferRow, mapIncomingRequestSummary } from "@/lib/offer/incoming-offer-mapper";
import { filterOffersByArchiveView } from "@/lib/offer/offer-archive";
import { currentPendingNegotiation } from "@/lib/offer/outgoing-offer-inbox";
import { formatListingBudget } from "@/lib/visuals/category-visuals";
import { awaitingOffersWhere } from "@/server/request/awaiting-offers";
import { prisma } from "@/lib/prisma";
import { requestExtensionState, requestPublicationState } from "@/server/request/public-visibility";
import {
  sortMyRequests,
  toMyRequestCardModel,
  type MyRequestCardModel,
  type MyRequestSignals,
} from "@/lib/panel/my-requests-surface";
import type { BuyerIncomingOfferRow } from "@/server/offer/load-buyer-incoming-offers";
import { loadBuyerIncomingOffers } from "@/server/offer/load-buyer-incoming-offers";

export type MyRequestsHomeData = {
  cards: MyRequestCardModel[];
  hasOpenUrgentWithoutNudge: boolean;
};

function groupWaitingForCounterparty(group: IncomingRequestGroup): boolean {
  return group.offers.some((offer) => {
    const pending = currentPendingNegotiation(offer.negotiations);
    return pending?.proposedBySide === "BUYER";
  });
}

/** Önce kabul edilmiş teklifin sohbetini, yoksa en yeni sohbeti göster. */
function conversationIdsByRequest(offers: BuyerIncomingOfferRow[]) {
  const ids = new Map<string, string>();
  const accepted = new Set<string>();
  for (const offer of offers) {
    const id = offer.request.id;
    if (!offer.conversation?.id || accepted.has(id)) continue;
    if (offer.status === "ACCEPTED") accepted.add(id);
    else if (ids.has(id)) continue;
    ids.set(id, offer.conversation.id);
  }
  return ids;
}

function signalsFromGroup(
  group: IncomingRequestGroup | undefined,
  conversationId: string | null,
  status: string,
  offerCount: number,
): MyRequestSignals {
  return {
    status,
    totalOffers: group?.totalOffers ?? offerCount,
    actionRequiredCount: group?.actionRequiredCount ?? 0,
    unreadCount: group?.unreadCount ?? 0,
    newCount: group?.newCount ?? 0,
    negotiatingCount: group?.negotiatingCount ?? 0,
    waitingForCounterparty: group ? groupWaitingForCounterparty(group) : false,
    conversationId,
  };
}

export async function loadMyRequestsHome(
  userId: string,
  waitingDays?: 7 | 30 | 90,
): Promise<MyRequestsHomeData> {
  const now = new Date();
  const where = waitingDays
    ? awaitingOffersWhere(userId, new Date(now.getTime() - waitingDays * 86_400_000), now)
    : { createdById: userId, deletedAt: null };
  const [requests, incoming] = await Promise.all([
    prisma.request.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        status: true,
        city: true,
        district: true,
        budgetMin: true,
        budgetMax: true,
        currency: true,
        coverImageUrl: true,
        isUrgent: true,
        urgentOfferNudgeAt: true,
        publishedAt: true,
        expiresAt: true,
        categoryPausedAt: true,
        isModerationHidden: true,
        moderationHiddenById: true,
        createdAt: true,
        updatedAt: true,
        category: { select: { name: true, slug: true, isActive: true } },
        _count: { select: { offers: { where: { status: { not: "DRAFT" } } } } },
      },
    }),
    loadBuyerIncomingOffers(userId),
  ]);

  const activeOffers = filterOffersByArchiveView(
    incoming.offers,
    incoming.archivedOfferIds,
    "active",
  );
  const conversationIds = conversationIdsByRequest(incoming.offers);
  const activeById = new Map(activeOffers.map(offer => [offer.id, offer]));
  const groups = sortIncomingRequestGroups(
    aggregateIncomingRequestGroups({
      offers: activeOffers.map(mapIncomingRequestOfferRow),
      unreadOfferIds: incoming.unreadOfferIds,
      getRequest: (offer) => {
        const source = activeById.get(offer.id);
        if (!source) {
          throw new Error("Incoming offer row missing for Taleplerim mapping");
        }
        return mapIncomingRequestSummary(source.request);
      },
    }),
  );
  const groupByRequestId = new Map(groups.map((group) => [group.request.id, group]));

  const cards = sortMyRequests(
    requests.map((request) => {
      const publication = requestPublicationState(request);
      const group = groupByRequestId.get(request.id);
      const offerCount = group?.totalOffers ?? request._count.offers;
      const lastActivityAt =
        group?.lastActivityAt ??
        request.updatedAt ??
        request.publishedAt ??
        request.createdAt;
      const card = toMyRequestCardModel({
        id: request.id,
        title: request.title,
        status: publication.status,
        categoryName: request.category.name,
        categorySlug: request.category.slug,
        coverImageUrl: request.coverImageUrl,
        city: request.city,
        district: request.district,
        budgetLabel: formatListingBudget(
          request.budgetMin,
          request.budgetMax,
          request.currency,
        ),
        expiresAt: publication.isPublished ? publication.expiresAt : null,
        lastActivityAt,
        offerCount,
        isUrgent: request.isUrgent,
        canExtend: requestExtensionState(request).canExtend,
        signals: signalsFromGroup(
          group,
          conversationIds.get(request.id) ?? null,
          publication.status,
          offerCount,
        ),
      });
      if (request.status === "PENDING_REVIEW") {
        const rejected = Boolean(request.moderationHiddenById);
        return {
          ...card,
          statusLabel: rejected ? "Yayınlanmadı" : "İncelemede",
          nextStep: rejected ? "İnceleme gerekçesini talep detayından inceleyebilirsin." : "Yayın öncesi inceleme tamamlandığında bildirim göndereceğiz.",
        };
      }
      return publication.label ? { ...card, statusLabel: publication.label } : card;
    }),
  );

  const hasOpenUrgentWithoutNudge = requests.some(
    (request) =>
      request.isUrgent &&
      !request.urgentOfferNudgeAt &&
      requestPublicationState(request).isPublished &&
      request._count.offers === 0,
  );

  return { cards, hasOpenUrgentWithoutNudge };
}
