import type { Prisma } from "@/generated/prisma/client";
import { EXPIRY_NOTICE_TITLE } from "@/lib/notifications/topics";
import { REQUEST_EXTENSION_WINDOW_DAYS } from "@/server/request/public-visibility";
import { prisma } from "@/lib/prisma";
import { unarchiveOfferOnNewEvent } from "@/server/offer/offer-archive-service";

type CreateNotificationInput = {
  userId: string;
  type:
    | "GENERAL"
    | "REQUEST_PUBLISHED"
    | "NEW_REQUEST_MATCH"
    | "NEW_OFFER"
    | "OFFER_VIEWED"
    | "OFFER_ACCEPTED"
    | "OFFER_REJECTED"
    | "OFFER_NEGOTIATE"
    | "COUNTER_OFFER_RECEIVED"
    | "COUNTER_OFFER_ACCEPTED"
    | "COUNTER_OFFER_REJECTED"
    | "DEAL_COMPLETION_REQUESTED"
    | "DEAL_COMPLETED"
    | "DEAL_REVIEW_RECEIVED"
    | "NEW_MESSAGE"
    | "COMPANY_INVITATION"
    | "COMPANY_MEMBER_JOINED";
  title: string;
  message: string;
  actionUrl?: string;
  requestId?: string;
  offerId?: string;
  companyId?: string;
};

/**
 * Bildirimi yazacak istemci (KB-22, 2026-08-28).
 *
 * Varsayılan tekil Prisma istemcisidir. Bir transaction içinde yazmak
 * gerektiğinde çağıran kendi `tx` istemcisini geçer; böylece claim ile
 * bildirim aynı işlemde kalır. İKİNCİ BİR BİLDİRİM YAZMA KOPYASI AÇILMAZ —
 * kanonik yazıcı burada tektir.
 */
export type NotificationWriteClient = Pick<Prisma.TransactionClient, "notification">;

export async function createNotification(
  input: CreateNotificationInput,
  client: NotificationWriteClient = prisma,
) {
  // The message transaction has already updated (and locked) this conversation.
  // Keep a single bell entry for an unread burst. The chat retains every message.
  if (input.type === "NEW_MESSAGE" && input.actionUrl) {
    const refreshed = await client.notification.updateMany({
      where: {
        userId: input.userId, type: "NEW_MESSAGE", status: "UNREAD", actionUrl: input.actionUrl,
      },
      data: { title: input.title, message: input.message, createdAt: new Date() },
    });
    if (refreshed.count) return refreshed;
  }
  const created = await client.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      actionUrl: input.actionUrl,
      requestId: input.requestId,
      offerId: input.offerId,
      companyId: input.companyId,
    },
  });
  /**
   * E-POSTA GÖRÜNÜMÜ (Launch Hardening). E-posta ikinci bir motor değildir;
   * kanonik yazımın hemen ardından, YALNIZ kritik aileler için, non-blocking
   * teslim denenir. Sağlayıcı yapılandırılmadıysa sınır dürüstçe
   * "unconfigured" der; ana akış hiçbir durumda kırılmaz.
   */
  void (async () => {
    try {
      const { deliverNotificationEmail, EMAIL_CRITICAL_NOTIFICATION_TYPES } =
        await import("@/server/email/deliver-notification-email");
      if (!EMAIL_CRITICAL_NOTIFICATION_TYPES.has(input.type)) return;
      const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { email: true },
      });
      await deliverNotificationEmail({
        recipientEmail: user?.email,
        notificationType: input.type,
        title: input.title,
        message: input.message,
        actionPath: input.actionUrl ?? null,
      });
    } catch {
      // teslim sınırı kendi logunu tutar; yazma yolu asla etkilenmez
    }
  })();
  return created;
}

/** One row per recipient + type + offer + exact actionUrl (includes negotiation round). */
export async function createNotificationIfAbsent(
  input: CreateNotificationInput,
) {
  if (input.offerId && input.actionUrl) {
    const existing = await prisma.notification.findFirst({
      where: {
        userId: input.userId,
        type: input.type,
        offerId: input.offerId,
        actionUrl: input.actionUrl,
      },
      select: { id: true },
    });
    if (existing) return existing;
  }
  const created = await createNotification(input);
  if (input.offerId) {
    await unarchiveOfferOnNewEvent({
      userId: input.userId,
      offerId: input.offerId,
      companyId: input.companyId ?? null,
    });
  }
  return created;
}

/**
 * One in-app reminder per request and publication deadline. The deadline is
 * part of the primary key, so a retry, even after the user read the notice,
 * cannot send it twice. Keep the limit AFTER excluding prior deliveries.
 * No email fanout, render-time mutation or extra schedule.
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
           to_char(r."expiresAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') ||
           ' (TSİ). Talebiniz hâlâ geçerliyse ayrıntılardan süreyi uzatabilirsiniz.',
           '/panel/taleplerim/' || r.id, ${now}, ${now}
    FROM "Request" r
    JOIN "Category" c ON c.id = r."categoryId" AND c."isActive"
    JOIN "User" u ON u.id = r."createdById" AND u.status = 'ACTIVE' AND u."deletedAt" IS NULL
    CROSS JOIN LATERAL (
      SELECT 'expiry-' || r.id || '-' || (extract(epoch FROM r."expiresAt") * 1000)::bigint AS key
    ) d
    WHERE r.status IN ('PUBLISHED', 'RECEIVING_OFFERS')
      AND r."deletedAt" IS NULL AND NOT r."isModerationHidden" AND r."categoryPausedAt" IS NULL
      AND r."publishedAt" <= ${now}
      AND r."expiresAt" > ${now} AND r."expiresAt" <= ${until}
      AND NOT EXISTS (SELECT 1 FROM "Notification" n WHERE n.id = d.key)
    ORDER BY r."expiresAt", r.id
    LIMIT 500
    FOR UPDATE OF r SKIP LOCKED
    ON CONFLICT ("id") DO NOTHING
  `;
}
