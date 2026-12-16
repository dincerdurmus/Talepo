import {
  formatMemberSince,
  formatParticipantLocation,
  type PublicCompanyProfileDto,
  type PublicProfileDto,
  type PublicUserProfileDto,
} from "@/lib/profile/public-profile";
import {
  buildCompanyVerifiedIndicators,
  buildUserVerifiedIndicators,
} from "@/lib/profile/verified-indicators";
import { prisma } from "@/lib/prisma";
import { providerHistories } from "@/server/offer/provider-history";
import {
  getCompanyTrustSummary,
  getUserTrustSummary,
} from "@/server/offer/trust-summary";
import { ratingDistributionForTarget } from "@/server/profile/self-profile-trust";

import {
  assertConversationParticipantAccess,
  isSelfProfile,
  PublicProfileAccessError,
} from "./public-profile-access";

/** Provider-side expertise only — never buyer-created request categories. */
async function loadUserCategories(userId: string): Promise<string[]> {
  const rows = await prisma.offer.findMany({
    where: {
      submittedById: userId,
      companyId: null,
      status: { in: ["SUBMITTED", "VIEWED", "ACCEPTED"] },
      request: { category: { isActive: true } },
    },
    include: {
      request: { select: { category: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 24,
  });
  const names = rows
    .map((row) => row.request.category?.name)
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)].slice(0, 6);
}

async function loadCompanyCategories(companyId: string): Promise<string[]> {
  const rows = await prisma.companyCategory.findMany({
    where: { companyId, category: { isActive: true } },
    select: { category: { select: { name: true } } },
    take: 8,
  });
  return rows.map((row) => row.category.name);
}

export async function getPublicUserProfile(
  viewerUserId: string,
  targetUserId: string,
  options?: { conversationId?: string },
): Promise<PublicUserProfileDto> {
  if (!isSelfProfile(viewerUserId, targetUserId)) {
    if (!options?.conversationId) {
      throw new PublicProfileAccessError("Profil bulunamadı.", 404);
    }
    const offer = await assertConversationParticipantAccess(
      viewerUserId,
      options.conversationId,
    );
    if (offer.request.createdById === targetUserId) return loadConversationBuyer(offer);
    if (offer.companyId || offer.submittedById !== targetUserId) {
      throw new PublicProfileAccessError("Profil bulunamadı.", 404);
    }
  }
  return loadUserProfile(targetUserId, true);
}

// Sohbetteki "Alıcı" etiketi profil çekmecesinde de teklif kabulüne kadar korunur.
function loadConversationBuyer(offer: Awaited<ReturnType<typeof assertConversationParticipantAccess>>) {
  if (offer.status !== "ACCEPTED") {
    throw new PublicProfileAccessError("Profil bulunamadı.", 404);
  }
  return loadUserProfile(offer.request.createdById, false);
}

async function loadUserProfile(targetUserId: string, asProvider: boolean): Promise<PublicUserProfileDto> {
  const user = await prisma.user.findFirst({
    where: { id: targetUserId, deletedAt: null, status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      image: true,
      biography: true,
      city: true,
      district: true,
      country: true,
      createdAt: true,
      emailVerified: true,
    },
  });

  if (!user) {
    throw new PublicProfileAccessError("Profil bulunamadı.", 404);
  }

  const [trust, expertiseCategories, ratingDistribution, history] = await Promise.all([
    getUserTrustSummary(user.id),
    loadUserCategories(user.id),
    ratingDistributionForTarget({
      targetType: "USER",
      targetUserId: user.id,
      reviewerSide: "BUYER",
    }),
    asProvider ? providerHistories(prisma, [user.id], []) : [],
  ]);

  const verifiedIndicators = buildUserVerifiedIndicators({
    emailVerified: user.emailVerified,
  });

  return {
    kind: "user",
    id: user.id,
    displayName: user.name?.trim() || "Kullanıcı",
    avatarUrl: user.image,
    accountType: "personal",
    biography: user.biography,
    locationLabel: formatParticipantLocation(user.city, user.country),
    memberSinceLabel: formatMemberSince(user.createdAt),
    expertiseCategories,
    providerHistory: history[0]?.history,
    trust: {
      completedTransactions: trust.completedTransactions,
      reviewCount: trust.reviewCount,
      averageRating: trust.averageRating,
    },
    verifiedIndicators,
    ratingDistribution,
    recentVisibleReviews: trust.recentComments.slice(0, 5),
  };
}

export async function getPublicCompanyProfile(
  viewerUserId: string,
  companyId: string,
  options: {
    conversationId: string;
    representativeUserId?: string | null;
  },
): Promise<PublicCompanyProfileDto> {
  const offer = await assertConversationParticipantAccess(
    viewerUserId,
    options.conversationId,
  );
  if (companyId !== offer.companyId ||
      (options.representativeUserId && options.representativeUserId !== offer.submittedById)) {
    throw new PublicProfileAccessError("Profil bulunamadı.", 404);
  }
  return loadCompanyProfile(companyId, options.representativeUserId);
}

async function loadCompanyProfile(
  companyId: string,
  representativeUserId?: string | null,
): Promise<PublicCompanyProfileDto> {
  const company = await prisma.company.findFirst({
    where: { id: companyId, deletedAt: null },
    select: {
      id: true,
      name: true,
      description: true,
      logoUrl: true,
      city: true,
      district: true,
      country: true,
      isVerified: true,
      status: true,
      createdAt: true,
    },
  });

  if (!company) {
    throw new PublicProfileAccessError("Profil bulunamadı.", 404);
  }

  const [trust, expertiseCategories, ratingDistribution, history, rep] = await Promise.all([
    getCompanyTrustSummary(company.id),
    loadCompanyCategories(company.id),
    ratingDistributionForTarget({
      targetType: "COMPANY",
      targetCompanyId: company.id,
      reviewerSide: "BUYER",
    }),
    providerHistories(prisma, [], [company.id]),
    representativeUserId ? prisma.user.findFirst({
      where: { id: representativeUserId, deletedAt: null, status: "ACTIVE" },
      select: { name: true, image: true },
    }) : null,
  ]);

  const verifiedIndicators = buildCompanyVerifiedIndicators({
    isVerified: company.isVerified && company.status === "ACTIVE",
  });

  return {
    kind: "company",
    id: company.id,
    displayName: company.name,
    avatarUrl: company.logoUrl,
    accountType: "company",
    companyName: company.name,
    representativeName: rep?.name?.trim() || null,
    representativeAvatarUrl: rep?.image ?? null,
    biography: company.description,
    locationLabel: formatParticipantLocation(company.city, company.country),
    memberSinceLabel: formatMemberSince(company.createdAt),
    expertiseCategories,
    providerHistory: history[0]?.history,
    trust: {
      completedTransactions: trust.completedTransactions,
      reviewCount: trust.reviewCount,
      averageRating: trust.averageRating,
    },
    verifiedIndicators,
    ratingDistribution,
    recentVisibleReviews: trust.recentComments.slice(0, 5),
  };
}

export async function getConversationCounterpartProfile(
  viewerUserId: string,
  conversationId: string,
): Promise<PublicProfileDto> {
  const offer = await assertConversationParticipantAccess(viewerUserId, conversationId);
  const target = offer.request.createdById === viewerUserId
    ? offer.submittedById
    : offer.request.createdById;
  return loadParticipantProfile(offer, target);
}

export async function resolvePublicProfileByUserId(
  viewerUserId: string,
  targetUserId: string,
  conversationId: string,
): Promise<PublicProfileDto> {
  const offer = await assertConversationParticipantAccess(viewerUserId, conversationId);
  return loadParticipantProfile(offer, targetUserId);
}

// Bind the target to the same offer that established conversation access.
// A company representative's personal seller history is never substituted.
function loadParticipantProfile(
  offer: Awaited<ReturnType<typeof assertConversationParticipantAccess>>,
  targetUserId: string,
) {
  if (targetUserId === offer.request.createdById) return loadConversationBuyer(offer);
  if (targetUserId !== offer.submittedById) {
    throw new PublicProfileAccessError("Profil bulunamadı.", 404);
  }
  return offer.companyId
    ? loadCompanyProfile(offer.companyId, offer.submittedById)
    : loadUserProfile(targetUserId, true);
}
