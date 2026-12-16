/**
 * FİRMA ANA SAYFASI VERİSİ (kurucu, 2026-12-06: "teknoloji firmasına yakışır
 * bir hale gelsin", tasarım onayı aynı gün).
 *
 * Sayfam'ın firma görünümü için tek sorgu katmanı. Sayılar gerçek kayıtlardan
 * gelir; uydurma skor ya da tahmini değer yoktur. Okunamayan bir parça sayfayı
 * düşürmez, o parça boş döner.
 */

import { prisma } from "@/lib/prisma";
import { buildSupplierVisibilityFilter } from "@/lib/membership/assert-entitlement";
import type { EntitlementContext } from "@/lib/membership/types";
import { attributedRequestDetailHref } from "@/server/offer/attributed-request-href";
import { publicRequestExpiryFilter } from "@/server/request/public-visibility";

const OPEN_STATUSES = ["PUBLISHED", "RECEIVING_OFFERS"] as ["PUBLISHED", "RECEIVING_OFFERS"];

export type CorporateProfileStep = { key: string; label: string; done: boolean };

export type CorporateHomeData = {
  company: {
    id: string;
    name: string;
    logoUrl: string | null;
    coverUrl: string | null;
    isVerified: boolean;
    location: string | null;
    categoryNames: string[];
    memberCount: number;
  };
  profile: { percent: number; steps: CorporateProfileStep[] };
  metrics: {
    matchedOpen: number;
    offersTotal: number;
    offersWaiting: number;
    offersAccepted: number;
  };
  requests: Array<{
    id: string;
    title: string;
    categorySlug: string;
    categoryName: string;
    city: string | null;
    district: string | null;
    coverImageUrl: string | null;
    meta: string;
    href: string;
  }>;
  team: Array<{ initials: string; name: string }>;
};

function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toLocaleUpperCase("tr");
  return (parts[0] ?? "?").slice(0, 2).toLocaleUpperCase("tr");
}

/** "12 dk önce", "3 saat önce", "dün", "5 Ara" */
export function corporateRelativeTime(date: Date, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.round((now.getTime() - date.getTime()) / 60000));
  if (minutes < 1) return "şimdi";
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} saat önce`;
  if (hours < 48) return "dün";
  return date.toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

/** Profil adımları: firmanın müşteriye görünen yüzü. Vergi bilgisi gizli olduğu için sayılmaz. */
export function corporateProfileSteps(company: {
  logoUrl: string | null;
  coverUrl: string | null;
  description: string | null;
  websiteUrl: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  categoryCount: number;
}): { percent: number; steps: CorporateProfileStep[] } {
  const steps: CorporateProfileStep[] = [
    { key: "logo", label: "Logo", done: Boolean(company.logoUrl) },
    { key: "cover", label: "Kapak görseli", done: Boolean(company.coverUrl) },
    { key: "description", label: "Kısa tanıtım", done: Boolean(company.description?.trim()) },
    { key: "categories", label: "Hizmet kategorileri", done: company.categoryCount > 0 },
    { key: "contact", label: "İletişim ve konum", done: Boolean((company.phone?.trim() || company.email?.trim()) && company.city?.trim()) },
    { key: "website", label: "Web sitesi", done: Boolean(company.websiteUrl?.trim()) },
  ];
  const percent = Math.round((steps.filter((s) => s.done).length / steps.length) * 100);
  return { percent, steps };
}

export async function loadCorporateHomeData(input: {
  userId: string;
  companyId: string;
  entitlements: EntitlementContext;
}): Promise<CorporateHomeData | null> {
  const company = await prisma.company.findFirst({
    where: { id: input.companyId, deletedAt: null },
    select: {
      id: true,
      name: true,
      logoUrl: true,
      coverUrl: true,
      isVerified: true,
      status: true,
      city: true,
      district: true,
      description: true,
      websiteUrl: true,
      phone: true,
      email: true,
      categories: { select: { category: { select: { name: true } } } },
      members: {
        where: { status: "ACTIVE" },
        select: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!company) return null;

  const openRequest = {
    deletedAt: null,
    isModerationHidden: false,
    createdById: { not: input.userId },
    status: { in: OPEN_STATUSES },
    categoryPausedAt: null,
    category: { isActive: true },
    AND: [publicRequestExpiryFilter()],
    ...buildSupplierVisibilityFilter(input.entitlements),
  };

  const [matchedOpen, offersTotal, offersWaiting, offersAccepted, matches] = await Promise.all([
    prisma.requestMatch.count({ where: { companyId: company.id, request: openRequest } }).catch(() => 0),
    prisma.offer.count({ where: { companyId: company.id, status: { not: "DRAFT" } } }).catch(() => 0),
    prisma.offer.count({ where: { companyId: company.id, status: { in: ["SUBMITTED", "VIEWED"] } } }).catch(() => 0),
    prisma.offer.count({ where: { companyId: company.id, status: "ACCEPTED" } }).catch(() => 0),
    prisma.requestMatch
      .findMany({
        where: { companyId: company.id, request: openRequest },
        orderBy: [{ createdAt: "desc" }],
        take: 4,
        select: {
          request: {
            select: {
              id: true,
              title: true,
              city: true,
              district: true,
              coverImageUrl: true,
              createdAt: true,
              publishedAt: true,
              category: { select: { name: true, slug: true } },
            },
          },
        },
      })
      .catch(() => []),
  ]);

  const now = new Date();
  const categoryNames = company.categories.map((row) => row.category.name);
  const location = [company.city, company.district].filter((part) => part?.trim()).join(", ") || null;

  return {
    company: {
      id: company.id,
      name: company.name,
      logoUrl: company.logoUrl,
      coverUrl: company.coverUrl,
      isVerified: company.isVerified && company.status === "ACTIVE",
      location,
      categoryNames,
      memberCount: company.members.length,
    },
    profile: corporateProfileSteps({ ...company, categoryCount: categoryNames.length }),
    metrics: { matchedOpen, offersTotal, offersWaiting, offersAccepted },
    requests: matches.map(({ request }) => ({
      id: request.id,
      title: request.title,
      categorySlug: request.category.slug,
      categoryName: request.category.name,
      city: request.city,
      district: request.district,
      coverImageUrl: request.coverImageUrl,
      meta: [request.city, corporateRelativeTime(request.publishedAt ?? request.createdAt, now)]
        .filter(Boolean)
        .join(" · "),
      href: attributedRequestDetailHref({ userId: input.userId, requestId: request.id, source: "DISCOVERY" }),
    })),
    team: company.members.slice(0, 5).map((m) => ({
      initials: initialsOf(m.user.name ?? m.user.email),
      name: m.user.name?.trim() || m.user.email || "Üye",
    })),
  };
}
