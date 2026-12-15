import type { Prisma } from "@/generated/prisma/client";

export const REORDER_NOTICE_TITLE = "Düzenli alım hatırlatması";
export const EXPIRY_NOTICE_TITLE = "Talebinizin süresi dolmak üzere";

export const notificationTopics = {
  teklifler: "Teklifler",
  mesajlar: "Mesajlar",
  firsatlar: "Fırsatlar",
  sure: "Süre hatırlatmaları",
} as const;
export type NotificationTopic = keyof typeof notificationTopics;

export function parseNotificationTopic(raw: unknown): NotificationTopic | null {
  return typeof raw === "string" && Object.hasOwn(notificationTopics, raw)
    ? raw as NotificationTopic
    : null;
}

// Both the inbox and its read action must address exactly the same events.
// Saved alerts predate NEW_REQUEST_MATCH and still use GENERAL.
export function topicWhere(topic: NotificationTopic | null): Prisma.NotificationWhereInput {
  switch (topic) {
    case "teklifler":
      return { type: { in: [
        "NEW_OFFER", "OFFER_VIEWED", "OFFER_ACCEPTED", "OFFER_REJECTED", "OFFER_NEGOTIATE",
        "COUNTER_OFFER_RECEIVED", "COUNTER_OFFER_ACCEPTED", "COUNTER_OFFER_REJECTED",
      ] } };
    case "mesajlar":
      return { type: "NEW_MESSAGE" };
    case "firsatlar":
      return { OR: [
        { type: "NEW_REQUEST_MATCH" },
        { type: "GENERAL", title: "Yeni talep alarmınızla eşleşti" },
      ] };
    case "sure":
      return { type: "GENERAL", title: { in: [EXPIRY_NOTICE_TITLE, REORDER_NOTICE_TITLE] } };
    default:
      return {};
  }
}

export function notificationsHref(topic: NotificationTopic | null, unread: boolean, page = 1) {
  const params = new URLSearchParams();
  if (topic) params.set("konu", topic);
  if (unread) params.set("filtre", "okunmamis");
  if (page > 1) params.set("sayfa", String(page));
  return params.size ? `/panel/bildirimler?${params}` : "/panel/bildirimler";
}
