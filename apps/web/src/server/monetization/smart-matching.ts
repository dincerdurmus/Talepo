import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { scoreCompanyRequestMatch } from "@/lib/monetization/company-fit";
import type { MatchResult } from "@/lib/monetization/types";
import { REVIEW_HOLD_GUARD } from "@/lib/request/review-hold";
import { preferenceKey, readCompanyPreferences } from "@/server/company/matching-preferences";

export { scoreCompanyRequestMatch };

const requestFields = {
  id: true, categoryId: true, companyId: true, city: true, district: true,
  fieldValues: { select: { textValue: true, numberValue: true, field: { select: { key: true } } } },
} as const;
const companyFields = {
  id: true, city: true, district: true,
  categories: { where: { category: { isActive: true } }, select: { categoryId: true } },
} as const;

export async function matchRequestToCompanies(
  requestId: string,
  options?: { companyIds?: string[]; minScore?: number; corporateOnly?: boolean },
): Promise<MatchResult[]> {
  const request = await prisma.request.findUnique({
    where: { id: requestId, ...REVIEW_HOLD_GUARD, deletedAt: null, category: { isActive: true } },
    select: requestFields,
  });
  if (!request) return [];
  const companies = await prisma.company.findMany({
    where: {
      deletedAt: null,
      status: { in: ["ACTIVE", "PENDING_VERIFICATION"] },
      ...(options?.corporateOnly ? { planTier: "CORPORATE" as const } : {}),
      categories: { some: { categoryId: request.categoryId } },
      id: { in: options?.companyIds, not: request.companyId ?? undefined },
    },
    select: companyFields,
    orderBy: { id: "asc" },
    take: options?.corporateOnly ? 100 : 200,
  });
  const preferences = await readCompanyPreferences(prisma, companies.map(c => c.id), [request.categoryId]);
  const minScore = options?.minScore ?? 30;
  return companies
    .map((company) => scoreCompanyRequestMatch(
      company, request, preferences.get(preferenceKey(company.id, request.categoryId)),
    ))
    .filter((m) => m.score > 0 && m.score >= minScore)
    .sort((a, b) => b.score - a.score);
}

// Only memoize within one server render. List and opportunity cards share
// company preferences, while switching workspaces or refreshing re-reads them.
const companyProfile = cache(async (companyId: string) => {
  const company = await prisma.company.findFirst({
    where: { id: companyId, deletedAt: null, status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] } },
    select: companyFields,
  });
  if (!company) return null;
  const preferences = await readCompanyPreferences(
    prisma, [companyId], company.categories.map((c) => c.categoryId),
  );
  return { company, preferences };
});

export const matchCompanyToRequest = cache(async function matchCompanyToRequest(
  companyId: string,
  requestId: string,
): Promise<MatchResult | null> {
  const [profile, request] = await Promise.all([
    companyProfile(companyId),
    prisma.request.findUnique({
      where: { id: requestId, ...REVIEW_HOLD_GUARD, deletedAt: null, category: { isActive: true } },
      select: requestFields,
    }),
  ]);
  if (!profile || !request || request.companyId === companyId) return null;
  return scoreCompanyRequestMatch(
    profile.company, request, profile.preferences.get(preferenceKey(companyId, request.categoryId)),
  );
});

export async function matchCompanyToRequests(companyId: string, requestIds: string[]) {
  if (!requestIds.length) return [];
  const [profile, requests] = await Promise.all([
    companyProfile(companyId),
    prisma.request.findMany({
      where: { id: { in: requestIds }, ...REVIEW_HOLD_GUARD, deletedAt: null, category: { isActive: true } },
      select: requestFields,
    }),
  ]);
  if (!profile) return [];
  return requests.filter(request => request.companyId !== companyId).map(request =>
    scoreCompanyRequestMatch(
      profile.company, request, profile.preferences.get(preferenceKey(companyId, request.categoryId)),
    ),
  );
}
