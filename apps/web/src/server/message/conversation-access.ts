import { assertCompanyWriteAccess, assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import { getCompanyWorkspace } from "@/lib/panel/company-workspace";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

import { MessageValidationError } from "./errors";
import {
  isPreAcceptOfferStatus,
  supplierHasPreOfferQuestions,
} from "./pre-accept-questions";

export async function getSendableConversation(userId: string, conversationId: string) {
  await assertSelectedCompanyWriteAccess(userId);
  const workspace = await getCompanyWorkspace(userId);

  const participant = await prisma.conversationParticipant.findFirst({
    where: {
      conversationId,
      leftAt: null,
      OR: [
        { userId },
        ...(workspace ? [{ companyId: workspace.companyId }] : []),
      ],
    },
    include: {
      conversation: {
        include: {
          offer: {
            select: {
              status: true,
              companyId: true,
              submittedById: true,
              request: {
                select: {
                  createdById: true,
                  companyId: true,
                  title: true,
                  city: true,
                  category: { select: { name: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!participant) {
    throw new MessageValidationError("Bu sohbete erişiminiz yok.");
  }
  if (participant.conversation.status === "CLOSED") {
    throw new MessageValidationError("Bu yazışma kapalı.");
  }

  const offer = participant.conversation.offer;
  const status = offer.status;
  await assertCompanyWriteAccess(userId, offer.request.createdById === userId ? offer.request.companyId : offer.companyId);

  // Messaging is only for agreed deals. Historical pre-accept chats remain
  // readable via the conversation page, but new sends are blocked.
  //
  // 2026-11-28: tek istisna kabulden önce soru-cevaptır. Bekleyen teklifte ve
  // yalnız teklifi veren taraf Profesyonel ise dar bir kanal açılır; sınırları
  // (adet, iletişim bilgisi, görsel) gönderen servisler uygular.
  const offerAccepted = status === "ACCEPTED";
  if (!offerAccepted) {
    const preAccept =
      isPreAcceptOfferStatus(status) &&
      (await supplierHasPreOfferQuestions({
        companyId: offer.companyId,
        submittedById: offer.submittedById,
      }));
    if (!preAccept) {
      throw new MessageValidationError(
        "Mesajlaşma yalnızca teklif kabul edildikten sonra açılır. Fiyat için karşı teklif kullanın.",
      );
    }
  }

  const isSupplier =
    offer.submittedById === userId ||
    Boolean(workspace && offer.companyId === workspace.companyId);

  return {
    participant,
    workspace,
    senderCompanyId: isSupplier ? offer.companyId : offer.request.companyId,
    isSupplier,
    request: offer.request,
    offerAccepted,
    canNegotiate: false,
  };
}

/** Only active members of this conversation may receive the subject in a notification. */
export async function messageRecipients(tx: Prisma.TransactionClient, conversationId: string, senderId: string) {
  const recipients = await tx.conversationParticipant.findMany({
    where: { conversationId, leftAt: null, userId: { not: senderId } },
    select: { userId: true },
  });
  return [...new Set(recipients.flatMap(({ userId }) => userId ? [userId] : []))];
}
