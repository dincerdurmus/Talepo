"use client";

import { NegotiationTerms, type OfferReviewDetails } from "@/components/panel/OfferAcceptanceReview";
import { OfferActions, OriginalOfferActionsSlot } from "@/components/panel/OfferActions";
import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Info,
  LoaderCircle,
} from "lucide-react";

import { NegotiationTimeline, priceLabel } from "@/components/panel/NegotiationTimeline";
import { TrMoneyInput } from "@/components/ui/TrMoneyInput";
import { parseOfferCents } from "@/lib/offer/offer-cost";
import { compareNegotiationPrices } from "@/lib/offer/negotiation-price-compare";
import { currentPendingNegotiation } from "@/lib/offer/outgoing-offer-inbox";
import { formatMoneyFromCents, formatOfferMoney } from "@/lib/offer/budget-offer-compare";
import { resolveOfferCommercialAmount } from "@/lib/offer/commercial-amount";
import {
  buildNegotiationHistory,
  currentTurnCopy,
  proposalTitle,
} from "@/lib/offer/negotiation-history";
import type { OfferNegotiationDto } from "@/lib/offer/offer-negotiation";

type OfferNegotiationPanelProps = {
  workspace?: {
    partnerName: string;
    original: ReactNode;
    actions: ReactNode;
    highlightNegotiationId?: string | null;
  };
  offerId: string;
  review: OfferReviewDetails;
  originalAmount: number;
  currency: string;
  offerStatus: string;
  viewer: "buyer" | "provider";
  negotiations: OfferNegotiationDto[];
  canMutate: boolean;
  hideTriggers?: boolean;
  composerOpen?: boolean;
  onComposerOpenChange?: (open: boolean) => void;
  onBusyChange?: (busy: string | null) => void;
  onProposeSuccess?: () => void;
  bargainCopy?: boolean;
};

function sideLabel(
  side: OfferNegotiationDto["proposedBySide"],
  viewer: "buyer" | "provider",
) {
  // Role-surface copy authority used by verifiers and legacy surfaces.
  if (viewer === "buyer") {
    return side === "BUYER" ? "Sizin öneriniz" : "Teklif verenin önerisi";
  }
  return side === "PROVIDER" ? "Sizin öneriniz" : "Alıcının önerisi";
}

export function OfferNegotiationPanel({
  workspace,
  offerId,
  review,
  originalAmount,
  currency,
  offerStatus,
  viewer,
  negotiations,
  canMutate: suppliedCanMutate,
  hideTriggers = false,
  composerOpen,
  onComposerOpenChange,
  onBusyChange,
  onProposeSuccess,
  bargainCopy = false,
}: OfferNegotiationPanelProps) {
  const router = useRouter();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const canMutate = useCompanyCanWrite() && suppliedCanMutate;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [originalSlot, setOriginalSlot] = useState<HTMLDivElement | null>(null);
  const open = composerOpen ?? uncontrolledOpen;

  useEffect(() => {
    onBusyChange?.(pending);
  }, [pending, onBusyChange]);

  function setOpen(next: boolean) {
    onComposerOpenChange?.(next);
    if (composerOpen === undefined) setUncontrolledOpen(next);
  }

  const pendingRow = currentPendingNegotiation(negotiations);
  const acceptedRow = negotiations.find((row) => row.status === "ACCEPTED");
  const commercial = resolveOfferCommercialAmount({
    offerAmount: originalAmount,
    acceptedNegotiationAmount: acceptedRow?.amount ?? null,
  });
  const awaiting = ["SUBMITTED", "VIEWED"].includes(offerStatus);
  const myPending =
    pendingRow &&
    ((viewer === "buyer" && pendingRow.proposedBySide === "BUYER") ||
      (viewer === "provider" && pendingRow.proposedBySide === "PROVIDER"));
  const canRespond = Boolean(canMutate && awaiting && pendingRow && !myPending);
  const canPropose =
    canMutate &&
    awaiting &&
    (viewer === "buyer" ? !pendingRow || !myPending : Boolean(pendingRow) && !myPending);

  async function post(action: "propose" | "accept" | "reject", nextAmount?: number) {
    if (pending) return;
    const path = window.location.pathname;
    setPending(action);
    setError(null);
    try {
      const response = await fetch(`/api/offers/${offerId}/negotiations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          amount: action === "propose" ? nextAmount : undefined,
          expectedUpdatedAt: review.updatedAt,
          expectedPendingId: pendingRow?.id ?? null,
        }),
      });
      const result = (await response.json()) as {
        message?: string;
        redirectTo?: string;
      };
      if (!response.ok) {
        throw new Error(result.message || "İşlem tamamlanamadı.");
      }
      // The buyer may already be back in the list while the request is in flight.
      if (!mounted.current) {
        if (window.location.pathname === path) router.refresh();
        return;
      }
      setOpen(false);
      setAmount("");
      if (action === "propose" && onProposeSuccess) {
        onProposeSuccess();
        return;
      }
      if (result.redirectTo) {
        router.push(result.redirectTo);
        return;
      }
      router.refresh();
    } catch (err) {
      if (action !== "propose") throw err;
      setError(err instanceof Error ? err.message : "İşlem başarısız.");
    } finally {
      setPending(null);
    }
  }

  function submitPropose() {
    const cents = parseOfferCents(amount);
    if (!cents) {
      setError(
        bargainCopy
          ? "Geçerli bir fiyat girin."
          : "Geçerli bir karşı teklif tutarı girin.",
      );
      return;
    }
    void post("propose", cents / 100);
  }

  const proposeCta = bargainCopy ? "Pazarlık yap" : "Karşı teklif ver";
  const formTitle = bargainCopy ? "Pazarlık yap" : "Karşı teklifiniz";
  const formHelp = bargainCopy
    ? viewer === "provider"
      ? "Yeni fiyatınızı iletin; alıcı kabul edebilir veya farklı bir fiyat önerebilir."
      : "Yeni fiyatınızı iletin; satıcı kabul edebilir veya yeni bir fiyat önerebilir."
    : "Karşı teklifiniz karşı tarafa iletilir. İlk teklif tutarı değişmez.";
  const submitLabel = bargainCopy ? "Pazarlık teklifini gönder" : "Teklif et";
  const hasNegotiationEvents = negotiations.length > 0;
  const showNegotiationState =
    !hideTriggers &&
    (Boolean(pendingRow) || Boolean(acceptedRow) || hasNegotiationEvents);
  const showShell =
    !hideTriggers || open || Boolean(error) || showNegotiationState;
  const historyViewer = viewer === "buyer" ? "buyer" : "seller";
  const timelineEvents = workspace || showNegotiationState
    ? buildNegotiationHistory({
        viewer: historyViewer,
        originalAmount,
        currency,
        offerStatus,
        offerCreatedAt: review.createdAt,
        negotiations,
      })
    : [];
  const turnCopy = currentTurnCopy(historyViewer, offerStatus, negotiations);
  const historyMoves = timelineEvents.length;

  const currentAmount = pendingRow
    ? pendingRow.amount
    : acceptedRow
      ? commercial
      : originalAmount;
  const currentCaption = pendingRow
    ? myPending
      ? bargainCopy
        ? "Son öneriniz"
        : sideLabel(pendingRow.proposedBySide, viewer)
      : proposalTitle(historyViewer, pendingRow.proposedBySide)
    : acceptedRow
      ? "Anlaşılan fiyat"
      : "İlk teklif";
  const currentTone = pendingRow
    ? "text-amber-950"
    : acceptedRow
      ? "text-teal-900"
      : "text-[#0f1f1d]";

  if (workspace) {
    const composing = open && canPropose;
    const buyer = viewer === "buyer";
    const next = canRespond ? "Sıra sizde" : turnCopy || currentCaption;
    const comparison = compareNegotiationPrices({
      originalAmount, originalCurrency: currency,
      pendingAmount: pendingRow?.amount, pendingCurrency: pendingRow?.currency,
    });
    const difference = comparison.kind === "equal" ? "İlk teklifle aynı."
      : comparison.diffCents != null
        ? `İlk tekliften ${priceLabel(formatMoneyFromCents(comparison.diffCents, currency))} daha ${comparison.kind === "down" ? "düşük" : "yüksek"}.`
        : null;
    const timelineName = buyer ? workspace.partnerName : "Pazarlık geçmişi";
    const currencyLabel = currency === "TRY" ? "TL" : currency;
    return (
      <section className={`neg-workspace${composing ? " is-composing" : ""}`} aria-label="Pazarlık">
        <div className="neg-story">
          <div className="neg-story-heading">
            <h2>{composing ? "Pazarlık geçmişi" : timelineName}</h2>
            {!composing && (
              <>
                <span className="neg-desktop">{historyMoves} hareket</span>
                <span className="neg-mobile">{next}</span>
              </>
            )}
          </div>
          <NegotiationTimeline events={timelineEvents} workspace={{
            viewer, negotiations, createdAt: review.createdAt, partnerName: workspace.partnerName,
            highlightNegotiationId: workspace.highlightNegotiationId,
          }} />
          {composing && <NegotiationTerms details={review} mode="compose" />}
          <details className="neg-original">
            <summary>
              <span className="neg-desktop">{buyer ? "İlk teklifi incele" : "İlk teklifimi incele"}</span>
              <span className="neg-mobile">İlk teklif ve koşullar</span>
              <ChevronRight aria-hidden size={18} strokeWidth={1.5} />
            </summary>
            {workspace.original}
            <div ref={setOriginalSlot} />
          </details>
        </div>
        <div className="neg-sheet neg-control">
          <div className="neg-overview">
            <p className="neg-turn">{composing ? (pendingRow ? buyer ? "Satıcının karşı teklifi" : "Alıcının karşı teklifi" : "İlk teklif") : next}</p>
            <p className="neg-price">{priceLabel(formatOfferMoney(currentAmount, currency))}</p>
            {!composing && difference && <p>{difference}</p>}
            {!composing && <NegotiationTerms details={review} mode="decision" />}
          </div>
          {composing && (
            <form
              className="neg-composer"
              onSubmit={event => {
                event.preventDefault();
                submitPropose();
              }}
            >
              <label>
                Yeni toplam tutar
                <span className="neg-input">
                  <TrMoneyInput
                    autoFocus
                    allowDecimals
                    disabled={Boolean(pending)}
                    maxLength={22}
                    value={amount}
                    onValueChange={nextAmount => { setAmount(nextAmount); setError(null); }}
                    placeholder={originalAmount.toLocaleString("tr-TR")}
                    aria-label={bargainCopy ? "Yeni pazarlık fiyatı" : "Karşı teklif tutarı"}
                    aria-invalid={Boolean(error)}
                  />
                  <span>{currencyLabel}</span>
                </span>
              </label>
              <p>İlk {buyer ? "teklifteki" : "teklifinizdeki"} KDV ve nakliye koşullarını {buyer ? "satıcıyla" : "alıcıyla"} teyit edin.</p>
              {error && <p role="alert">{error}</p>}
              <button type="submit" className="neg-primary" disabled={Boolean(pending)} aria-busy={pending === "propose"}>
                {pending === "propose" ? "Gönderiliyor…" : submitLabel}
              </button>
              <button type="button" className="neg-back" disabled={Boolean(pending)}
                onClick={() => { setError(null); setOpen(false); }}>
                Vazgeç
              </button>
            </form>
          )}
          <div className="neg-actions" hidden={composing}>
            <OriginalOfferActionsSlot.Provider value={originalSlot}>
              {workspace.actions}
            </OriginalOfferActionsSlot.Provider>
            {!workspace.actions && (
              <p className="neg-awaiting">
                {myPending ? "Karşı taraf yanıt verdiğinde bildirim alırsınız."
                  : !canMutate ? "Bu hesapta teklifi yalnızca görüntüleyebilirsiniz." : currentCaption}
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (!showShell) return null;

  return (
    <div className={hideTriggers ? "mt-2.5" : "mt-2.5"}>
      {showNegotiationState ? (
        <div className="rounded-[14px] border border-teal-900/8 bg-[#f7faf9]/80 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-teal-950/40">
              Pazarlık
            </p>
            {myPending && awaiting ? (
              <span className="inline-flex rounded-full border border-amber-200/70 bg-amber-50/80 px-2 py-0.5 text-[10px] font-semibold text-amber-950/75">
                Yanıt bekleniyor
              </span>
            ) : null}
            {canRespond ? (
              <span className="inline-flex rounded-full border border-teal-200/60 bg-teal-50/70 px-2 py-0.5 text-[10px] font-semibold text-teal-900/75">
                Sıra sizde
              </span>
            ) : null}
          </div>
          <p className={`mt-1 text-[1.05rem] font-semibold tabular-nums tracking-tight ${currentTone}`}>
            {formatOfferMoney(currentAmount, currency)}
          </p>
          <p className="mt-0.5 text-[12px] font-medium text-[#0f1f1d]/60">
            {currentCaption}
          </p>
          {turnCopy ? (
            <p className="mt-1 text-[11px] leading-4 text-black/40">
              {myPending
                ? `Yanıt bekleniyor · ${turnCopy.toLocaleLowerCase("tr-TR")}`
                : turnCopy}
            </p>
          ) : null}

          {hasNegotiationEvents ? (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setHistoryOpen((value) => !value)}
                aria-expanded={historyOpen}
                className="inline-flex min-h-9 w-full items-center justify-between gap-2 rounded-[10px] border border-teal-900/6 bg-white/70 px-2.5 text-left text-[11px] font-semibold text-teal-950/65 transition hover:bg-white"
              >
                <span>
                  {historyOpen
                    ? "Geçmişi gizle"
                    : `Pazarlık geçmişi · ${historyMoves} hareket`}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-black/35 transition ${
                    historyOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden
                />
              </button>
              {historyOpen ? (
                <NegotiationTimeline events={timelineEvents} />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {!hideTriggers && canRespond && pendingRow ? (
        <OfferActions
          key={JSON.stringify([offerId, review.updatedAt, pendingRow.id])}
          offerId={offerId}
          review={review}
          expectedPendingId={pendingRow.id}
          hasPendingNegotiation
          showBargain={canPropose}
          locked={Boolean(pending)}
          composerOpen={open}
          onBargain={() => setOpen(true)}
          originalAmountLabel={formatOfferMoney(originalAmount, currency)}
          pendingCounter={{
            amountLabel: formatOfferMoney(pendingRow.amount, currency),
            acceptLabel: `Kabul et · ${formatOfferMoney(pendingRow.amount, currency)}`,
            hideOfferLifecycle: viewer === "provider",
            onAccept: () => post("accept"),
            onReject: () => post("reject"),
          }}
        />
      ) : null}

      {!hideTriggers && canPropose && !canRespond ? (
        <button
          type="button"
          disabled={Boolean(pending)}
          onClick={() => setOpen(true)}
          className="mt-2.5 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-indigo-200/70 bg-indigo-50/60 px-3 text-xs font-semibold text-indigo-950 disabled:opacity-50"
        >
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {proposeCta}
        </button>
      ) : null}

      {!hideTriggers && myPending && awaiting ? (
        <p className="mt-2 flex gap-2 text-[11px] leading-5 text-black/40">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-black/30" aria-hidden />
          <span>
            {viewer === "provider"
              ? "Sıra alıcıda. Karşı teklifiniz yanıtlanınca pazarlık devam eder veya anlaşma oluşur."
              : "Sıra teklif verende. Yanıt gelince pazarlık devam eder veya anlaşma oluşur."}
          </span>
        </p>
      ) : null}

      {error ? (
        <p className="mt-2 text-xs font-semibold text-[#8b352b]">{error}</p>
      ) : null}

      {open && canPropose ? (
        <div className="mt-2.5 rounded-xl border border-teal-900/10 bg-[#f7faf9] p-3 motion-safe:animate-[txn-morph-in_280ms_cubic-bezier(0.22,1,0.36,1)_forwards]">
          <p className="text-sm font-medium text-[#0f1f1d]">{formTitle}</p>
          <p className="mt-1 text-[11px] leading-5 text-black/45">{formHelp}</p>
          <p className="mt-1 text-xs leading-5 text-teal-950">
            Yeni toplam tutarı {currency} olarak girin. İlk teklifin KDV ve nakliye koşullarını karşı tarafla teyit edin.
          </p>
          <TrMoneyInput
            allowDecimals
            maxLength={22}
            value={amount}
            onValueChange={setAmount}
            placeholder={originalAmount.toLocaleString("tr-TR")}
            aria-label={bargainCopy ? "Yeni pazarlık fiyatı" : "Karşı teklif tutarı"}
            className="mt-2 h-11 w-full rounded-xl border border-teal-900/10 bg-white px-3.5 text-sm outline-none focus:border-teal-700/25 focus:ring-2 focus:ring-teal-700/10"
          />
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={Boolean(pending)}
              onClick={submitPropose}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0f1f1d] px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {pending === "propose" ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
                  Gönderiliyor…
                </>
              ) : (
                submitLabel
              )}
            </button>
            <button
              type="button"
              disabled={Boolean(pending)}
              onClick={() => setOpen(false)}
              className="inline-flex min-h-11 items-center justify-center px-3 text-sm text-black/45"
            >
              Vazgeç
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
