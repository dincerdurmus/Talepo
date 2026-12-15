import type { Prisma } from "@/generated/prisma/client";
import { EXPIRY_NOTICE_TITLE } from "@/lib/notifications/topics";
import { REQUEST_EXTENSION_WINDOW_DAYS } from "@/server/request/public-visibility";
import { prisma } from "@/lib/prisma";
import { EXPIRY_BATCH_SIZE } from "./expiry-scheduler";

/**
 * One in-app reminder per request and publication deadline. The deadline is
 * part of the primary key, so a retry, even after the user read the notice,
 * cannot send it twice. Keep the limit AFTER excluding prior deliveries.
 * Only the inbox is updated. No email or request lifecycle changes.
 */
export async function createRequestExpiryNotifications(
  now: Date,
  db: Pick<Prisma.TransactionClient, "$executeRaw"> = prisma,
) {
  const until = new Date(now.getTime() + REQUEST_EXTENSION_WINDOW_DAYS * 86_400_000);
  return db.$executeRaw`
    INSERT INTO "Notification"
      ("id", "userId", "requestId", "type", "title", "message", "actionUrl", "createdAt", "updatedAt")
    SELECT d.key, r."createdById", r.id, 'GENERAL', ${EXPIRY_NOTICE_TITLE},
           '“' || r.title || '” için yayın bitişi ' ||
           to_char(e.deadline AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') ||
           ' (TSİ). Talebiniz hâlâ geçerliyse ayrıntılardan süreyi uzatabilirsiniz.',
           '/panel/taleplerim/' || r.id, ${now}, ${now}
    FROM "Request" r
    JOIN "Category" c ON c.id = r."categoryId" AND c."isActive"
    JOIN "User" u ON u.id = r."createdById" AND u.status = 'ACTIVE' AND u."deletedAt" IS NULL
    -- Legacy rows use the same UTC calendar month as requestExtensionState.
    CROSS JOIN LATERAL (
      SELECT coalesce(r."expiresAt", r."publishedAt" + interval '1 month') AS deadline
    ) e
    CROSS JOIN LATERAL (
      SELECT 'expiry-' || r.id || '-' || (extract(epoch FROM e.deadline) * 1000)::bigint AS key
    ) d
    WHERE r.status IN ('PUBLISHED', 'RECEIVING_OFFERS')
      AND r."deletedAt" IS NULL AND NOT r."isModerationHidden" AND r."categoryPausedAt" IS NULL
      AND r."publishedAt" <= ${now}
      AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
      AND e.deadline > ${now} AND e.deadline <= ${until}
      AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."requestId" = r.id AND o.status = 'ACCEPTED')
      AND NOT EXISTS (SELECT 1 FROM "Notification" n WHERE n.id = d.key)
    ORDER BY e.deadline, r.id
    LIMIT ${EXPIRY_BATCH_SIZE}
    FOR UPDATE OF r SKIP LOCKED
    ON CONFLICT ("id") DO NOTHING
  `;
}
