"use client";

import { ArrowUpRight, BadgeCheck } from "lucide-react";

import { costComparisonWarning } from "@/lib/offer/offer-cost";
import { offerTiming } from "@/components/panel/OfferAcceptanceReview";
import { formatOfferValidity } from "@/lib/offer/validity";
import { OfferCostSummary } from "@/components/panel/OfferCostSummary";
import type { IncomingOfferCardData } from "@/components/panel/IncomingOfferCard";
import { formatOfferMoney } from "@/lib/offer/budget-offer-compare";
import { formatCompletedTransactionCount } from "@/lib/offer/deal-completion";
import { formatTrustRatingMeta } from "@/lib/offer/deal-review";
import type { OfferCompleteness } from "@/lib/offer/offer-completeness";
import { currentPendingNegotiation } from "@/lib/offer/outgoing-offer-inbox";
import { REPLY_EXPLANATION, type ProviderTrust } from "@/lib/offer/provider-trust";

type CompareOffer = {
  card: IncomingOfferCardData;
  completeness: OfferCompleteness;
  trust?: ProviderTrust;
};

export function OfferCompareToggle({
  offers,
  requestedQuantity,
  onSelect,
}: {
  offers: CompareOffer[];
  requestedQuantity?: string | null;
  onSelect: (offerId: string) => void;
}) {
  if (offers.length < 2) return null;
  const warning = costComparisonWarning(offers.map(({ card }) => card), requestedQuantity);
  const lowest = warning ? null : Math.min(...offers.map(({ card }) => card.amount));
  const showTiming = offers.some(({ trust }) => trust?.replyBand);
  const columns = showTiming
    ? "lg:grid-cols-[1.1fr_1fr_1.3fr_0.9fr_0.55fr]"
    : "lg:grid-cols-[1.1fr_1fr_1.3fr_0.55fr]";

  return (
    <>
      <div className="mb-3 rounded-lg bg-teal-50 px-3 py-2 text-xs leading-5 text-teal-950">
        {requestedQuantity ? <span className="font-medium">Talep · {requestedQuantity} · </span> : null}
        {warning
          ? warning + " Fiyatlar sıralamaya dahil edilmedi."
          : "KDV ve nakliye dahil toplamlar karşılaştırıldı."}
      </div>
      <div aria-hidden className={`hidden gap-4 px-3 pb-2 text-xs font-medium text-teal-950/65 lg:grid ${columns}`}>
        <span>Satıcı</span>
        <span>Fiyat, kapsam ve teslim</span>
        <span>İşlem geçmişi</span>
        {showTiming ? <span>Karşı teklife yanıt</span> : null}
        <span>Doluluk</span>
      </div>
      <ol aria-label="Teklif karşılaştırması" className="space-y-2">
        {offers.map(({ card, trust, completeness }, index) => {
          const seller = card.companyName || card.submittedByName || "Satıcı";
          const pending = currentPendingNegotiation(card.negotiations);
          const accepted = card.negotiations.find((n) => n.status === "ACCEPTED");
          const rating = trust && formatTrustRatingMeta(trust);
          return (
            <li key={card.id} className={`grid items-center gap-x-4 gap-y-2 rounded-xl border border-teal-950/10 bg-white px-3 py-2 text-[13px] text-teal-950 [overflow-wrap:anywhere] ${columns}`}>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => onSelect(card.id)}
                  className="flex min-h-10 items-center gap-1.5 rounded-md text-left font-semibold text-teal-800 hover:underline focus-visible:outline-2 focus-visible:outline-teal-700"
                  aria-label={`${index + 1}. teklif · ${seller} · Ayrıntıları aç`}
                >
                  <span className="text-xs text-slate-500">#{index + 1}</span>
                  {seller}
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                </button>
                {card.companyVerified ? (
                  <span className="inline-flex items-center gap-1 text-xs text-teal-800">
                    <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden />
                    Doğrulanmış firma
                  </span>
                ) : null}
              </div>
              <div>
                <span className="block font-semibold tabular-nums">
                  {pending || accepted ? "İlk teklif · " : ""}
                  {formatOfferMoney(card.amount, card.currency)}
                </span>
                {lowest === card.amount ? (
                  <span className="text-xs font-semibold text-emerald-800">En düşük toplam</span>
                ) : null}
                {accepted ? (
                  <span className="block text-xs">Anlaşılan tutar · {formatOfferMoney(accepted.amount, accepted.currency)}</span>
                ) : null}
                {pending ? (
                  <span className="block text-xs text-amber-900">
                    {pending.proposedBySide === "BUYER" ? "Öneriniz" : "Satıcının önerisi"} · {formatOfferMoney(pending.amount, pending.currency)}
                  </span>
                ) : null}
                <OfferCostSummary cost={card.cost} negotiated={Boolean(pending || accepted)} />
                <span className="text-xs text-slate-600">{offerTiming(card)}</span>
                <span className="block text-xs text-slate-600">Geçerlilik · {formatOfferValidity(card.validUntil)}</span>
              </div>
              <div>
                {trust && trust.completedTransactions > 0 ? (
                  <span className="block">{formatCompletedTransactionCount(trust.completedTransactions)}</span>
                ) : null}
                <span className="text-xs text-slate-600">
                  {trust ? rating || "Henüz alıcı değerlendirmesi yok" : "Geçmiş bilgisi yok"}
                </span>
              </div>
              {showTiming ? (
                <div className="text-xs text-slate-600">
                  <span className="lg:sr-only">Karşı teklife yanıt · </span>
                  {trust?.replyBand ?? "Yeterli veri yok"}
                </div>
              ) : null}
              <div className="text-xs font-medium tabular-nums text-teal-900">
                <span className="lg:sr-only">Teklif doluluğu </span>
                %{completeness.score}
              </div>
            </li>
          );
        })}
      </ol>
      <details className="mt-3 text-xs leading-5 text-slate-600">
        <summary className="cursor-pointer font-medium text-teal-800">Sıralama ve satıcı bilgileri nasıl hesaplanıyor?</summary>
        <p className="mt-1">
          Doluluk puanı tutar, teslim süresi, açıklama, başlık ve geçerlilik bilgilerine dayanır. Firma doğrulaması ve ayrıntılı açıklama ek puan getirir.
          {warning ? " Eşit puanlı teklifler geliş sırasını korur." : " Eşit puanda KDV ve nakliye dahil toplamı düşük olan önce görünür."}
        </p>
        <p>İşlem sayısı iki tarafın da tamamlandığını onayladığı işleri, yıldız puanı ise yayımlanan alıcı değerlendirmelerini gösterir.</p>
        {showTiming ? <p>{REPLY_EXPLANATION}</p> : null}
      </details>
    </>
  );
}
