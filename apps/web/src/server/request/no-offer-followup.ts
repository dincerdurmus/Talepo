import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Only the current step is eligible. No catch-up flood on first deployment,
 * no changes to distribution, and no email delivery. Lock and insert together
 * so concurrent processes cannot send the same step twice.
 */
export async function runNoOfferFollowup(
  now: Date,
  db: Pick<Prisma.TransactionClient, "$executeRaw"> = prisma,
): Promise<number> {
  // Prisma DateTime columns store UTC wall time. Bind UTC text as timestamp
  // so even a non-UTC Postgres connection respects the exact step boundaries.
  const utc = now.toISOString();
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  return db.$executeRaw`
    INSERT INTO "Notification"
      ("id", "userId", "requestId", "type", "title", "message", "actionUrl", "createdAt", "updatedAt")
    SELECT d.key, r."createdById", r.id, 'GENERAL',
      CASE WHEN s.later THEN 'Teslim bölgeniz esnek mi?' ELSE 'Talebinizin ayrıntılarını kontrol edin' END,
      '“' || r.title || '” için henüz teklif gelmedi. ' ||
      CASE WHEN s.later THEN 'Uygunsa teslim bölgesini düzenleyebilirsiniz. Bölgeniz yalnızca siz kaydederseniz değişir.'
           ELSE 'Miktarı, teslim tarihini ve teknik özellikleri netleştirerek firmaların fiyat vermesini kolaylaştırabilirsiniz.' END,
      '/panel/taleplerim/' || r.id, ${utc}::timestamp, ${utc}::timestamp
    FROM "Request" r
    JOIN "Category" c ON c.id = r."categoryId" AND c."isActive"
    JOIN "User" u ON u.id = r."createdById" AND u.status = 'ACTIVE' AND u."deletedAt" IS NULL
      AND (u."moderationRestrictedUntil" IS NULL OR u."moderationRestrictedUntil" <= ${utc}::timestamp)
    CROSS JOIN LATERAL (SELECT r."publishedAt" <= ${ago(48)}::timestamp AS later) s
    CROSS JOIN LATERAL (
      SELECT 'no-offer-' || CASE WHEN s.later THEN '48-' ELSE '12-' END || r.id AS key
    ) d
    WHERE r.status IN ('PUBLISHED', 'RECEIVING_OFFERS')
      AND r."deletedAt" IS NULL AND NOT r."isModerationHidden" AND r."categoryPausedAt" IS NULL
      AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
      AND coalesce(r."expiresAt", r."publishedAt" + interval '1 month') > ${utc}::timestamp
      AND ((r."publishedAt" <= ${ago(12)}::timestamp AND r."publishedAt" > ${ago(24)}::timestamp)
        OR (s.later AND r."publishedAt" > ${ago(72)}::timestamp AND trim(r.city) <> ''))
      AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."requestId" = r.id
        AND (o.status = 'ACCEPTED' OR (o.status <> 'DRAFT' AND NOT o."isModerationHidden" AND o."submittedAt" IS NOT NULL)))
      AND NOT EXISTS (SELECT 1 FROM "Notification" n WHERE n.id = d.key)
    ORDER BY r."publishedAt", r.id
    LIMIT 100
    FOR UPDATE OF r SKIP LOCKED
    ON CONFLICT ("id") DO NOTHING
  `;
}
