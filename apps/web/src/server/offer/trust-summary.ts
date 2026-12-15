import {
  emptyTrustSummary,
  revealedReviewWhere,
  roundAverageRating,
  type TrustSummary,
} from "@/lib/offer/deal-review";
import { prisma } from "@/lib/prisma";
import type { ProviderTrust } from "@/lib/offer/provider-trust";
import { providerResponseBands } from "@/server/offer/provider-response";
import { providerHistories } from "@/server/offer/provider-history";
import { BILATERAL_COMPLETED_WHERE } from "@/lib/offer/deal-completion";
import {
  countCompletedTransactions,
  loadCompletedTransactionCounts,
} from "@/server/price-intelligence/deal-outcome";

export type TrustComment = {
  rating: number;
  comment: string;
  reviewerSide: "BUYER" | "PROVIDER";
  createdAt: string;
};

export type TrustSummaryWithComments = TrustSummary & {
  recentComments: TrustComment[];
};

function fromAgg(
  completedTransactions: number,
  reviewCount: number,
  avg: number | null,
  recentComments: TrustComment[] = [],
): TrustSummaryWithComments {
  return {
    completedTransactions,
    reviewCount,
    averageRating:
      reviewCount > 0 && avg != null ? roundAverageRating(avg) : null,
    recentComments,
  };
}

/** Personal provider trust: completed personal offers + buyer→user reviews. */
export async function getUserTrustSummary(
  userId: string,
): Promise<TrustSummaryWithComments> {
  const visible = revealedReviewWhere();
  const [completedTransactions, agg, recent] = await Promise.all([
    countCompletedTransactions({ personalProviderUserId: userId }),
    prisma.dealReview.aggregate({
      where: {
        targetType: "USER",
        targetUserId: userId,
        reviewerSide: "BUYER",
        ...visible,
      },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.dealReview.findMany({
      where: {
        targetType: "USER",
        targetUserId: userId,
        reviewerSide: "BUYER",
        comment: { not: null },
        ...visible,
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        rating: true,
        comment: true,
        reviewerSide: true,
        createdAt: true,
      },
    }),
  ]);

  return fromAgg(
    completedTransactions,
    agg._count._all,
    agg._avg.rating,
    recent
      .filter((row) => Boolean(row.comment))
      .map((row) => ({
        rating: row.rating,
        comment: row.comment as string,
        reviewerSide: row.reviewerSide,
        createdAt: row.createdAt.toISOString(),
      })),
  );
}

export async function getCompanyTrustSummary(
  companyId: string,
): Promise<TrustSummaryWithComments> {
  const visible = revealedReviewWhere();
  const [completedTransactions, agg, recent] = await Promise.all([
    countCompletedTransactions({ companyId }),
    prisma.dealReview.aggregate({
      where: {
        targetType: "COMPANY",
        targetCompanyId: companyId,
        reviewerSide: "BUYER",
        ...visible,
      },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.dealReview.findMany({
      where: {
        targetType: "COMPANY",
        targetCompanyId: companyId,
        reviewerSide: "BUYER",
        comment: { not: null },
        ...visible,
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        rating: true,
        comment: true,
        reviewerSide: true,
        createdAt: true,
      },
    }),
  ]);

  return fromAgg(
    completedTransactions,
    agg._count._all,
    agg._avg.rating,
    recent
      .filter((row) => Boolean(row.comment))
      .map((row) => ({
        rating: row.rating,
        comment: row.comment as string,
        reviewerSide: row.reviewerSide,
        createdAt: row.createdAt.toISOString(),
      })),
  );
}

export async function getBuyerTrustSummary(
  userId: string,
): Promise<TrustSummaryWithComments> {
  const visible = revealedReviewWhere();
  const [completedTransactions, agg] = await Promise.all([
    countCompletedTransactions({ buyerUserId: userId }),
    prisma.dealReview.aggregate({
      where: {
        targetType: "USER",
        targetUserId: userId,
        reviewerSide: "PROVIDER",
        ...visible,
      },
      _avg: { rating: true },
      _count: { _all: true },
    }),
  ]);
  return fromAgg(completedTransactions, agg._count._all, agg._avg.rating);
}

export async function loadProviderTrustSummaries(input: {
  personalUserIds: string[];
  companyIds: string[];
}) {
  const personalIds = [...new Set(input.personalUserIds.filter(Boolean))];
  const companyIds = [...new Set(input.companyIds.filter(Boolean))];
  const personal = new Map<string, ProviderTrust>();
  const company = new Map<string, ProviderTrust>();

  for (const id of personalIds) personal.set(id, emptyTrustSummary());
  for (const id of companyIds) company.set(id, emptyTrustSummary());

  const visible = revealedReviewWhere();
  const [completedCounts, reviews, responses, histories] = await Promise.all([
    loadCompletedTransactionCounts({
      personalUserIds: personalIds,
      companyIds,
    }),
    personalIds.length || companyIds.length
      ? prisma.dealReview.groupBy({
          by: ["targetType", "targetUserId", "targetCompanyId"],
          where: {
            reviewerSide: "BUYER",
            AND: [
              visible,
              { dealOutcome: BILATERAL_COMPLETED_WHERE },
              {
                OR: [
                  ...(personalIds.length
                    ? [
                        {
                          targetType: "USER" as const,
                          targetUserId: { in: personalIds },
                        },
                      ]
                    : []),
                  ...(companyIds.length
                    ? [
                        {
                          targetType: "COMPANY" as const,
                          targetCompanyId: { in: companyIds },
                        },
                      ]
                    : []),
                ],
              },
            ],
          },
          _avg: { rating: true },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    providerResponseBands(prisma, personalIds, companyIds),
    providerHistories(prisma, personalIds, companyIds),
  ]);

  for (const [id, n] of completedCounts.personal) {
    personal.set(id, { ...emptyTrustSummary(), completedTransactions: n });
  }
  for (const [id, n] of completedCounts.company) {
    company.set(id, { ...emptyTrustSummary(), completedTransactions: n });
  }

  for (const row of reviews) {
    const isCompany = row.targetType === "COMPANY";
    const id = isCompany ? row.targetCompanyId : row.targetUserId;
    const providers = isCompany ? company : personal;
    if (!id || row._avg.rating == null) continue;
    const current = providers.get(id);
    if (!current) continue;
    providers.set(id, {
      ...current,
      reviewCount: row._count._all,
      averageRating: roundAverageRating(row._avg.rating),
    });
  }

  for (const { company: isCompany, provider, replyBand } of responses) {
    const providers = isCompany ? company : personal;
    const trust = providers.get(provider);
    if (trust && replyBand) providers.set(provider, { ...trust, replyBand });
  }

  for (const { company: isCompany, provider, history } of histories) {
    const providers = isCompany ? company : personal;
    const trust = providers.get(provider);
    if (trust) providers.set(provider, { ...trust, history });
  }

  return { personal, company };
}

export function trustForOfferProvider(
  maps: {
    personal: Map<string, ProviderTrust>;
    company: Map<string, ProviderTrust>;
  },
  offer: { company?: { id: string } | null; submittedBy: { id: string } },
): ProviderTrust {
  if (offer.company) {
    return maps.company.get(offer.company.id) ?? emptyTrustSummary();
  }
  return maps.personal.get(offer.submittedBy.id) ?? emptyTrustSummary();
}
