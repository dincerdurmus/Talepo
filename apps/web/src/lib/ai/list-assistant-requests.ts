import { buildSupplierVisibilityFilter } from "@/lib/membership/assert-entitlement";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { prisma } from "@/lib/prisma";
import { publicRequestWhere } from "@/server/request/public-visibility";

export type AssistantRequestOption = {
  id: string;
  title: string;
  city: string | null;
  isUrgent: boolean;
  category: { name: string; slug: string };
};

export async function listAssistantRequests(
  userId: string,
  requestId?: string | null,
): Promise<AssistantRequestOption[]> {
  const entitlements = await resolveEntitlements(
    userId,
    await getCompanyContextOptions(),
  );

  if (
    !entitlements.features.ai_offer_assistant &&
    !entitlements.features.advanced_ai_pricing
  ) {
    return [];
  }

  const visibility = buildSupplierVisibilityFilter(entitlements);

  return prisma.request.findMany({
    where: {
      ...publicRequestWhere(),
      ...(requestId ? { id: requestId } : {}),
      createdById: { not: userId },
      ...visibility,
    },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    take: 12,
    select: {
      id: true,
      title: true,
      city: true,
      isUrgent: true,
      category: { select: { name: true, slug: true } },
    },
  });
}
