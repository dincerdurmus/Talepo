import { prisma } from "@/lib/prisma";

import { createNotification } from "../notifications/create-notification";
import { getSendableConversation, messageRecipients } from "./conversation-access";
import { MessageValidationError } from "./errors";
import { describeContactInfo } from "@/lib/membership/contact-filter";
import { PRE_ACCEPT_MESSAGE_CAP_PER_SIDE } from "./pre-accept-questions";

export { MessageValidationError };

export async function sendMessage(
  userId: string,
  conversationId: string,
  content: string,
) {
  const trimmed = content.trim();

  if (trimmed.length < 1) {
    throw new MessageValidationError("Mesaj boş olamaz.");
  }

  // Sendable conversations are already ACCEPTED. Contact sharing is allowed
  // after offer acceptance; pre-accept surfaces keep their own blockers.
  const access = await getSendableConversation(userId, conversationId);

  /**
   * KABULDEN ÖNCE SORU-CEVAP SINIRLARI (2026-11-28). Teklif henüz kabul
   * edilmediyse kanal dardır: iletişim bilgisi yazılamaz ve taraf başına
   * mesaj sayısı sınırlıdır. Kabulden sonra iki sınır da kalkar.
   */
  if (!access.offerAccepted) {
    if (describeContactInfo(trimmed).length > 0) {
      throw new MessageValidationError(
        "Teklif kabul edilmeden önce telefon, e-posta, IBAN ya da platform dışı iletişim bilgisi paylaşılamaz.",
      );
    }
    const alreadySent = await prisma.message.count({
      where: { conversationId, senderUserId: userId, type: "TEXT" },
    });
    if (alreadySent >= PRE_ACCEPT_MESSAGE_CAP_PER_SIDE) {
      throw new MessageValidationError(
        `Kabulden önce en fazla ${PRE_ACCEPT_MESSAGE_CAP_PER_SIDE} mesaj yazılabilir. Devam etmek için teklifi kabul edin ya da karşı teklif verin.`,
      );
    }
  }
  const now = new Date();

  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: {
        conversationId,
        senderUserId: userId,
        senderCompanyId: access.senderCompanyId,
        content: trimmed,
        type: "TEXT",
      },
    });

    const active = await tx.conversation.updateMany({
      where: { id: conversationId, status: { not: "CLOSED" } },
      data: { lastMessageAt: now },
    });
    if (!active.count) throw new MessageValidationError("Bu yazışma kapalı.");

    await tx.conversationParticipant.update({
      where: { id: access.participant.id },
      data: { lastReadAt: now },
    });

    for (const recipientId of await messageRecipients(tx, conversationId, userId)) {
      await createNotification({
        userId: recipientId,
        type: "NEW_MESSAGE",
        title: "Yeni mesajınız var",
        message: `“${access.request.title}” sohbetinde yeni mesaj.`,
        actionUrl: `/panel/mesajlar/${conversationId}`,
      }, tx);
    }
    return created;
  });

  return message;
}
