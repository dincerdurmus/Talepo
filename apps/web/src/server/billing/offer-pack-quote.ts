import { BillingError, BillingErrorCode } from "@/lib/billing/errors";
import { usdToKurus } from "@/lib/billing/usd-try";
import { isOfferPackId, OFFER_CREDIT_PACKS } from "@/lib/membership/plans";
import { getProfessionalQuote } from "./professional-quote";

/** Resolve the catalog price on the server. The browser may confirm, never set, the TL amount. */
export async function confirmedOfferPackPrice(packId: string, confirmedKurus: number | undefined, send = fetch) {
  if (!isOfferPackId(packId)) {
    throw new BillingError({ code: BillingErrorCode.PLAN_MAPPING_INVALID, userMessage: "Geçersiz teklif paketi." });
  }
  const quote = await getProfessionalQuote(send);
  if (!quote) {
    throw new BillingError({
      code: BillingErrorCode.PAYMENT_PROVIDER_UNAVAILABLE,
      userMessage: "Güncel döviz kuru alınamadı. Ödeme başlatılmadı.",
    });
  }
  const pack = OFFER_CREDIT_PACKS[packId];
  const amountKurus = usdToKurus(pack.priceUsd, quote.rate);
  if (confirmedKurus !== amountKurus) {
    throw new BillingError({
      code: BillingErrorCode.CHECKOUT_FAILED, status: 409,
      userMessage: "Paketin TL karşılığını yenileyip tekrar onaylayın. Ödeme başlatılmadı.",
    });
  }
  const price = Math.floor(amountKurus / 100) + "." + String(amountKurus % 100).padStart(2, "0");
  return { pack, price, amountKurus, date: quote.date };
}
