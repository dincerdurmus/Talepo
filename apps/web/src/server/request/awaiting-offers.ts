import type { Prisma } from "@/generated/prisma/client";
import { publicRequestWhere } from "@/server/request/public-visibility";

/** Shared by the Analiz count and the list opened from Maira's suggestion. */
export function awaitingOffersWhere(
  userId: string,
  from: Date,
  to: Date,
): Prisma.RequestWhereInput {
  return {
    ...publicRequestWhere(),
    createdById: userId,
    publishedAt: { gte: from, lte: to },
    offers: { none: { status: { not: "DRAFT" } } },
  };
}
