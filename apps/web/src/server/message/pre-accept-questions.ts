import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { prisma } from "@/lib/prisma";
import { ensureOfferConversation } from "@/server/offer/offer-service";

import { MessageValidationError } from "./errors";

/**
 * KABULDEN ÖNCE SORU-CEVAP — Profesyonel tedarikçinin teklifinde (2026-11-28).
 *
 * Mesajlaşma yalnız teklif kabul edildikten sonra açılır; bu sınır bilerek
 * konmuştu ve duruyor. Simülasyonda görülen boşluk şuydu: alıcı ve tedarikçi
 * kabulden önce tek bir soru bile soramıyor ("ölçü ne?", "montaj dahil mi?"),
 * yalnız tutar üstünden karşı teklif verebiliyor.
 *
 * Bu modül serbest sohbet AÇMAZ. Açtığı şey dar bir kanaldır:
 *   - Yalnız bekleyen teklifte (SUBMITTED / VIEWED).
 *   - Yalnız teklifi veren taraf Profesyonel ise (`pre_offer_questions`).
 *   - Taraf başına en fazla `PRE_ACCEPT_MESSAGE_CAP_PER_SIDE` mesaj.
 *   - Telefon, e-posta, IBAN ve platform dışı iletişim bilgisi yazılamaz;
 *     görsel gönderilemez (send-message.ts, send-image-message.ts).
 * Teklif kabul edilince aynı konuşma olağan mesajlaşmaya döner.
 */

export const PRE_ACCEPT_MESSAGE_CAP_PER_SIDE = 5;
const PRE_ACCEPT_OFFER_STATUSES = ["SUBMITTED", "VIEWED"] as const;

export function isPreAcceptOfferStatus(status: string): boolean {
  return (PRE_ACCEPT_OFFER_STATUSES as readonly string[]).includes(status);
}

/** Teklifi veren tarafın (firma ya da kişi) bu hakkı var mı. */
export async function supplierHasPreOfferQuestions(offer: {
  companyId: string | null;
  submittedById: string;
}): Promise<boolean> {
  const entitlements = await resolveEntitlements(
    offer.submittedById,
    offer.companyId ? { companyId: offer.companyId } : { preferUserSubject: true },
  );
  return Boolean(entitlements.features.pre_offer_questions);
}

export const PRE_ACCEPT_CLOSED_MESSAGE =
  "Kabulden önce soru-cevap yalnız Profesyonel tedarikçilerin tekliflerinde açılır. Fiyat için karşı teklif kullanabilirsiniz.";

/**
 * Bekleyen bir teklif için soru-cevap konuşmasını açar (varsa onu döner).
 * Çağıran alıcı ya da teklifi veren taraf olmalıdır.
 */
export async function openPreAcceptConversation(
  userId: string,
  offerId: string,
): Promise<{ conversationId: string }> {
  const offer = await prisma.offer.findFirst({
    where: { id: offerId, isModerationHidden: false },
    select: {
      id: true,
      status: true,
      companyId: true,
      submittedById: true,
      request: { select: { title: true, createdById: true, deletedAt: true } },
    },
  });
  if (!offer || offer.request.deletedAt) {
    throw new MessageValidationError("Teklif bulunamadı.");
  }
  const isBuyer = offer.request.createdById === userId;
  let isSupplierSide = offer.submittedById === userId;
  if (!isBuyer && !isSupplierSide && offer.companyId) {
    const member = await prisma.companyMember.findFirst({
      where: { companyId: offer.companyId, userId, status: "ACTIVE" },
      select: { id: true },
    });
    isSupplierSide = Boolean(member);
  }
  if (!isBuyer && !isSupplierSide) {
    throw new MessageValidationError("Bu teklife erişiminiz yok.");
  }

  const existing = await prisma.conversation.findUnique({
    where: { offerId: offer.id },
    select: { id: true },
  });
  if (offer.status === "ACCEPTED" && existing) return { conversationId: existing.id };
  if (!isPreAcceptOfferStatus(offer.status)) {
    throw new MessageValidationError("Bu teklif için soru-cevap açılamaz.");
  }
  if (!(await supplierHasPreOfferQuestions(offer))) {
    throw new MessageValidationError(PRE_ACCEPT_CLOSED_MESSAGE);
  }
  if (existing) return { conversationId: existing.id };

  const conversation = await prisma.$transaction((tx) =>
    ensureOfferConversation(tx, {
      offerId: offer.id,
      requestTitle: offer.request.title,
      buyerUserId: offer.request.createdById,
      supplierUserId: offer.submittedById,
      companyId: offer.companyId,
      now: new Date(),
    }),
  );
  return { conversationId: conversation.id };
}
