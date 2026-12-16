"use client";

import { useEffect, useId, useRef } from "react";
import { priceLabel } from "@/components/panel/NegotiationTimeline";
import { OfferCostSummary } from "@/components/panel/OfferCostSummary";
import type { OfferCost } from "@/lib/offer/offer-cost";
import { formatOfferValidity } from "@/lib/offer/validity";

export type OfferReviewDetails = {
  createdAt?: string | null;
  updatedAt?: string | null;
  validUntil?: string | null;
  categorySlug?: string;
  deliveryDays: number | null;
  cost?: OfferCost | null;
  description: string;
  previousScope?: string;
  title: string | null;
};

export function OfferScopeComparison({ details }: { details: OfferReviewDetails }) {
  return (
    <div className="grid gap-2 text-sm leading-5 [overflow-wrap:anywhere] sm:grid-cols-2">
      <section className="min-w-0 rounded-xl bg-slate-50 p-3 text-slate-600">
        <h4 className="mb-1 font-semibold">Önceki kapsam</h4>
        <p className="whitespace-pre-wrap">{details.previousScope}</p>
      </section>
      <section className="min-w-0 rounded-xl border border-teal-800/20 bg-teal-50/60 p-3 text-teal-950">
        <h4 className="mb-1 font-semibold">Güncel kapsam</h4>
        {details.title && <p>{details.title}</p>}
        <p className="whitespace-pre-wrap">{details.description}</p>
        <p>Geçerlilik · {formatOfferValidity(details.validUntil)}</p>
      </section>
    </div>
  );
}

export function offerTiming(details: Pick<OfferReviewDetails, "categorySlug" | "deliveryDays">) {
  const response = details.categorySlug === "real-estate";
  if (details.deliveryDays == null) {
    return response ? "Yanıt süresi belirtilmedi" : "Teslim süresi belirtilmedi";
  }
  return response ? `${details.deliveryDays} günde yanıt` : `${details.deliveryDays} günde teslim`;
}

/** Only original terms are recorded. A negotiated price does not recalculate them. */
export function NegotiationTerms({ details, mode }: {
  details: OfferReviewDetails;
  mode: "decision" | "compose" | "review";
}) {
  const cost = details.cost;
  const terms = cost?.terms;
  const quantity = terms?.quantity && terms.unit
    ? terms.quantity.toLocaleString("tr-TR") + " " + terms.unit : null;
  const scope = terms?.scope === "FULL" ? "Tamamı" : terms?.scope === "PARTIAL" ? "Kısmi" : null;
  const validity = details.validUntil ? new Date(details.validUntil) : null;
  const validLabel = validity && validity.toISOString().endsWith("T20:59:59.999Z")
    ? validity.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul" })
    : formatOfferValidity(details.validUntil);
  return (
    <dl className="neg-terms">
      {mode !== "decision" && (
        <div>
          <dt>Kapsam</dt>
          <dd>{[quantity, scope].filter(Boolean).join(" · ") || "Belirtilmedi"}</dd>
        </div>
      )}
      <div>
        <dt>{details.categorySlug === "real-estate" ? "Yanıt süresi" : "Teslimat"}</dt>
        <dd>{details.deliveryDays == null ? "Belirtilmedi" : details.deliveryDays + " gün"}</dd>
      </div>
      {mode === "review" && (
        <div>
          <dt>KDV ve nakliye</dt>
          <dd>{terms?.vat === "INCLUDED" && terms.shipping === "INCLUDED" ? "Dâhil"
            : cost?.chargesKnown ? "Toplama eklendi" : cost ? "Teyit gerekli" : "Belirtilmedi"}</dd>
        </div>
      )}
      {mode !== "compose" && <div><dt>Geçerlilik</dt><dd>{validLabel}</dd></div>}
    </dl>
  );
}

export function OfferAcceptanceReview({
  details,
  price,
  counter,
  discardCounter,
  disabled,
  onCancel,
  onConfirm,
  workspace,
}: {
  details: OfferReviewDetails;
  price: string;
  counter: boolean;
  discardCounter: boolean;
  disabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  workspace?: { partnerName: string; initialPrice?: string; seller: boolean };
}) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  if (workspace) {
    const amount = priceLabel(price);
    const { partnerName, initialPrice, seller } = workspace;
    return (
      <section role="alertdialog" aria-labelledby={titleId} className="neg-review"
        onKeyDown={event => { if (event.key === "Escape") onCancel(); }}>
        <div className="neg-review-terms">
          <h2 id={titleId} tabIndex={-1} ref={heading}>
            <span className="sr-only">{counter ? "Karşı teklifi" : "İlk teklifi"} kabul etmeden önce kontrol edin · </span>
            {partnerName}
            <span className="neg-mobile">{amount}</span>
          </h2>
          <p className="neg-terms-title">İlk teklifin koşulları</p>
          <NegotiationTerms details={details} mode="review" />
          {details.previousScope ? <OfferScopeComparison details={details} /> : (
            <div className="neg-description">
              {details.title && <p>{details.title}</p>}
              <p>{details.description || "Açıklama belirtilmedi."}</p>
            </div>
          )}
          {details.cost && (
            <details className="neg-breakdown" open={details.cost.terms.basis === "UNIT" || !details.cost.chargesKnown ||
              details.cost.terms.vat !== "INCLUDED" || details.cost.terms.shipping !== "INCLUDED"}>
              <summary>İlk teklifin fiyat dökümü</summary>
              <OfferCostSummary cost={details.cost} />
            </details>
          )}
          {counter && (
            <p className="neg-warning">
              Karşı teklifte yalnızca tutar değişti. İlk teklifin kapsamını, teslim, KDV ve nakliye koşullarını {seller ? "alıcıyla" : "satıcıyla"} teyit ettiyseniz onaylayın.
            </p>
          )}
        </div>
        <div className="neg-sheet">
          {initialPrice && (
            <div className="neg-initial">
              <span>İlk teklif</span><span>{priceLabel(initialPrice)}</span>
            </div>
          )}
          <div className="neg-desktop">
            <p>Kabul edeceğiniz tutar</p>
            <p className="neg-price">{amount}</p>
          </div>
          <p className="neg-consequence">
            {discardCounter && "Bekleyen karşı teklif iptal edilecek. "}
            Diğer açık teklifler reddedilecek ve {seller ? "alıcı" : partnerName} ile mesajlaşma açılacak.
          </p>
          <button type="button" className="neg-primary" disabled={disabled} onClick={onConfirm}>
            Kabulü onayla · {amount}
          </button>
          <button type="button" className="neg-back" onClick={onCancel}>Geri dön</button>
        </div>
      </section>
    );
  }
  return (
    <section
      role="alertdialog"
      aria-labelledby={titleId}
      onKeyDown={(event) => { if (event.key === "Escape") onCancel(); }}
      className="mt-3 space-y-3 rounded-xl border border-teal-900/15 bg-white p-4 text-sm leading-5 text-teal-950 [overflow-wrap:anywhere]"
    >
      <h3 tabIndex={-1} id={titleId} ref={heading} className="font-semibold outline-none">
        {counter ? "Karşı teklifi" : "İlk teklifi"} kabul etmeden önce kontrol edin
      </h3>
      <p className="text-xl font-semibold tabular-nums">{price}</p>
      {details.previousScope ? <OfferScopeComparison details={details} /> : (
        <>
          {details.title ? <p className="font-medium">{details.title}</p> : null}
          <p className="whitespace-pre-wrap">{details.description || "Açıklama belirtilmedi."}</p>
        </>
      )}
      <div>
        {counter ? (
          <p className="mb-1 text-xs font-semibold">İlk teklifin koşulları</p>
        ) : null}
        {details.cost ? (
          <OfferCostSummary cost={details.cost} />
        ) : (
          <p className="text-xs text-amber-900">Kapsam, miktar, KDV ve nakliye bilgileri ayrıca belirtilmedi.</p>
        )}
        <p className="mt-1 text-xs">{offerTiming(details)}</p>
        {!details.previousScope && <p className="mt-1 text-xs">Geçerlilik · {formatOfferValidity(details.validUntil)}</p>}
      </div>
      {counter ? (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-950">
          Karşı teklif yalnızca yeni tutarı içeriyor. İlk teklifteki miktar, kapsam, teslim, KDV ve nakliye koşullarının bu tutar için geçerli olduğunu teyit ettiyseniz onaylayın.
        </p>
      ) : null}
      <p className="text-xs">
        {discardCounter ? "Bekleyen karşı teklif iptal edilecek. " : ""}
        Bu talep için diğer açık teklifler reddedilecek ve taraflar arasında mesajlaşma açılacak.
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="min-h-11 rounded-xl px-4 font-medium hover:bg-teal-50">Vazgeç</button>
        <button type="button" disabled={disabled} onClick={onConfirm}
          className="min-h-11 rounded-xl bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
          Kabulü onayla · {price}
        </button>
      </div>
    </section>
  );
}
