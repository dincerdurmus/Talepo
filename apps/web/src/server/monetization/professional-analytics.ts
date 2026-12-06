import type { Prisma } from "@/generated/prisma/client";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { offerTimelineRanges, type OfferTimelineBucket } from "@/lib/monetization/offer-timeline";
import { summarizeOfferCohort } from "@/lib/monetization/performance-metrics";
import type { WorkspacePerformanceMetrics } from "@/lib/monetization/types";
import { assertCompanyMembership } from "@/lib/panel/company-workspace";
import { BILATERAL_COMPLETED_WHERE } from "@/lib/offer/deal-completion";
import { prisma } from "@/lib/prisma";

const ACTIVE_REQUEST_STATUSES = [
  "PUBLISHED",
  "RECEIVING_OFFERS",
  "OFFER_SELECTED",
  "IN_PROGRESS",
] as const;

const ACCEPTED_REQUEST_STATUSES = [
  "OFFER_SELECTED",
  "IN_PROGRESS",
  "COMPLETED",
] as const;

export type AnalyticsOwner =
  | { scope: "personal"; userId: string }
  | { scope: "company"; companyId: string; companyName: string };

function offerOwnerWhere(owner: AnalyticsOwner): Prisma.OfferWhereInput {
  if (owner.scope === "personal") {
    return { submittedById: owner.userId, companyId: null };
  }
  return { companyId: owner.companyId };
}

function submittedCohortWhere(
  owner: AnalyticsOwner,
  from: Date,
  to: Date,
): Prisma.OfferWhereInput {
  return {
    ...offerOwnerWhere(owner),
    submittedAt: { gte: from, lte: to },
    status: { not: "DRAFT" },
  };
}

async function offerLatencyHours(
  owner: AnalyticsOwner,
  from: Date,
  to: Date,
): Promise<number | null> {
  const rows =
    owner.scope === "personal"
      ? await prisma.$queryRaw<{ hours: number | null }[]>`
          SELECT AVG(
            EXTRACT(EPOCH FROM (o."submittedAt" - r."publishedAt")) / 3600.0
          )::float AS hours
          FROM "Offer" o
          INNER JOIN "Request" r ON r.id = o."requestId"
          WHERE o."submittedById" = ${owner.userId}
            AND o."companyId" IS NULL
            AND o.status <> 'DRAFT'
            AND o."submittedAt" IS NOT NULL
            AND o."submittedAt" >= ${from}
            AND o."submittedAt" <= ${to}
            AND r."publishedAt" IS NOT NULL
            AND o."submittedAt" >= r."publishedAt"
        `
      : await prisma.$queryRaw<{ hours: number | null }[]>`
          SELECT AVG(
            EXTRACT(EPOCH FROM (o."submittedAt" - r."publishedAt")) / 3600.0
          )::float AS hours
          FROM "Offer" o
          INNER JOIN "Request" r ON r.id = o."requestId"
          WHERE o."companyId" = ${owner.companyId}
            AND o.status <> 'DRAFT'
            AND o."submittedAt" IS NOT NULL
            AND o."submittedAt" >= ${from}
            AND o."submittedAt" <= ${to}
            AND r."publishedAt" IS NOT NULL
            AND o."submittedAt" >= r."publishedAt"
        `;

  const hours = rows[0]?.hours;
  if (hours == null || !Number.isFinite(hours) || hours < 0) return null;
  return Math.round(hours * 10) / 10;
}

async function getOfferPerformance(
  owner: AnalyticsOwner,
  from: Date,
  to: Date,
) {
  const grouped = await prisma.offer.groupBy({
    by: ["status"],
    where: submittedCohortWhere(owner, from, to),
    _count: { _all: true },
  });

  const counts: Record<string, number> = {};
  for (const row of grouped) {
    counts[row.status] = row._count._all;
  }

  const offers = summarizeOfferCohort(counts);
  const averageOfferLatencyHours = await offerLatencyHours(owner, from, to);
  const completedTransactions = await prisma.dealOutcome.count({
    where: {
      ...BILATERAL_COMPLETED_WHERE,
      completedAt: { gte: from, lte: to },
      offer: offerOwnerWhere(owner),
    },
  });

  return { ...offers, averageOfferLatencyHours, completedTransactions };
}

async function getPersonalRequestPerformance(
  userId: string,
  from: Date,
  to: Date,
) {
  const publishedWhere = {
    createdById: userId,
    deletedAt: null,
    publishedAt: { gte: from, lte: to },
  } satisfies Prisma.RequestWhereInput;

  const [
    published,
    active,
    withOffers,
    totalOffersReceived,
    acceptedOutcome,
  ] = await Promise.all([
    prisma.request.count({ where: publishedWhere }),
    prisma.request.count({
      where: {
        ...publishedWhere,
        status: { in: [...ACTIVE_REQUEST_STATUSES] },
      },
    }),
    prisma.request.count({
      where: {
        ...publishedWhere,
        offers: { some: { status: { not: "DRAFT" } } },
      },
    }),
    prisma.offer.count({
      where: {
        status: { not: "DRAFT" },
        request: publishedWhere,
      },
    }),
    prisma.request.count({
      where: {
        ...publishedWhere,
        status: { in: [...ACCEPTED_REQUEST_STATUSES] },
      },
    }),
  ]);

  const withoutOffers = Math.max(0, published - withOffers);
  const averageOffersPerRequest =
    published > 0
      ? Math.round((totalOffersReceived / published) * 10) / 10
      : null;

  return {
    published,
    active,
    withOffers,
    withoutOffers,
    totalOffersReceived,
    averageOffersPerRequest,
    acceptedOutcome,
  };
}

/**
 * Firma Analiz grafiği: her dilim kendi groupBy sayımıyla (satır çekilmez).
 * Kabul, dilimde gönderilip şu an kabul edilmiş teklif (gönderim kohortu).
 */
async function getOfferTimeline(owner: AnalyticsOwner, from: Date, to: Date): Promise<OfferTimelineBucket[]> {
  const ranges = offerTimelineRanges(from, to);
  return Promise.all(
    ranges.map(async (range) => {
      const grouped = await prisma.offer.groupBy({
        by: ["status"],
        where: {
          ...offerOwnerWhere(owner),
          status: { not: "DRAFT" },
          submittedAt: { gte: new Date(range.from), lt: new Date(range.to) },
        },
        _count: { _all: true },
      });
      let submitted = 0;
      let accepted = 0;
      for (const row of grouped) {
        submitted += row._count._all;
        if (row.status === "ACCEPTED") accepted += row._count._all;
      }
      return { label: range.label, from: range.from, submitted, accepted };
    }),
  );
}

export async function getWorkspacePerformance(
  owner: AnalyticsOwner,
  from: Date,
  to: Date,
): Promise<WorkspacePerformanceMetrics> {
  const [offers, requests, timelineRows] = await Promise.all([
    getOfferPerformance(owner, from, to),
    owner.scope === "personal"
      ? getPersonalRequestPerformance(owner.userId, from, to)
      : Promise.resolve(null),
    owner.scope === "company" ? getOfferTimeline(owner, from, to).catch(() => null) : Promise.resolve(null),
  ]);

  return {
    scope: owner.scope,
    companyName: owner.scope === "company" ? owner.companyName : null,
    requests,
    offers,
    ...(timelineRows ? { timeline: timelineRows } : {}),
  };
}

/**
 * Authenticated workspace owner for basic Analiz. Page access is not a plan
 * feature. Client must not send owner ids.
 */
export async function resolveAnalyticsOwner(userId: string): Promise<AnalyticsOwner> {
  const entitlements = await resolveEntitlements(
    userId,
    await getCompanyContextOptions(),
  );

  if (entitlements.subject.type !== "company") {
    return { scope: "personal", userId };
  }

  const membership = await assertCompanyMembership(
    userId,
    entitlements.subject.id,
  );
  if (!membership) {
    return { scope: "personal", userId };
  }

  return {
    scope: "company",
    companyId: entitlements.subject.id,
    companyName: entitlements.subject.name?.trim() || "Firma",
  };
}
