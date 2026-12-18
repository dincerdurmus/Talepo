import { Prisma } from "@/generated/prisma/client";
import { awaitingOffersWhere } from "@/server/request/awaiting-offers";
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
    awaitingOffers,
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
    prisma.request.count({ where: awaitingOffersWhere(userId, from, to) }),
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
    awaitingOffers,
    totalOffersReceived,
    averageOffersPerRequest,
    acceptedOutcome,
  };
}

/** One grouped read for the entire chart, constrained to the same cohort as the cards. */
async function getOfferTimeline(owner: AnalyticsOwner, from: Date, to: Date): Promise<OfferTimelineBucket[]> {
  // Don't allocate unbounded buckets for custom API ranges outside the UI.
  if (to <= from || to.getTime() - from.getTime() > 91 * 86_400_000) return [];
  const ranges = offerTimelineRanges(from, to);
  if (!ranges.length) return [];
  const scope = owner.scope === "personal"
    ? Prisma.sql`o."submittedById" = ${owner.userId} AND o."companyId" IS NULL`
    : Prisma.sql`o."companyId" = ${owner.companyId}`;
  const starts = Prisma.join(ranges.map((r) => Prisma.sql`${new Date(r.from)}::timestamp`));
  const rows = await prisma.$queryRaw<{ slot: number; submitted: number; accepted: number }[]>`
    SELECT width_bucket(o."submittedAt", ARRAY[${starts}]) AS slot,
      COUNT(*)::int AS submitted,
      COUNT(*) FILTER (WHERE o.status = 'ACCEPTED')::int AS accepted
    FROM "Offer" o
    WHERE ${scope} AND o.status <> 'DRAFT'
      AND o."submittedAt" >= ${from} AND o."submittedAt" <= ${to}
    GROUP BY 1
  `;
  return ranges.map(({ label, from }, index) => {
    const row = rows.find((r) => r.slot === index + 1);
    return { label, from, submitted: row?.submitted ?? 0, accepted: row?.accepted ?? 0 };
  });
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
    getOfferTimeline(owner, from, to).catch(() => null),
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
