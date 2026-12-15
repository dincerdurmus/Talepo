import type { Prisma } from "@/generated/prisma/client";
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
