import { Prisma } from "@/generated/prisma/client";
import { offerCostKey, offerCostObservation, readOfferCost } from "@/lib/offer/offer-cost";
import type { EntitlementContext } from "@/lib/membership/types";
import { canAccessRequest } from "@/lib/membership/assert-entitlement";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { hasFeature } from "@/lib/membership/entitlements";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import {
  canRevealOfferStats,
  computeOfferPriceStats,
  emptyOfferIntelligence,
  OFFER_INTELLIGENCE_FEATURE,
  OFFER_INTELLIGENCE_STATUSES,
  toMoney,
  viewerVsMedianPct,
  type OfferIntelligenceDTO,
} from "@/lib/monetization/offer-intelligence";
import { prisma } from "@/lib/prisma";

export class OfferIntelligenceLookupError extends Error {
  code: "NOT_FOUND" | "ACCESS_DENIED";

  constructor(code: "NOT_FOUND" | "ACCESS_DENIED", message: string) {
    super(message);
    this.name = "OfferIntelligenceLookupError";
    this.code = code;
  }
}

const MARKETPLACE_REQUEST_STATUSES = [
  "PUBLISHED",
  "RECEIVING_OFFERS",
  "OFFER_SELECTED",
  "IN_PROGRESS",
] as const;

type Lookup = OfferIntelligenceDTO | OfferIntelligenceLookupError;

/** The detail, API and exposure paths retain their single-request contract. */
export async function getRequestOfferIntelligence(input: {
  userId: string;
  requestId: string;
}): Promise<OfferIntelligenceDTO> {
  const results = await lookupIntelligence({ userId: input.userId }, [input.requestId]);
  const result = results.get(input.requestId)!;
  if (result instanceof OfferIntelligenceLookupError) throw result;
  return result;
}

/** Use only the context resolved by the server for this page and workspace. */
export function getRequestOfferIntelligenceBatch(input: {
  entitlements: EntitlementContext;
  requestIds: readonly string[];
}) {
  return lookupIntelligence(input.entitlements, input.requestIds);
}

async function lookupIntelligence(
  input: { userId: string } | EntitlementContext,
  requestIds: readonly string[],
): Promise<Map<string, Lookup>> {
  const results = new Map<string, Lookup>();
  const ids = [...new Set(requestIds)];
  if (!ids.length) return results;

  const requests = await prisma.request.findMany({
    where: {
      id: { in: ids },
      deletedAt: null,
      status: { in: [...MARKETPLACE_REQUEST_STATUSES] },
    },
    select: { id: true, createdById: true, visibleToSuppliersAt: true },
  });
  const byId = new Map(requests.map(request => [request.id, request]));
  const eligible: string[] = [];
  let entitlements = "subject" in input ? input : undefined;
  for (const id of ids) {
    const request = byId.get(id);
    if (!request) {
      results.set(id, new OfferIntelligenceLookupError("NOT_FOUND", "Talep bulunamadı."));
    } else if (request.createdById === input.userId) {
      results.set(id, emptyOfferIntelligence("NOT_APPLICABLE"));
    } else {
      entitlements ??= await resolveEntitlements(input.userId, await getCompanyContextOptions());
      if (!canAccessRequest(entitlements, request)) {
        results.set(id, new OfferIntelligenceLookupError(
          "ACCESS_DENIED", "Bu talep henüz erişime açık değil.",
        ));
      } else if (!hasFeature(entitlements.features, OFFER_INTELLIGENCE_FEATURE)) {
        results.set(id, emptyOfferIntelligence("LOCKED_PLAN"));
      } else {
        eligible.push(id);
      }
    }
  }
  if (!eligible.length || !entitlements) return results;

  const companyId =
    entitlements.subject.type === "company" ? entitlements.subject.id : null;
  // Filters and archive selections must not change which quote represents the viewer.
  const viewerOffers = await prisma.offer.findMany({
    where: {
      requestId: { in: eligible },
      status: { in: [...OFFER_INTELLIGENCE_STATUSES] },
      ...(companyId
        ? { companyId }
        : { submittedById: input.userId, companyId: null }),
    },
    orderBy: [{ submittedAt: "desc" }, { createdAt: "desc" }],
    distinct: ["requestId"],
    select: {
      id: true, requestId: true, amount: true, currency: true,
      priceObservations: offerCostObservation,
    },
  });
  const viewers = new Map(viewerOffers.map(offer => [offer.requestId, offer]));
  type Cohort = {
    currency: (typeof viewerOffers)[number]["currency"];
    key: string | null;
    ids: string[];
  };
  const cohorts = new Map<string, Cohort>();
  const comparable = new Map<string, (typeof viewerOffers)[number]>();
  for (const id of eligible) {
    const viewer = viewers.get(id);
    if (!viewer) {
      results.set(id, emptyOfferIntelligence("LOCKED_OWN_OFFER"));
      continue;
    }
    const key = offerCostKey(readOfferCost(viewer));
    const hasTerms = viewer.priceObservations.some(({ metadata }) =>
      metadata && typeof metadata === "object" && "offerCostV1" in metadata);
    if (hasTerms && !key) {
      results.set(id, emptyOfferIntelligence("INSUFFICIENT_SAMPLE", {
        otherCount: 0, viewerAmount: toMoney(Number(viewer.amount)), currency: viewer.currency,
      }));
      continue;
    }
    const group = JSON.stringify([viewer.currency, key]);
    const cohort = cohorts.get(group) ?? { currency: viewer.currency, key, ids: [] as string[] };
    cohort.ids.push(id);
    cohorts.set(group, cohort);
    comparable.set(id, viewer);
  }
  if (!comparable.size) return results;

  // Keep request ids paired with their own currency and cost terms. Grouping
  // reduces repeated JSON predicates; the anonymity threshold is still per request.
  const where: Prisma.OfferWhereInput = {
    id: { notIn: [...comparable.values()].map(viewer => viewer.id) },
    status: { in: [...OFFER_INTELLIGENCE_STATUSES] },
    OR: [...cohorts.values()].map(({ ids, currency, key }) => ({
      requestId: { in: ids },
      currency,
      priceObservations: key
        ? { some: { sourceType: "TALEPO_OFFER", metadata: { path: ["comparisonKeyV1"], equals: key } } }
        : { none: { sourceType: "TALEPO_OFFER", metadata: { path: ["offerCostV1"], not: Prisma.DbNull } } },
    })),
  };
  const others = comparable.size === 1
    ? [{
        id: [...comparable.keys()][0]!,
        offers: await prisma.offer.findMany({ where, select: { amount: true } }),
      }]
    : await prisma.request.findMany({
        where: { id: { in: [...comparable.keys()] } },
        select: { id: true, offers: { where, select: { amount: true } } },
      });
  const prices = new Map(others.map(row => [row.id, row.offers]));
  for (const [id, viewer] of comparable) {
    const amounts = (prices.get(id) ?? []).map(row => Number(row.amount));
    results.set(id, summarize(toMoney(Number(viewer.amount)), viewer.currency, amounts));
  }
  return results;
}

function summarize(viewerAmount: number, currency: string, others: number[]): OfferIntelligenceDTO {
  const otherCount = others.length;
  if (!canRevealOfferStats(otherCount)) {
    return emptyOfferIntelligence("INSUFFICIENT_SAMPLE", {
      otherCount,
      viewerAmount,
      currency,
    });
  }

  const stats = computeOfferPriceStats(others);
  if (!stats) {
    return emptyOfferIntelligence("INSUFFICIENT_SAMPLE", {
      otherCount,
      viewerAmount,
      currency,
    });
  }

  return {
    state: "READY",
    currency,
    otherCount: stats.count,
    min: stats.min,
    max: stats.max,
    median: stats.median,
    average: stats.average,
    viewerAmount,
    viewerVsMedianPct: viewerVsMedianPct(viewerAmount, stats.median),
  };
}
