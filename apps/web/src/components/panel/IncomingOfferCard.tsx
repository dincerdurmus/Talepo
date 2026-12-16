"use client";

import { formatOfferValidity } from "@/lib/offer/validity";
import { OfferCostSummary } from "@/components/panel/OfferCostSummary";
import type { OfferCost } from "@/lib/offer/offer-cost";

import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { MessageCircle } from "lucide-react";

import { IncomingOfferGallery } from "@/components/panel/IncomingOfferGallery";
import { NegotiationHistory } from "@/components/panel/NegotiationHistory";
import { OfferActions } from "@/components/panel/OfferActions";
import { OfferQuestionButton } from "@/components/panel/OfferQuestionButton";
import { OfferMessageBlock } from "@/components/panel/OfferMessageBlock";
import { OfferArchiveActions } from "@/components/panel/OfferArchiveActions";
import { OfferNegotiationPanel } from "@/components/panel/OfferNegotiationPanel";
import { OfferWaitingFooter } from "@/components/panel/OfferWaitingFooter";
import { useOfferGroupLiveUnread } from "@/components/panel/OfferGroupLiveUnreadContext";
import { TrustSummaryBadge } from "@/components/panel/TrustSummaryBadge";
import { ProviderHistoryDetails } from "@/components/panel/ProviderHistoryDetails";
import { resolveOfferCommercialAmount } from "@/lib/offer/commercial-amount";
import {
  isActionRequiredOffer,
  resolveOfferCardStatusHeader,
  resolveOfferPriceCaption,
} from "@/lib/offer/offer-card-status";
import { REPLY_EXPLANATION, type ProviderTrust } from "@/lib/offer/provider-trust";
import { formatOfferMoney } from "@/lib/offer/budget-offer-compare";
import type { OfferCompleteness } from "@/lib/offer/offer-completeness";
import type { OfferNegotiationDto } from "@/lib/offer/offer-negotiation";
import { currentPendingNegotiation } from "@/lib/offer/outgoing-offer-inbox";
import { OfferScopeComparison } from "@/components/panel/OfferAcceptanceReview";

export type IncomingOfferCardData = {
  id: string;
  amount: number;
  cost?: OfferCost | null;
  currency: string;
  deliveryDays: number | null;
  title: string | null;
  description: string;
  previousScope?: string;
  status: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  validUntil?: string | null;
  closedReason?: string | null;
  categorySlug?: string;
  companyName: string | null;
  companyVerified: boolean;
  submittedByName: string | null;
  conversationId: string | null;
  mediaIds: string[];
  negotiations: OfferNegotiationDto[];
};

function sellerInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "TE";
}

export function IncomingOfferCard({
  offer,
  actionable: suppliedActionable = false,
  completeness,
  rank,
  trust,
  highlightNegotiationId,
  isUnread: isUnreadProp = false,
  compareStripLayout = false,
  decisionDesk = false,
  canArchive = false,
  isArchived = false,
  negotiationContext,
}: {
  offer: IncomingOfferCardData;
  actionable?: boolean;
  completeness?: OfferCompleteness;
  rank?: number;
  trust?: ProviderTrust;
  highlightNegotiationId?: string | null;
  isUnread?: boolean;
  compareStripLayout?: boolean;
  /** Selected-offer decision workspace: stronger header, editorial note, slim waiting. */
  decisionDesk?: boolean;
  canArchive?: boolean;
  isArchived?: boolean;
  negotiationContext?: React.ReactNode;
}) {
  const router = useRouter();
  const actionable = useCompanyCanWrite() && suppliedActionable;
  const isUnread = useOfferGroupLiveUnread(isUnreadProp);
  const [composerOpen, setComposerOpen] = useState(false);
  const [panelBusy, setPanelBusy] = useState<string | null>(null);
  const [negotiationSent, setNegotiationSent] = useState(false);

  const firmName = offer.companyName || offer.submittedByName || "Satıcı";
  const amount = offer.amount;
  const pendingNegotiation = currentPendingNegotiation(offer.negotiations);
  const acceptedNegotiation = offer.negotiations.find(
    (row) => row.status === "ACCEPTED",
  );
  const commercialAmount = resolveOfferCommercialAmount({
    offerAmount: amount,
    acceptedNegotiationAmount: acceptedNegotiation?.amount ?? null,
  });
  const originalLabel = Number.isFinite(amount)
    ? formatOfferMoney(amount, offer.currency)
    : undefined;
  const awaiting = ["SUBMITTED", "VIEWED"].includes(offer.status);
  const myPending =
    Boolean(pendingNegotiation) &&
    pendingNegotiation?.proposedBySide === "BUYER";
  const canRespond = Boolean(
    actionable && awaiting && pendingNegotiation && !myPending,
  );
  const canPropose = Boolean(
    actionable && awaiting && (!pendingNegotiation || !myPending),
  );
  const showActions = actionable && awaiting && !myPending;
  const busy = Boolean(panelBusy);
  const cardInput = {
    status: offer.status,
    negotiations: offer.negotiations,
  };
  const actionRequired = isActionRequiredOffer("buyer", cardInput);
  const statusHeader = resolveOfferCardStatusHeader("buyer", cardInput, {
    isUnread,
  });
  const showWaitingFooter =
    awaiting &&
    !showActions &&
    !composerOpen &&
    !negotiationSent &&
    (myPending ||
      statusHeader === "Satıcının yanıtı bekleniyor" ||
      statusHeader === "Alıcının yanıtı bekleniyor");
  const waitingHint = myPending
    ? "Karşı taraf yanıt verdiğinde bildirim alırsınız."
    : "Teklif süreci devam ediyor; yanıt gelince burada görürsünüz.";

  const displayAmount = pendingNegotiation
    ? pendingNegotiation.amount
    : offer.status === "ACCEPTED" || offer.status === "CANCELLED"
      ? commercialAmount
      : amount;
  const decisionAmountLabel = Number.isFinite(displayAmount)
    ? formatOfferMoney(displayAmount, offer.currency)
    : undefined;
  const priceCaption = resolveOfferPriceCaption("buyer", {
    status: offer.status,
    amount,
    currency: offer.currency,
    negotiations: offer.negotiations,
  });

  const sectionOrder = compareStripLayout ? "order-2" : "";
  const galleryOrder = compareStripLayout ? "order-4" : "";
  const historyOrder = compareStripLayout ? "order-5" : "";
  const panelOrder = compareStripLayout ? "order-6" : "";
  const footerOrder = compareStripLayout ? "order-9" : "";
  const terminalOrder = compareStripLayout ? "order-10" : "";
  const archiveOrder = compareStripLayout ? "order-11" : "";

  const postPending = useCallback(
    async (action: "accept" | "reject"): Promise<void> => {
      if (panelBusy) {
        throw new Error("İşlem devam ediyor.");
      }
      const response = await fetch(`/api/offers/${offer.id}/negotiations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          expectedUpdatedAt: offer.updatedAt,
          expectedPendingId: pendingNegotiation?.id,
        }),
      });
      const result = (await response.json()) as {
        message?: string;
        redirectTo?: string;
      };
      if (!response.ok) {
        throw new Error(result.message || "İşlem tamamlanamadı.");
      }
      if (result.redirectTo) {
        router.push(result.redirectTo);
      }
    },
    [offer.id, offer.updatedAt, pendingNegotiation?.id, panelBusy, router],
  );

  const inNegotiation = negotiationContext !== undefined && awaiting &&
    Boolean(pendingNegotiation || composerOpen || negotiationSent);

  const actions = showActions ? (
    <OfferActions
      key={JSON.stringify([offer.id, offer.updatedAt, pendingNegotiation?.id])}
      offerId={offer.id}
      workspace={inNegotiation ? { partnerName: firmName } : undefined}
      review={offer}
      expectedPendingId={pendingNegotiation?.id ?? null}
      hasPendingNegotiation={Boolean(pendingNegotiation)}
      originalAmountLabel={originalLabel}
      acceptAmountLabel={decisionAmountLabel}
      showBargain={canPropose}
      onBargain={() => setComposerOpen(true)}
      bargainDisabled={busy || composerOpen}
      locked={Boolean(panelBusy)}
      layout={decisionDesk ? "compact" : "footer"}
      composerOpen={composerOpen}
      negotiationSent={negotiationSent}
      negotiationSubmitting={panelBusy === "propose"}
      waitingMessage="Satıcının yanıtı bekleniyor"
      waitingHint="Karşı taraf yanıt verdiğinde bildirim alırsınız."
      pendingCounter={
        canRespond && pendingNegotiation
          ? {
              amountLabel: formatOfferMoney(
                pendingNegotiation.amount,
                offer.currency,
              ),
              onAccept: () => postPending("accept"),
              onReject: () => postPending("reject"),
            }
          : undefined
      }
    />
  ) : null;

  const renderPanel = (original?: React.ReactNode) => (
    <OfferNegotiationPanel
      key={JSON.stringify([offer.id, offer.updatedAt, pendingNegotiation?.id])}
      workspace={inNegotiation ? {
        partnerName: firmName,
        highlightNegotiationId,
        original,
        actions,
      } : undefined}
      review={offer}
      offerId={offer.id}
      originalAmount={amount}
      currency={offer.currency}
      offerStatus={offer.status}
      viewer="buyer"
      negotiations={offer.negotiations}
      canMutate={actionable}
      hideTriggers
      composerOpen={composerOpen}
      onComposerOpenChange={setComposerOpen}
      onBusyChange={setPanelBusy}
      onProposeSuccess={() => setNegotiationSent(true)}
      bargainCopy
    />
  );

  const details = (
    <article
      className={`min-w-0 ${
        decisionDesk ? "bg-white px-4 pb-4 pt-3 sm:px-5 sm:pb-5" : "bg-[#f4faf9] px-4 py-4 sm:px-5"
      } ${compareStripLayout ? "flex flex-col" : ""}`}
    >
      {negotiationContext}
      <div
        className={`flex flex-wrap items-start gap-2.5 ${
          compareStripLayout ? "order-1" : ""
        }`}
      >
        {rank != null ? (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0f1f1d] px-1.5 text-[10px] font-bold text-white">
            #{rank}
          </span>
        ) : null}
        <span
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0f5149] text-[11px] font-semibold text-white"
          aria-hidden
        >
          {sellerInitials(firmName)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold tracking-tight text-[#0f1f1d] sm:text-base">
            {firmName}
          </h3>
          {offer.title ? (
            <p className="truncate text-xs text-black/40">{offer.title}</p>
          ) : null}
        </div>
        {isUnread ? (
          <span className="rounded-full bg-[#0f766e] px-2 py-0.5 text-[11px] font-semibold text-white">
            Yeni
          </span>
        ) : null}
      </div>
      {trust || offer.companyVerified ? (
        <div className={`mt-2 flex flex-wrap items-center gap-2 text-xs text-teal-950/75 ${compareStripLayout ? "order-1" : ""}`}>
          {offer.companyVerified ? (
            <span className="font-medium text-emerald-800">Doğrulanmış firma</span>
          ) : null}
          {trust ? (
            <>
              <TrustSummaryBadge summary={trust} />
              {!trust.reviewCount ? <span>Henüz alıcı değerlendirmesi yok</span> : null}
              <ProviderHistoryDetails history={trust.history} />
              {trust.replyBand ? (
                <details className="basis-full">
                  <summary className="cursor-pointer font-medium text-teal-800">
                    Karşı teklife yanıt süresi · {trust.replyBand}
                  </summary>
                  <p className="mt-1 max-w-prose leading-5">{REPLY_EXPLANATION}</p>
                </details>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {isUnread ? (
        <p className={`sr-only ${compareStripLayout ? "order-1" : ""}`}>Okunmadı</p>
      ) : null}

      <div className={`${decisionDesk ? "mt-2.5" : "mt-3"} ${compareStripLayout ? "order-1" : ""}`}>
        <p
          className={`${
            decisionDesk
              ? "text-[1.6rem] sm:text-[1.75rem]"
              : "text-[1.55rem] sm:text-[1.7rem]"
          } font-semibold leading-none tracking-tight tabular-nums ${
            pendingNegotiation ? "text-amber-950" : "text-[#0f1f1d]"
          }`}
        >
          {Number.isFinite(displayAmount)
            ? formatOfferMoney(inNegotiation ? amount : displayAmount, offer.currency)
            : "—"}
        </p>
        <p
          className={`mt-1.5 text-[13px] font-semibold ${
            actionRequired
              ? "text-[#7a5a2b]"
              : statusHeader === "Kabul edildi"
                ? "text-teal-900"
                : statusHeader === "Reddedildi"
                  ? "text-[#6b7280]"
                  : "text-[#0f1f1d]/70"
          }`}
        >
          {inNegotiation ? "İlk teklif" : statusHeader}
        </p>
        {!compareStripLayout ? (
          <p className="mt-1 text-[11px] font-medium text-black/40">
            {priceCaption}
          </p>
        ) : null}
        <OfferCostSummary
          cost={offer.cost}
          negotiated={Boolean(pendingNegotiation || acceptedNegotiation)}
        />
        {offer.closedReason ? (
          <p className="mt-2 text-xs font-medium text-amber-900">{offer.closedReason}</p>
        ) : awaiting ? (
          <p className="mt-2 text-xs text-slate-600">Geçerlilik · {formatOfferValidity(offer.validUntil)}</p>
        ) : null}
      </div>

      <div className={sectionOrder}>
        {offer.previousScope ? <OfferScopeComparison details={offer} /> : <OfferMessageBlock
          label="Satıcının mesajı"
          message={offer.description}
          emptyLabel="Satıcı henüz bir açıklama eklemedi."
          variant={decisionDesk ? "editorial" : "panel"}
        />}
      </div>

      <div className={galleryOrder}>
        <IncomingOfferGallery
          offerId={offer.id}
          mediaIds={offer.mediaIds}
          sellerName={firmName}
        />
      </div>

      <div className={historyOrder}>
        <NegotiationHistory
          detailsOnly={inNegotiation}
          viewer="buyer"
          originalAmount={amount}
          currency={offer.currency}
          offerStatus={offer.status}
          offerCreatedAt={offer.createdAt}
          negotiations={offer.negotiations}
          highlightNegotiationId={highlightNegotiationId}
          deliveryDays={offer.deliveryDays}
          categorySlug={offer.categorySlug}
          completeness={completeness}
        />
      </div>

      {!inNegotiation && (actionable || composerOpen) ? (
        <div className={panelOrder}>{renderPanel()}</div>
      ) : null}
      {showActions ? (
        <div className={`${footerOrder} ${decisionDesk ? "mt-4" : ""}`}>
          {!inNegotiation ? actions : null}
          <OfferQuestionButton offerId={offer.id} />
        </div>
      ) : null}

      {!inNegotiation && showWaitingFooter ? (
        <div className={`${footerOrder} ${decisionDesk ? "mt-2" : ""}`}>
          <OfferWaitingFooter
            message={decisionDesk ? waitingHint : statusHeader}
            hint={decisionDesk ? undefined : waitingHint}
            compact={decisionDesk}
          />
        </div>
      ) : null}
      {(offer.status === "ACCEPTED" || offer.status === "CANCELLED") && offer.conversationId ? (
        <Link
          href={`/panel/mesajlar/${offer.conversationId}`}
          prefetch={false}
          className={`${terminalOrder} mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0f1f1d] px-4 text-sm font-semibold text-white`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          {offer.status === "CANCELLED" ? "Yazışmayı gör" : "Mesajlara git"}
        </Link>
      ) : null}

      <div className={archiveOrder}>
        <OfferArchiveActions
          offerId={offer.id}
          role="buyer"
          canArchive={canArchive}
          isArchived={isArchived}
        />
      </div>
    </article>
  );

  return inNegotiation ? renderPanel(details) : details;
}
