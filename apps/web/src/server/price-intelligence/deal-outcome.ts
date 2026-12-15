import type { Prisma } from "@/generated/prisma/client";
import {
  BILATERAL_COMPLETED_WHERE,
  DEAL_COMPLETION_FORBIDDEN_MESSAGE,
  DEAL_COMPLETION_NOT_ELIGIBLE_MESSAGE,
  isBilateralDealCompleted,
} from "@/lib/offer/deal-completion";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { ProductEventName, trackProductEvent } from "@/lib/observability/product-events";
import { resolveProvinceTelemetry } from "@/lib/observability/province-allowlist";
import { prisma } from "@/lib/prisma";
import type { TransactionConfirmationLevel } from "@/lib/price-intelligence/types";
import { createNotification } from "@/server/notifications/create-notification";
import { assertNegotiationWriteAccess, resolveNegotiationActorSide } from "@/server/offer/offer-negotiation-access";

import { recordConfirmedTransactionObservation } from "./record-observation";
import { CANCELLATION_REASONS, type CancellationAction } from "@/lib/offer/deal-cancellation";

function resolveConfirmationLevel(input: {
  buyerConfirmedAt: Date | null;
  supplierConfirmedAt: Date | null;
}): TransactionConfirmationLevel {
  const buyer = Boolean(input.buyerConfirmedAt);
  const supplier = Boolean(input.supplierConfirmedAt);
  if (buyer && supplier) return "BOTH_CONFIRMED";
  if (buyer) return "BUYER_CONFIRMED";
  if (supplier) return "SUPPLIER_CONFIRMED";
  return "NONE";
}

/**
 * Create a PENDING deal outcome after offer acceptance.
 * Idempotent — one outcome per accepted offer.
 * agreedPrice is a snapshot; completion must not rewrite it.
 */
export async function createPendingDealOutcome(input: {
  requestId: string;
  offerId: string;
  conversationId: string;
  buyerUserId: string;
  companyId: string | null;
  offerAmount: number;
  currency: string;
}, client: Prisma.TransactionClient = prisma) {
  return client.dealOutcome.upsert({
    where: { offerId: input.offerId },
    create: {
      requestId: input.requestId,
      offerId: input.offerId,
      conversationId: input.conversationId,
      buyerUserId: input.buyerUserId,
      companyId: input.companyId,
      status: "PENDING",
      currency: input.currency as "TRY",
      agreedPrice: input.offerAmount,
    },
    update: {
      conversationId: input.conversationId,
    },
    select: {
      id: true,
      status: true,
      confirmationLevel: true,
    },
  });
}

const dealOutcomeSelect = {
  id: true,
  status: true,
  agreedPrice: true,
  currency: true,
  confirmationLevel: true,
  buyerConfirmedAt: true,
  supplierConfirmedAt: true,
  completedAt: true,
  offerId: true,
  requestId: true,
  conversationId: true,
  buyerUserId: true,
  companyId: true,
} as const;

export async function getDealOutcomeForConversation(conversationId: string) {
  return prisma.dealOutcome.findUnique({
    where: { conversationId },
    select: dealOutcomeSelect,
  });
}

export async function assertCanAccessDealOutcome(
  userId: string,
  deal: {
    buyerUserId: string;
    offerId: string;
    offer?: {
      submittedById: string;
      companyId: string | null;
      request: { createdById: string };
    };
  },
) {
  const offer =
    deal.offer ??
    (await prisma.offer.findUnique({
      where: { id: deal.offerId },
      select: {
        submittedById: true,
        companyId: true,
        request: { select: { createdById: true } },
      },
    }));
  if (!offer) {
    throw new DomainError({
      code: DomainErrorCode.FORBIDDEN,
      userMessage: DEAL_COMPLETION_FORBIDDEN_MESSAGE,
    });
  }
  const side = await resolveNegotiationActorSide(
    {
      id: deal.offerId,
      submittedById: offer.submittedById,
      companyId: offer.companyId,
      request: offer.request,
    },
    userId,
  );
  if (!side) {
    throw new DomainError({
      code: DomainErrorCode.FORBIDDEN,
      userMessage: DEAL_COMPLETION_FORBIDDEN_MESSAGE,
    });
  }
  return side;
}

async function writableDeal(userId: string, dealOutcomeId: string) {
  const deal = await prisma.dealOutcome.findUnique({
    where: { id: dealOutcomeId },
    include: {
      offer: {
        select: {
          id: true,
          status: true,
          submittedById: true,
          companyId: true,
          request: {
            select: {
              id: true,
              createdById: true,
              companyId: true,
              status: true,
              deletedAt: true,
              // DW-2 köprüsü: kategori + il (il yalnız kanonik çözümleyiciden).
              city: true,
              category: { select: { slug: true } },
            },
          },
        },
      },
    },
  });

  if (!deal) {
    throw new DomainError({
      code: DomainErrorCode.VALIDATION_FAILED,
      userMessage: "İşlem kaydı bulunamadı.",
    });
  }

  await assertNegotiationWriteAccess(deal.offer, userId);
  const side = await assertCanAccessDealOutcome(userId, deal);
  if (deal.offer.status !== "ACCEPTED" || deal.offer.request.deletedAt) {
    throw new DomainError({
      code: DomainErrorCode.VALIDATION_FAILED,
      userMessage: DEAL_COMPLETION_NOT_ELIGIBLE_MESSAGE,
    });
  }

  return { deal, side };
}

type WritableDeal = Awaited<ReturnType<typeof writableDeal>>["deal"];
type DealKey = Pick<WritableDeal, "id" | "buyerUserId">;
const pendingKey = (deal: DealKey) => ({
  userId: deal.buyerUserId, scope: "deal.cancel.pending.v1", key: deal.id,
});

function conflict(userMessage = "İşlem durumu değişti. Sayfayı yenileyin."): never {
  throw new DomainError({ code: DomainErrorCode.VALIDATION_FAILED, userMessage, status: 409 });
}

async function lockDeal(tx: Prisma.TransactionClient, deal: WritableDeal) {
  await tx.$queryRaw`SELECT id FROM "Request" WHERE id = ${deal.requestId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Offer" WHERE id = ${deal.offerId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "DealOutcome" WHERE id = ${deal.id} FOR UPDATE`;
  const fresh = await tx.dealOutcome.findUniqueOrThrow({
    where: { id: deal.id },
    include: { offer: { select: { status: true } }, request: { select: { deletedAt: true, status: true } } },
  });
  const completed = fresh.status === "COMPLETED" && fresh.request.status === "COMPLETED";
  const active = fresh.status === "PENDING" && ["OFFER_SELECTED", "IN_PROGRESS"].includes(fresh.request.status);
  if (fresh.offer.status !== "ACCEPTED" || fresh.request.deletedAt || (!active && !completed)) {
    conflict();
  }
  return fresh;
}

// A unique, buyer-scoped pointer to the active proposal. System messages retain
// its history. A reply must name the exact proposal the other side saw.
export async function pendingCancellation(deal: DealKey, db: Prisma.TransactionClient = prisma) {
  const row = await db.idempotencyRecord.findUnique({ where: { userId_scope_key: pendingKey(deal) } });
  if (!row) return null;
  const message = await db.message.findUniqueOrThrow({
    where: { id: row.resourceId },
    select: { id: true, senderUserId: true, content: true },
  });
  return {
    id: message.id, summary: message.content,
    side: message.senderUserId === deal.buyerUserId ? "BUYER" as const : "PROVIDER" as const,
  };
}

export async function changeDealCancellation(
  userId: string, dealOutcomeId: string, action: CancellationAction,
  input: { reason?: string; proposalId?: string },
) {
  const { deal, side } = await writableDeal(userId, dealOutcomeId);
  const conversationId = deal.conversationId;
  if (!conversationId) conflict();
  const buyer = side === "BUYER";
  const recipient = buyer ? deal.offer.submittedById : deal.buyerUserId;
  return prisma.$transaction(async (tx) => {
    const fresh = await lockDeal(tx, deal);
    if (fresh.status !== "PENDING" || fresh.conversationId !== conversationId) conflict();
    const proposal = await pendingCancellation(deal, tx);
    const actor = buyer ? "Alıcı" : "Satıcı";
    let content: string;
    if (action === "REQUEST_CANCEL") {
      if (proposal) conflict("İptal zaten değerlendirmede.");
      const reason = CANCELLATION_REASONS.find((option) => option === input.reason);
      if (!reason) conflict("Lütfen bir iptal nedeni seçin.");
      content = actor + " iptal istedi. " + reason;
    } else {
      if (!proposal || input.proposalId !== proposal.id) conflict();
      if ((action === "WITHDRAW_CANCEL") !== (proposal.side === side)) {
        conflict("İptal kararını yalnızca karşı taraf verebilir.");
      }
      if (action === "APPROVE_CANCEL") content = "İki taraf anlaşmayı iptal etti. Yazışmalar saklanır.";
      else if (action === "OBJECT_CANCEL") content = actor + " iptale itiraz etti. Anlaşma devam ediyor.";
      else if (action === "WITHDRAW_CANCEL") content = actor + " iptal isteğini geri çekti.";
      else conflict();
    }
    const now = new Date();
    const cancelled = action === "APPROVE_CANCEL";
    if (cancelled) {
      await tx.request.update({ where: { id: deal.requestId }, data: { status: "CANCELLED", cancelledAt: now } });
      await tx.dealOutcome.update({ where: { id: deal.id }, data: {
        status: "CANCELLED", confirmationLevel: "NONE", buyerConfirmedAt: null, supplierConfirmedAt: null,
      } });
    }
    await tx.conversation.update({
      where: { id: conversationId, status: "ACTIVE" },
      data: { lastMessageAt: now, ...(cancelled && { status: "CLOSED" }) },
    });
    const message = await tx.message.create({
      data: { conversationId, type: "SYSTEM", senderUserId: userId, content },
    });
    if (!proposal) {
      await tx.idempotencyRecord.create({ data: { ...pendingKey(deal), resourceId: message.id } });
    } else {
      await tx.idempotencyRecord.delete({ where: { userId_scope_key: pendingKey(deal) } });
    }
    await tx.conversationParticipant.updateMany({
      where: { conversationId, userId, leftAt: null }, data: { lastReadAt: now },
    });
    await createNotification({
      userId: recipient, type: "GENERAL", title: cancelled ? "Anlaşma iptal edildi" : "İptal isteği",
      message: content, requestId: deal.requestId, offerId: deal.offerId,
      actionUrl: "/panel/mesajlar/" + conversationId,
    }, tx);
    return tx.dealOutcome.findUniqueOrThrow({ where: { id: deal.id }, select: dealOutcomeSelect });
  });
}

export async function confirmDealCompletion(userId: string, dealOutcomeId: string) {
  const { deal, side } = await writableDeal(userId, dealOutcomeId);
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const fresh = await lockDeal(tx, deal);
    if (await pendingCancellation(deal, tx)) {
      conflict("Tamamlama onayından önce iptal isteğini sonuçlandırın.");
    }

    let buyerConfirmedAt = fresh.buyerConfirmedAt;
    let supplierConfirmedAt = fresh.supplierConfirmedAt;
    const alreadyThisSide =
      side === "BUYER" ? Boolean(buyerConfirmedAt) : Boolean(supplierConfirmedAt);

    if (!alreadyThisSide) {
      if (side === "BUYER") buyerConfirmedAt = now;
      else supplierConfirmedAt = now;

      const claimed = await tx.dealOutcome.updateMany({
        where: {
          id: deal.id,
          ...(side === "BUYER"
            ? { buyerConfirmedAt: null }
            : { supplierConfirmedAt: null }),
        },
        data: {
          buyerConfirmedAt,
          supplierConfirmedAt,
          confirmationLevel: resolveConfirmationLevel({
            buyerConfirmedAt,
            supplierConfirmedAt,
          }),
        },
      });
      if (claimed.count !== 1) {
        const raced = await tx.dealOutcome.findUniqueOrThrow({
          where: { id: deal.id },
        });
        buyerConfirmedAt = raced.buyerConfirmedAt;
        supplierConfirmedAt = raced.supplierConfirmedAt;
      }
    }

    let justCompleted = false;
    if (buyerConfirmedAt && supplierConfirmedAt) {
      const completedRows = await tx.dealOutcome.updateMany({
        where: {
          id: deal.id,
          buyerConfirmedAt: { not: null },
          supplierConfirmedAt: { not: null },
          OR: [
            { completedAt: null },
            { confirmationLevel: { not: "BOTH_CONFIRMED" } },
          ],
        },
        data: {
          status: "COMPLETED",
          completedAt: fresh.completedAt ?? now,
          confirmationLevel: "BOTH_CONFIRMED",
        },
      });
      justCompleted = completedRows.count === 1;
      if (justCompleted) {
        await tx.request.updateMany({
          where: {
            id: deal.requestId,
            deletedAt: null,
            status: { in: ["OFFER_SELECTED", "IN_PROGRESS"] },
          },
          data: { status: "COMPLETED", completedAt: now },
        });
      }
    }

    const updated = await tx.dealOutcome.findUniqueOrThrow({
      where: { id: deal.id },
      select: dealOutcomeSelect,
    });

    return { updated, alreadyThisSide, justCompleted, side };
  });

  if (!result.alreadyThisSide) {
    await notifyDealCompletionParties({
      deal,
      actorUserId: userId,
      side: result.side,
      justCompleted: result.justCompleted,
    });
  }

  if (result.justCompleted && isBilateralDealCompleted(result.updated)) {
    /**
     * DW-2 üreticisi (2026-08-31): TAMAMLANAN SATIŞ, kabulden AYRI kanonik
     * olaydır ve yalnız çift onay geçişinin gerçekleştiği TEK seferde
     * üretilir — `justCompleted` yarış korumalı updateMany sayacından gelir,
     * bu yüzden retry/tekrar onay duplicate olay üretemez. DB işlemi
     * başarısızsa buraya hiç gelinmez.
     */
    trackProductEvent({
      eventName: ProductEventName.DEAL_COMPLETED,
      actorType: result.side === "BUYER" ? "buyer" : "seller",
      surface: "api.deal-completion",
      requestId: deal.requestId,
      companyId: deal.companyId ?? undefined,
      metadata: {
        offerId: deal.offerId,
        dealOutcomeId: deal.id,
        // DW-2 köprü alanları; il yalnız kanonik çözümleyiciden.
        categoryId: deal.offer.request.category?.slug,
        provinceCode: resolveProvinceTelemetry(deal.offer.request.city)
          .provinceCode,
      },
    });
    try {
      await recordConfirmedTransactionObservation(result.updated.id);
    } catch (error) {
      console.error("[deal-outcome] confirmed transaction observation failed", error);
    }
  }

  return result.updated;
}

async function notifyDealCompletionParties(input: {
  deal: {
    requestId: string;
    offerId: string;
    conversationId: string | null;
    buyerUserId: string;
    companyId: string | null;
    offer: { submittedById: string };
  };
  actorUserId: string;
  side: "BUYER" | "PROVIDER";
  justCompleted: boolean;
}) {
  const otherUserId =
    input.side === "BUYER"
      ? input.deal.offer.submittedById
      : input.deal.buyerUserId;
  if (!otherUserId || otherUserId === input.actorUserId) return;

  const actionUrl = input.deal.conversationId
    ? `/panel/mesajlar/${input.deal.conversationId}`
    : "/panel/mesajlar";

  try {
    if (input.justCompleted) {
      await createNotification({
        userId: otherUserId,
        type: "DEAL_COMPLETED",
        title: "İşlem tamamlandı",
        message: "İşlem taraflarca tamamlandı olarak onaylandı.",
        actionUrl,
        requestId: input.deal.requestId,
        offerId: input.deal.offerId,
        companyId: input.deal.companyId ?? undefined,
      });
      return;
    }
    await createNotification({
      userId: otherUserId,
      type: "DEAL_COMPLETION_REQUESTED",
      title: "İşlem onayı bekleniyor",
      message: "Karşı taraf işlemin tamamlandığını onayladı.",
      actionUrl,
      requestId: input.deal.requestId,
      offerId: input.deal.offerId,
      companyId: input.deal.companyId ?? undefined,
    });
  } catch {
    /* non-blocking */
  }
}

export async function countCompletedTransactions(where: {
  companyId?: string;
  personalProviderUserId?: string;
  buyerUserId?: string;
}) {
  return prisma.dealOutcome.count({
    where: {
      ...BILATERAL_COMPLETED_WHERE,
      ...(where.companyId ? { companyId: where.companyId } : {}),
      ...(where.buyerUserId ? { buyerUserId: where.buyerUserId } : {}),
      ...(where.personalProviderUserId
        ? {
            companyId: null,
            offer: {
              submittedById: where.personalProviderUserId,
              companyId: null,
            },
          }
        : {}),
    },
  });
}

export async function loadCompletedTransactionCounts(input: {
  personalUserIds: string[];
  companyIds: string[];
}) {
  const personal = new Map<string, number>();
  const company = new Map<string, number>();
  const personalIds = [...new Set(input.personalUserIds.filter(Boolean))];
  const companyIds = [...new Set(input.companyIds.filter(Boolean))];

  if (!personalIds.length && !companyIds.length) return { personal, company };
  for (const id of personalIds) personal.set(id, 0);
  for (const id of companyIds) company.set(id, 0);

  // Same lifetime criteria as countCompletedTransactions, in one trip per inbox.
  const rows = await prisma.$queryRaw<{ company: boolean; provider: string; total: number }[]>`
    SELECT d."companyId" IS NOT NULL AS company,
           COALESCE(d."companyId", o."submittedById") AS provider, count(*)::int AS total
    FROM "DealOutcome" d JOIN "Offer" o ON o.id = d."offerId"
    WHERE (d."companyId" = ANY(${companyIds}::text[])
          OR (d."companyId" IS NULL AND o."companyId" IS NULL AND o."submittedById" = ANY(${personalIds}::text[])))
      AND d.status = 'COMPLETED' AND d."confirmationLevel" = 'BOTH_CONFIRMED'
      AND d."completedAt" IS NOT NULL AND d."buyerConfirmedAt" IS NOT NULL
      AND d."supplierConfirmedAt" IS NOT NULL
    GROUP BY 1, 2
  `;
  for (const row of rows) {
    (row.company ? company : personal).set(row.provider, row.total);
  }

  return { personal, company };
}
