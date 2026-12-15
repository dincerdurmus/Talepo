import { offerDisplayState } from "@/server/offer/offer-display";
import { offerCostObservation } from "@/lib/offer/offer-cost";
import { prisma } from "@/lib/prisma";
import { listUnreadIncomingOfferIds } from "@/lib/offer/offer-event-unread";
import { offerNegotiationListInclude } from "@/lib/offer/offer-negotiation";
import { listArchivedOfferIds } from "@/server/offer/offer-archive-service";

export type BuyerIncomingOfferRow = {
  id: string;
  amount: unknown;
  priceObservations?: Array<{ metadata: unknown }>;
  currency: string;
  deliveryDays: number | null;
  title: string | null;
  description: string;
  previousScope?: string;
  validUntil: Date | null;
  closedReason?: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  request: {
    id: string;
    title: string;
    city: string | null;
    district: string | null;
    status: string;
    isPublished?: boolean;
    coverImageUrl: string | null;
    budgetMin: unknown;
    budgetMax: unknown;
    currency: string;
    category: { name: string; slug: string };
    fieldValues: Array<{
      textValue: string | null;
      numberValue: unknown;
    }>;
  };
  company: { id: string; name: string; isVerified: boolean } | null;
  submittedBy: { id: string; name: string | null };
  conversation: { id: string } | null;
  media: { id: string }[];
  negotiations: Array<{
    id: string;
    amount: unknown;
    currency: string;
    proposedBySide: string;
    status: string;
    createdAt: Date;
    respondedAt?: Date | null;
  }>;
};

export async function loadBuyerIncomingOffers(userId: string) {
  const [offers, archivedOfferIds, unreadOfferIds] = await Promise.all([
    prisma.offer.findMany({
      where: {
        isModerationHidden: false,
        request: {
          createdById: userId,
          deletedAt: null,
          isModerationHidden: false,
        },
        status: { not: "DRAFT" },
        NOT: { submittedById: userId, companyId: null },
      },
      orderBy: { createdAt: "desc" },
      include: {
        priceObservations: offerCostObservation,
        request: {
          select: {
            id: true,
            title: true,
            city: true,
            district: true,
            status: true,
            publishedAt: true,
            expiresAt: true,
            categoryPausedAt: true,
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
        company: { select: { id: true, name: true, isVerified: true, status: true, deletedAt: true } },
        submittedBy: { select: { id: true, name: true } },
        conversation: { select: { id: true } },
        media: {
          orderBy: { sortOrder: "asc" },
          select: { id: true },
        },
        negotiations: offerNegotiationListInclude,
      },
    }),
    listArchivedOfferIds({ userId, companyId: null }),
    listUnreadIncomingOfferIds(userId),
  ]);

  // Only the buyer's own revision receipts for visible offers. Older generic
  // notices have no scope snapshot and must never stand in for one.
  const revisions = offers.length ? await prisma.notification.findMany({
    where: {
      userId, type: "NEW_OFFER", title: "Teklif güncellendi",
      offerId: { in: offers.map((offer) => offer.id) },
    },
    distinct: ["offerId"],
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { offerId: true, message: true },
  }) : [];
  const prefix = "Önceki kapsam\n";
  const previous = new Map(revisions.map(({ offerId, message }) => [
    offerId, message.startsWith(prefix) ? message.slice(prefix.length) : undefined,
  ]));
  const now = new Date();
  const visible: BuyerIncomingOfferRow[] = offers.map((offer) => {
    const { company } = offer;
    return {
      ...offerDisplayState(offer, now),
      previousScope: previous.get(offer.id),
      company: company && {
        id: company.id,
        name: company.name,
        isVerified: company.isVerified && company.status === "ACTIVE" && !company.deletedAt,
      },
    };
  });
  return { offers: visible, archivedOfferIds, unreadOfferIds };
}

export async function loadBuyerIncomingOfferById(
  userId: string,
  offerId: string,
) {
  return prisma.offer.findFirst({
    where: {
      id: offerId,
      isModerationHidden: false,
      request: {
        createdById: userId,
        deletedAt: null,
        isModerationHidden: false,
      },
      status: { not: "DRAFT" },
      NOT: { submittedById: userId, companyId: null },
    },
    select: { id: true, requestId: true },
  });
}
