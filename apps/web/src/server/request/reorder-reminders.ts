import { REORDER_NOTICE_TITLE } from "@/lib/notifications/topics";
import { prisma } from "@/lib/prisma";
import { REMINDER_SCOPE } from "@/lib/request/reorder";
import { EXPIRY_BATCH_SIZE } from "@/server/notifications/expiry-scheduler";

// One delivery for the current period, without a backlog after downtime.
// Lock the opt-in while delivering. A new cadence receives a fresh schedule id.
export async function deliverReorderReminders(now: Date): Promise<number> {
  return prisma.$executeRaw`
    INSERT INTO "Notification"
      (id, "userId", "requestId", type, title, message, "actionUrl", "createdAt", "updatedAt")
    SELECT d.id, s."userId", r.id, 'GENERAL', ${REORDER_NOTICE_TITLE},
      coalesce('Talep #' || r."requestNumber", 'Tamamlanan talep') ||
        ' için tekrar teklif almak ister misiniz? Talep ayrıntılarında hatırlatmayı da kapatabilirsiniz.',
      '/panel/taleplerim/' || r.id || '#tekrar', ${now.toISOString()}::timestamp, ${now.toISOString()}::timestamp
    FROM "IdempotencyRecord" s
    JOIN "Request" r ON r.id = s.key AND r."createdById" = s."userId"
    JOIN "User" u ON u.id = s."userId" AND u.status = 'ACTIVE' AND u."deletedAt" IS NULL
    JOIN "Category" c ON c.id = r."categoryId" AND c."isActive"
    CROSS JOIN LATERAL (
      -- Prisma stores UTC timestamp values without a zone. A timestamptz
      -- parameter would shift the interval under non-UTC server settings.
      SELECT floor((${now.getTime()}::numeric / 1000 - extract(epoch FROM s."createdAt"))
        / (86400 * CASE s."resourceId" WHEN '30' THEN 30 WHEN '60' THEN 60 WHEN '90' THEN 90 END)) AS period
    ) p
    CROSS JOIN LATERAL (SELECT 'reorder-' || s.id || '-' || p.period::bigint AS id) d
    WHERE s.scope = ${REMINDER_SCOPE} AND p.period >= 1 AND r.status = 'COMPLETED'
      AND r."deletedAt" IS NULL AND NOT r."isModerationHidden" AND r."categoryPausedAt" IS NULL
      AND (r."companyId" IS NULL OR EXISTS (
        SELECT 1 FROM "CompanyMember" m JOIN "Company" co ON co.id = m."companyId"
        WHERE m."userId" = s."userId" AND m."companyId" = r."companyId" AND co."deletedAt" IS NULL
          AND m.status = 'ACTIVE' AND m.role IN ('OWNER', 'MEMBER', 'ADMIN', 'MANAGER')
      ))
      AND NOT EXISTS (SELECT 1 FROM "Notification" n WHERE n.id = d.id)
    ORDER BY s."createdAt", s.id
    LIMIT ${EXPIRY_BATCH_SIZE}
    FOR UPDATE OF s SKIP LOCKED
    ON CONFLICT (id) DO NOTHING
  `;
}
