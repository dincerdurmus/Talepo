import { createHash } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { buildSupplierVisibilityFilter } from "@/lib/membership/assert-entitlement";
import type { EntitlementContext } from "@/lib/membership/types";
import { PUBLIC_REQUEST_OPEN_STATUSES, publicRequestExpiryFilter } from "./public-visibility";

// The first visible detail per matched company counts once, including across
// simultaneous opens by different team members. Do not count page prefetches,
// the demand owner's own workspace, or people browsing in personal mode.
export async function recordMatchedView(
  db: PrismaClient, userId: string, requestId: string, context: EntitlementContext,
) {
  if (context.subject.type !== "company" || context.userId !== userId) return;
  const companyId = context.subject.id;
  const now = new Date();
  const match = await db.requestMatch.findFirst({
    where: {
      companyId, requestId,
      company: { deletedAt: null, status: "ACTIVE", members: { some: { userId, status: "ACTIVE" } } },
      request: {
        deletedAt: null, isModerationHidden: false, categoryPausedAt: null,
        publishedAt: { lte: now }, status: { in: [...PUBLIC_REQUEST_OPEN_STATUSES] },
        createdById: { not: userId }, category: { isActive: true },
        AND: [
          { OR: [{ companyId: null }, { companyId: { not: companyId } }] },
          publicRequestExpiryFilter(now),
          buildSupplierVisibilityFilter(context, now),
        ],
      },
    },
    select: { id: true },
  });
  if (!match) return;

  const key = createHash("sha256").update(JSON.stringify([requestId, companyId])).digest("hex");
  const id = "matched-view-" + key;
  // The primary key is common to all members. A deterministic receipt and
  // the counter increment commit together. No content, IP or device data.
  await db.$transaction(async tx => {
    const inserted = await tx.idempotencyRecord.createMany({
      data: [{ id, userId, scope: "request.matched-view", key, resourceId: requestId }],
      skipDuplicates: true,
    });
    if (inserted.count) {
      // A view is not an edit of the buyer's request. Preserve updatedAt.
      const changed = await tx.$executeRaw`
        UPDATE "Request" SET "viewCount" = "viewCount" + 1
        WHERE id = ${requestId} AND "deletedAt" IS NULL AND NOT "isModerationHidden"
          AND EXISTS (SELECT 1 FROM "RequestMatch" WHERE id = ${match.id} AND "requestId" = ${requestId})
      `;
      if (!changed) throw new Error("Eşleşme artık geçerli değil.");
    }
  });
}
