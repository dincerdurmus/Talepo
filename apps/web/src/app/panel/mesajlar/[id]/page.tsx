import { notFound } from "next/navigation";

import { ConversationShell } from "@/components/panel/ConversationShell";
import {
  buildConversationProcessSteps,
  formatConversationMoney,
} from "@/lib/message/conversation-process";
import { resolveOfferCommercialAmount } from "@/lib/offer/commercial-amount";
import { isBilateralDealCompleted } from "@/lib/offer/deal-completion";
import { conversationOfferHref } from "@/lib/offer/offer-navigation";
import { requestPublicationState } from "@/server/request/public-visibility";
import { getMessagingContext } from "../context";
import MessagesPage from "../page";
import { prisma } from "@/lib/prisma";
import { ConversationReadReceipt } from "@/components/panel/ConversationReadReceipt";
import { RequestCoverStrip } from "@/components/visuals/RequestCoverStrip";
import { formatListingBudget } from "@/lib/visuals/category-visuals";
import { getDealReviewConversationState } from "@/server/offer/deal-review-service";
import {
  getCompanyTrustSummary,
  getUserTrustSummary,
} from "@/server/offer/trust-summary";
import { getDealOutcomeForConversation, pendingCancellation } from "@/server/price-intelligence/deal-outcome";
import {
  isPreAcceptOfferStatus,
  supplierHasPreOfferQuestions,
} from "@/server/message/pre-accept-questions";

export default async function ConversationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, workspace, now } = await getMessagingContext();
  const { id } = await params;

  const participant = await prisma.conversationParticipant.findFirst({
    where: {
      conversationId: id,
      leftAt: null,
      OR: [
        { userId: user.id },
        ...(workspace ? [{ companyId: workspace.companyId }] : []),
      ],
    },
    include: {
      conversation: {
        include: {
          offer: {
            include: {
              request: {
                select: {
                  title: true,
                  id: true,
                  city: true,
                  district: true,
                  budgetMin: true,
                  budgetMax: true,
                  currency: true,
                  createdById: true,
                  createdBy: { select: { name: true } },
                  createdAt: true,
                  publishedAt: true,
                  cancelledAt: true,
                  status: true,
                  expiresAt: true,
                  deletedAt: true,
                  isModerationHidden: true,
                  categoryPausedAt: true,
                  coverImageUrl: true,
                  category: { select: { slug: true, name: true, isActive: true } },
                },
              },
              company: { select: { name: true, id: true } },
              submittedBy: { select: { name: true, id: true } },
              negotiations: {
                orderBy: { createdAt: "desc" },
                take: 5,
                select: {
                  createdAt: true,
                  status: true,
                  amount: true,
                  currency: true,
                },
              },
            },
          },
          messages: {
            orderBy: { createdAt: "asc" },
            include: {
              senderUser: { select: { name: true, id: true } },
            },
          },
        },
      },
    },
  });

  if (!participant) notFound();

  /**
   * RENDER SALT-OKUNURDUR (KB-22 Dilim 1, 2026-08-28).
   *
   * Burada eskiden `markConversationAsRead` çağrılıyordu. Sohbet linklerinde
   * `prefetch` kapalı olmadığı için bir bağlantının ÜSTÜNE GELMEK bile
   * konuşmayı okundu işaretleyebiliyordu. Yazım artık ekran açıldıktan sonra
   * `ConversationReadReceipt` bileşeninin çağırdığı yetkili POST'ta yürür.
   */
  const offerStatus = participant.conversation.offer.status;
  const offerAccepted = offerStatus === "ACCEPTED";
  /* Kabulden önce soru-cevap: bekleyen teklif + teklifi veren taraf Profesyonel. */
  const preAcceptQuestions =
    !offerAccepted &&
    isPreAcceptOfferStatus(offerStatus) &&
    (await supplierHasPreOfferQuestions({
      companyId: participant.conversation.offer.companyId,
      submittedById: participant.conversation.offer.submittedById,
    }));
  const { conversation } = participant;
  const request = conversation.offer.request;
  const isBuyer = request.createdById === user.id;
  const isSupplier = Boolean(
    conversation.offer.submittedById === user.id ||
      (workspace && conversation.offer.companyId === workspace.companyId),
  );
  /*
   * ALICININ ADI KABULDEN SONRA GÖRÜNÜR (2026-12-05, canlı denemede görüldü).
   * Başlık alıcıyı her zaman "Alıcı" diye gösteriyor, mesajların üstünde ise
   * gerçek adı yazıyordu; kabulden önceki soru-cevapta da ad tedarikçiye
   * görünüyordu. Kural iletişim bilgisininkiyle aynıdır: kabulden önce
   * "Alıcı", kabulden sonra alıcının adı; başlıkta ve mesajlarda aynı.
   */
  const buyerLabel = offerAccepted ? request.createdBy?.name?.trim() || "Alıcı" : "Alıcı";
  const counterpartLabel = isBuyer
    ? conversation.offer.company?.name ||
      conversation.offer.submittedBy.name ||
      "Firma"
    : buyerLabel;
  const counterpartUserId = isBuyer
    ? conversation.offer.submittedById
    : request.createdById;
  const requestHref = isBuyer
    ? request.deletedAt ? null : `/panel/taleplerim/${request.id}`
    : requestPublicationState(request).isPublished ? `/panel/talepler/${request.id}` : null;
  const offerHref = conversationOfferHref({
    offer: conversation.offer,
    userId: user.id,
    workspaceId: workspace?.companyId ?? null,
  });

  const dealRole: "buyer" | "supplier" | null = isBuyer
    ? "buyer"
    : isSupplier
      ? "supplier"
      : null;
  const dealOutcome =
    offerAccepted ? await getDealOutcomeForConversation(id) : null;
  const dealCompleted = dealOutcome
    ? isBilateralDealCompleted(dealOutcome)
    : false;
  const cancellation = dealOutcome?.status === "PENDING" && dealRole
    ? await pendingCancellation(dealOutcome)
    : null;
  const providerTrust = isBuyer
    ? conversation.offer.company?.id
      ? await getCompanyTrustSummary(conversation.offer.company.id)
      : await getUserTrustSummary(conversation.offer.submittedById)
    : null;
  const reviewState =
    dealCompleted && dealOutcome && dealRole
      ? await getDealReviewConversationState(
          dealOutcome.id,
          dealRole === "buyer" ? "BUYER" : "PROVIDER",
        )
      : {
          ownReview: null,
          oppositeReview: null,
          canCreateReview: false,
          windowExpired: false,
          reviewDeadlineIso: null,
          reviewDeadlineLabel: null,
        };

  const latestNegotiation = conversation.offer.negotiations[0] ?? null;
  const acceptedNegotiation =
    conversation.offer.negotiations.find((item) => item.status === "ACCEPTED") ??
    null;
  const offerAmountLabel = formatConversationMoney(
    conversation.offer.amount.toNumber(),
    conversation.offer.currency,
  );
  const negotiationAmountLabel = latestNegotiation
    ? formatConversationMoney(
        latestNegotiation.amount.toNumber(),
        latestNegotiation.currency,
      )
    : null;
  const commercialAmount = resolveOfferCommercialAmount({
    offerAmount: conversation.offer.amount.toNumber(),
    acceptedNegotiationAmount: acceptedNegotiation?.amount.toNumber() ?? null,
  });
  const agreedAmountLabel = offerAccepted
    ? formatConversationMoney(
        dealOutcome?.agreedPrice?.toNumber() ?? commercialAmount,
        dealOutcome?.currency ?? conversation.offer.currency,
      )
    : null;
  const processSteps = buildConversationProcessSteps({
    requestTitle: request.title,
    requestAt: (request.publishedAt ?? request.createdAt).toISOString(),
    hasOffer: true,
    offerAmountLabel,
    offerSubmittedAt: conversation.offer.submittedAt?.toISOString() ?? null,
    hasNegotiation: Boolean(latestNegotiation),
    negotiationAmountLabel,
    negotiationAt: latestNegotiation?.createdAt.toISOString() ?? null,
    offerAccepted,
    acceptedAmountLabel: agreedAmountLabel,
    offerAcceptedAt: conversation.offer.acceptedAt?.toISOString() ?? null,
    conversationOpened: true,
    conversationOpenedAt: (conversation.offer.acceptedAt ?? conversation.createdAt).toISOString(),
    dealCompleted,
    dealCompletedAt: dealOutcome?.completedAt?.toISOString() ?? null,
    reviewSubmitted: Boolean(reviewState.ownReview),
    reviewRating: reviewState.ownReview?.rating ?? null,
    reviewSubmittedAt: reviewState.ownReview?.createdAt ?? null,
  });

  if (dealOutcome?.status === "CANCELLED") {
    processSteps.push({
      id: "cancelled", label: "Anlaşma iptal edildi", detail: "Karşılıklı onay",
      at: request.cancelledAt?.toISOString() ?? null,
    });
  }
  return (
    <>
      <MessagesPage />
      <ConversationShell
        key={conversation.id}
        now={now}
        receipt={<ConversationReadReceipt conversationId={conversation.id} />}
        conversationId={conversation.id}
        viewerUserId={user.id}
        counterpartLabel={counterpartLabel}
        counterpartUserId={counterpartUserId}
        requestTitle={request.title}
        requestCity={request.city}
        requestHref={requestHref}
        offerHref={offerHref}
        coverImageUrl={request.coverImageUrl}
        categorySlug={request.category?.slug ?? null}
        locationStrip={
          /* Sohbetin içinde konum şeridi (kurucu onayı, 2026-12-06); sohbet listesi yazı olarak kalır. */
          <RequestCoverStrip
            coverImageUrl={request.coverImageUrl}
            title={request.title}
            categoryName={request.category?.name ?? null}
            categorySlug={request.category?.slug ?? null}
            city={request.city}
            district={request.district}
            budgetLabel={formatListingBudget(request.budgetMin, request.budgetMax, request.currency)}
          />
        }
        offerAccepted={offerAccepted}
        preAcceptQuestions={preAcceptQuestions}
        isSupplier={isSupplier}
        providerTrust={providerTrust}
        processSteps={processSteps}
        amountLabel={agreedAmountLabel}
        messages={conversation.messages.map((message) => ({
          id: message.id,
          type: message.type,
          content: message.content,
          fileUrl: message.fileUrl,
          fileName: message.fileName,
          senderUserId: message.senderUserId,
          createdAt: message.createdAt,
          senderUser:
            !isBuyer && message.senderUserId === request.createdById && message.senderUser
              ? { ...message.senderUser, name: buyerLabel }
              : message.senderUser,
        }))}
        dealOutcome={
          dealOutcome && dealRole
            ? {
                id: dealOutcome.id,
                status: dealOutcome.status,
                confirmationLevel: dealOutcome.confirmationLevel,
                agreedPrice: dealOutcome.agreedPrice?.toNumber() ?? null,
                currency: dealOutcome.currency,
                buyerConfirmedAt:
                  dealOutcome.buyerConfirmedAt?.toISOString() ?? null,
                supplierConfirmedAt:
                  dealOutcome.supplierConfirmedAt?.toISOString() ?? null,
                completedAt: dealOutcome.completedAt?.toISOString() ?? null,
              }
            : null
        }
        dealRole={dealRole}
        cancellation={cancellation}
        requestId={request.id}
        closed={conversation.status === "CLOSED" || dealOutcome?.status === "CANCELLED"}
        dealCompleted={dealCompleted}
        reviewState={reviewState}
      />
    </>
  );
}
