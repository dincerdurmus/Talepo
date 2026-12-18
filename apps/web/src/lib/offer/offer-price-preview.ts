import { calculateOfferCost, type OfferCost } from "./offer-cost";

export function offerAmountInput(cents: number) {
  return (cents / 100).toLocaleString("tr-TR", {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function quoteAmount(cents: number, currency: string) {
  return offerAmountInput(cents) + " " + (currency === "TRY" ? "TL" : currency);
}

// A unit quote is the price before any separately billed VAT and freight.
// Derive it from the subtotal, never from the final amount with those charges.
function unitQuote(cost: OfferCost) {
  const { terms } = cost;
  if (terms.basis === "UNIT") return { cents: terms.amountCents, exact: true };
  if (!terms.quantity) return null;
  const thousandths = BigInt(Math.round(terms.quantity * 1000));
  const numerator = BigInt(cost.subtotalCents) * BigInt(1000);
  return {
    cents: Number((numerator + thousandths / BigInt(2)) / thousandths),
    exact: numerator % thousandths === BigInt(0),
  };
}

export function offerUnitLabel(cost: OfferCost) {
  const unit = unitQuote(cost);
  if (!unit) return null;
  const amount = unit.cents === 0
    ? "< " + quoteAmount(1, cost.terms.currency)
    : (unit.exact ? "" : "≈ ") + quoteAmount(unit.cents, cost.terms.currency);
  return amount + " / " + cost.terms.unit;
}

// Changing the editor mode must never silently change the commercial total.
// Some totals cannot be expressed as a two-decimal unit price, e.g. 100 ÷ 3.
export function convertedOfferAmount(cost: OfferCost | null) {
  if (!cost) return null;
  if (cost.terms.basis === "UNIT") return offerAmountInput(cost.subtotalCents);
  const unit = unitQuote(cost);
  if (!unit) return null;
  const converted = calculateOfferCost({ ...cost.terms, basis: "UNIT", amountCents: unit.cents });
  return converted?.subtotalCents === cost.subtotalCents ? offerAmountInput(unit.cents) : null;
}
