import { notFound } from "next/navigation";
import { connection } from "next/server";

import {
  NOTIFICATION_MISSING_TARGET_HREF,
  parseOpenRequestDetailPath,
  parseOwnedRequestDetailPath,
  resolveNotificationDestination,
} from "@/lib/notifications/destination";
import { NotificationReadRedirect } from "@/components/panel/NotificationReadRedirect";
import { buildIncomingRequestWorkspacePath } from "@/lib/offer/incoming-offer-inbox";
import { getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { loadBuyerIncomingOfferById } from "@/server/offer/load-buyer-incoming-offers";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";
import { publicRequestWhere } from "@/server/request/public-visibility";

export const dynamic = "force-dynamic";

/**
 * Click-through: mark one owned notification READ, then continue to a
 * sanitized panel destination. Notification.id is never used as Request.id.
 */
export default async function NotificationRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  await connection();
  const { id } = await params;

  const notification = await prisma.notification.findFirst({
    where: { id, userId: user.id },
    select: {
      id: true,
      type: true,
      title: true,
      actionUrl: true,
      requestId: true,
      offerId: true,
      companyId: true,
    },
  });

  if (!notification) notFound();

  /**
   * RENDER SALT-OKUNURDUR (KB-22 Dilim 1, 2026-08-28).
   *
   * Burada eskiden `markNotificationAsRead` çağrılıyordu. "Okundu" bir
   * KULLANICI EYLEMİDİR; sayfanın render edilmesi değildir. Sayfa artık yalnız
   * bildirimi okur ve GÜVENLİ HEDEFİ SUNUCUDA hesaplar; yazım ekran açıldıktan
   * sonra istemciden çağrılan yetkili POST'ta yürür ve yönlendirme ancak
   * BAŞARIDAN SONRA yapılır.
   */
  const complaintId = complaintIdFromActionUrl(notification.actionUrl);

  const destination = complaintId
    ? `/panel/bildirimler?sikayet=${encodeURIComponent(complaintId)}`
    : notification.title === "Şikayetiniz güncellendi"
      ? `/panel/bildirimler?sikayetBildirimi=${encodeURIComponent(notification.id)}`
      : await assertDestinationReachable(
          user.id,
          resolveNotificationDestination(notification),
          notification,
        );

  return (
    <NotificationReadRedirect
      notificationId={notification.id}
      destination={destination}
    />
  );
}

function complaintIdFromActionUrl(actionUrl: string | null) {
  if (!actionUrl) return null;
  const match = /^\/panel\/bildirimler\?complaint=([^&#/?]+)$/.exec(actionUrl);
  return match?.[1] ?? null;
}

async function assertDestinationReachable(
  userId: string,
  destination: string,
  notice: { type: string; offerId: string | null; requestId: string | null },
) {
  // Both old and new NEW_OFFER rows carry the offer id but target the generic list.
  if (notice.type === "NEW_OFFER" && notice.offerId) {
    const offer = await loadBuyerIncomingOfferById(userId, notice.offerId);
    if (!offer || (notice.requestId && offer.requestId !== notice.requestId)) {
      return NOTIFICATION_MISSING_TARGET_HREF;
    }
    return buildIncomingRequestWorkspacePath({ requestId: offer.requestId, teklif: offer.id });
  }

  const conversationId = /^\/panel\/mesajlar\/([^/?#]+)/.exec(destination)?.[1];
  if (conversationId) {
    const workspace = await getCompanyWorkspace(userId);
    const participant = await prisma.conversationParticipant.findFirst({
      where: {
        conversationId, leftAt: null,
        OR: [{ userId }, ...(workspace ? [{ companyId: workspace.companyId }] : [])],
      },
      select: { id: true },
    });
    return participant ? destination : NOTIFICATION_MISSING_TARGET_HREF;
  }

  const ownedRequestId = parseOwnedRequestDetailPath(destination);
  if (ownedRequestId) {
    const request = await prisma.request.findFirst({
      where: {
        id: ownedRequestId,
        createdById: userId,
        deletedAt: null,
      },
      select: { id: true },
    });
    return request ? destination : NOTIFICATION_MISSING_TARGET_HREF;
  }

  const openRequestId = parseOpenRequestDetailPath(destination);
  if (openRequestId) {
    const request = await prisma.request.findFirst({
      where: {
        ...publicRequestWhere(),
        id: openRequestId,
        status: { in: ["PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "IN_PROGRESS"] },
      },
      select: { id: true },
    });
    return request ? destination : NOTIFICATION_MISSING_TARGET_HREF;
  }

  return destination;
}
