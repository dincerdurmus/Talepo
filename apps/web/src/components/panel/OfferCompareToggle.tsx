"use client";

import { BadgeCheck, ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";

import { costComparisonWarning } from "@/lib/offer/offer-cost";
import { formatOfferValidity } from "@/lib/offer/validity";
import { OfferCostSummary } from "@/components/panel/OfferCostSummary";
import { MairaOfferCompare } from "@/components/panel/MairaOfferCompare";
import { priceLabel } from "@/components/panel/NegotiationTimeline";
import type { IncomingOfferCardData } from "@/components/panel/IncomingOfferCard";
import { formatMoneyFromCents, formatOfferMoney } from "@/lib/offer/budget-offer-compare";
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

function seller(card: IncomingOfferCardData) {
  return card.companyName || card.submittedByName || "Satıcı";
}

function hasNegotiation(card: IncomingOfferCardData) {
  return card.negotiations.some(n => n.status === "PENDING" || n.status === "ACCEPTED");
}

function unitPrice(card: IncomingOfferCardData) {
  if (hasNegotiation(card)) return "—";
  const cost = card.cost;
  if (!cost?.chargesKnown || !cost.terms.quantity) return "—";
  const cents = cost.amountCents / cost.terms.quantity;
  const rounded = formatMoneyFromCents(Math.max(1, Math.round(cents)), cost.terms.currency);
  return (cents < 1 ? "< " : Number.isInteger(cents) ? "" : "≈ ") + priceLabel(rounded);
}

function charge(card: IncomingOfferCardData, field: "vat" | "shipping") {
  if (hasNegotiation(card)) return "Teyit edin";
  const cost = card.cost;
  if (!cost || cost.terms[field] === "UNKNOWN") return "Belirsiz";
  if (cost.terms[field] === "INCLUDED") return "Dâhil";
  const cents = field === "vat" ? cost.addedVatCents : cost.terms.shippingCents;
  return cents == null ? "Hariç, tutar belirsiz" : "+" + priceLabel(formatMoneyFromCents(cents, cost.terms.currency));
}

function counter(card: IncomingOfferCardData) {
  const pending = currentPendingNegotiation(card.negotiations);
  const accepted = card.negotiations.find(n => n.status === "ACCEPTED");
  const current = pending ?? accepted;
  if (!current) return null;
  const label = !pending ? "Anlaşılan tutar" : pending.proposedBySide === "BUYER" ? "Öneriniz" : "Satıcının önerisi";
  return <>{priceLabel(formatOfferMoney(current.amount, current.currency))}<small>{label}</small></>;
}

function validity(value: IncomingOfferCardData["validUntil"]) {
  const full = formatOfferValidity(value);
  if (!value) return full;
  const date = new Date(value);
  const options = { timeZone: "Europe/Istanbul", day: "numeric" } as const;
  return (
    <time dateTime={value} title={full} aria-label={full}>
      <span className="oc-wide">{date.toLocaleDateString("tr-TR", { ...options, month: "long" })}</span>
      <span className="oc-small">{date.toLocaleDateString("tr-TR", { ...options, month: "short" })}</span>
    </time>
  );
}

function sellerSummary(trust?: ProviderTrust) {
  if (!trust) return "Geçmiş bilgisi yok";
  const rating = trust.reviewCount > 0 && trust.averageRating != null
    ? trust.averageRating.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : null;
  return [rating, trust.completedTransactions ? `${trust.completedTransactions} işlem` : null]
    .filter(Boolean).join(" · ") || "Henüz değerlendirme yok";
}

export function OfferCompareToggle({
  requestId,
  offers,
  requestedQuantity,
  onSelect,
}: {
  requestId?: string;
  offers: CompareOffer[];
  requestedQuantity?: string | null;
  onSelect: (offerId: string) => void;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  if (offers.length < 2) return null;

  // Keep the server's rank and comparison safeguards even when the buyer
  // chooses a different pair. A disappearing offer must never be selectable.
  const byId = new Map(offers.map(offer => [offer.card.id, offer]));
  const ids = [...new Set([...selection.filter(id => byId.has(id)), ...byId.keys()])].slice(0, 3);
  const columns = ids.map(id => byId.get(id)!);
  const choose = (index: number, id: string) => {
    const next = [...ids];
    const other = next.indexOf(id);
    if (other >= 0) next[other] = ids[index];
    next[index] = id;
    setSelection(next);
  };

  const warning = costComparisonWarning(offers.map(({ card }) => card), requestedQuantity);
  const mixedCurrencies = offers.some(({ card }) => card.currency !== offers[0].card.currency);
  const lowest = warning ? null : Math.min(...offers.map(({ card }) => card.amount));
  const showTiming = offers.some(({ trust }) => trust?.replyBand);
  const realEstate = offers[0].card.categorySlug === "real-estate";
  const hasCounter = columns.some(({ card }) => hasNegotiation(card));
  const hasMobileCounter = columns.slice(0, 2).some(({ card }) => hasNegotiation(card));
  const allIncluded = !hasCounter && columns.every(({ card }) =>
    card.cost?.terms.vat === "INCLUDED" && card.cost.terms.shipping === "INCLUDED");
  const row = (label: ReactNode, render: (card: IncomingOfferCardData) => ReactNode, className = "") => (
    <tr className={className}>
      <th scope="row">{label}</th>
      {columns.map(({ card }) => <td key={card.id}>{render(card)}</td>)}
    </tr>
  );

  return (
    <div className="offer-compare">
      {warning && (
        <p className="oc-warning" role="status">{warning} Fiyatlar sıralamaya dâhil edilmedi.</p>
      )}
      <div className="oc-frame">
        <table aria-label="Teklif karşılaştırması">
          <thead>
            <tr>
              <th scope="col">
                {requestedQuantity && <span className="oc-request">{requestedQuantity}</span>}
                {offers.length} teklif
              </th>
              {columns.map(({ card, trust }, index) => (
                <th scope="col" key={index}>
                  <div className={offers.length > 3 ? "oc-picker" : "oc-picker oc-pair"}>
                    <span>
                      {seller(card)}
                      {card.companyVerified && <BadgeCheck size={16} role="img" aria-label="Doğrulanmış firma" />}
                    </span>
                    <ChevronDown size={16} aria-hidden />
                    <select
                      aria-label={`${index + 1}. teklifi seç`}
                      value={card.id}
                      onChange={event => choose(index, event.target.value)}
                    >
                      {offers.map(({ card: item }, rank) => (
                        <option key={item.id} value={item.id}>{rank + 1}. {seller(item)}</option>
                      ))}
                    </select>
                  </div>
                  <small className="oc-wide">{sellerSummary(trust)}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row(hasCounter ? (
              <><span className="oc-wide">İlk teklif</span><span className="oc-small">{hasMobileCounter ? "İlk teklif" : "Tutar"}</span></>
            ) : warning ? "Tutar" : (
              <><span className="oc-wide">Toplam tutar</span><span className="oc-small">Toplam</span></>
            ), card => (
              <>
                <span className={lowest === card.amount ? "oc-best" : undefined}>
                  {mixedCurrencies
                    ? formatOfferMoney(card.amount, card.currency)
                    : priceLabel(formatOfferMoney(card.amount, card.currency))}
                </span>
                {lowest === card.amount && <span className="sr-only">En düşük toplam</span>}
                {card.cost && !card.cost.chargesKnown && <small>Ara toplam</small>}
              </>
            ), "oc-total")}
            {hasCounter && row("Pazarlık", card => counter(card) ?? "—", hasMobileCounter ? "" : "oc-wide")}
            {warning && columns.some(({ card }) => card.cost?.terms.quantity) && row("Miktar", card => {
              if (hasNegotiation(card)) return "Teyit edin";
              const terms = card.cost?.terms;
              return terms?.quantity ? `${terms.quantity.toLocaleString("tr-TR")} ${terms.unit}` : "Belirtilmedi";
            })}
            {row(<><span className="oc-wide">Birim maliyet</span><span className="oc-small">Birim</span></>, unitPrice)}
            {row(realEstate ? "Yanıt süresi" : (
              <><span className="oc-wide">Teslim süresi</span><span className="oc-small">Teslimat</span></>
            ), card => card.deliveryDays == null ? "Belirtilmedi" : `${card.deliveryDays} gün`)}
            {allIncluded && row("KDV ve nakliye", () => "Dâhil", "oc-wide")}
            {row("KDV", card => charge(card, "vat"), allIncluded ? "oc-small" : "")}
            {row("Nakliye", card => charge(card, "shipping"), allIncluded ? "oc-small" : "")}
            {row("Kapsam", card => {
              if (hasNegotiation(card)) return "Teyit edin";
              const scope = card.cost?.terms.scope;
              return scope === "FULL" ? "Tamamı" : scope === "PARTIAL" ? "Kısmi" : "Belirsiz";
            })}
            {row("Geçerlilik", card => validity(card.validUntil))}
          </tbody>
          <tfoot>
            {row(<span className="oc-wide">Teklif ayrıntıları</span>, card => (
              <button type="button" onClick={() => onSelect(card.id)} aria-label={`${seller(card)} teklifini incele`}>
                <span className="oc-wide">Teklifi incele</span><span className="oc-small">İncele</span>
              </button>
            ))}
          </tfoot>
        </table>
      </div>
      {!warning && <p className="oc-note">Tutarlar KDV ve nakliye dâhil toplam maliyeti gösterir.</p>}
      {requestId && <MairaOfferCompare key={requestId} requestId={requestId} cards={offers.map(({ card }) => card)} displayed={ids} />}
      <details className="oc-more">
        <summary>Fiyat dökümü, satıcı bilgileri ve sıralama</summary>
        <div className="oc-breakdown">
          {columns.map(({ card, trust, completeness }) => (
            <section key={card.id}>
              <h3>{seller(card)}</h3>
              {trust && trust.completedTransactions > 0 && <p>{formatCompletedTransactionCount(trust.completedTransactions)}</p>}
              <p>{trust ? formatTrustRatingMeta(trust) || "Henüz alıcı değerlendirmesi yok" : "Geçmiş bilgisi yok"}</p>
              {showTiming && <p>Karşı teklife yanıt · {trust?.replyBand ?? "Yeterli veri yok"}</p>}
              <p>Teklif doluluğu · %{completeness.score}</p>
              <p>Geçerlilik · {formatOfferValidity(card.validUntil)}</p>
              <OfferCostSummary cost={card.cost} negotiated={hasNegotiation(card)} />
            </section>
          ))}
        </div>
        <p>
          Doluluk puanı tutar, süre, açıklama, başlık ve geçerlilik bilgilerine dayanır.
          Firma doğrulaması ve ayrıntılı açıklama ek puan getirir.
          {warning ? " Eşit puanlı teklifler geliş sırasını korur." : " Eşit puanda KDV ve nakliye dâhil toplamı düşük olan önce görünür."}
        </p>
        <p>İşlem sayısı iki tarafın da tamamlandığını onayladığı işleri, yıldız puanı ise yayımlanan alıcı değerlendirmelerini gösterir.</p>
        {showTiming && <p>{REPLY_EXPLANATION}</p>}
      </details>
    </div>
  );
}
