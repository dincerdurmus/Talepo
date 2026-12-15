/** Only these explicitly declared terms may affect an offer's commercial amount. */
export const OFFER_UNITS = ["adet", "paket", "koli", "kg", "ton", "litre", "m", "m²", "m³", "saat", "gün", "ay", "iş"] as const;
export type OfferUnit = typeof OFFER_UNITS[number];
type Charge = "INCLUDED" | "EXCLUDED" | "UNKNOWN";
export type OfferTerms = {
  currency: "TRY" | "USD" | "EUR" | "GBP";
  basis: "UNIT" | "TOTAL";
  amountCents: number;
  quantity: number | null;
  unit: OfferUnit | null;
  scope: "FULL" | "PARTIAL" | "UNKNOWN";
  vat: Charge;
  vatRateBps: number | null;
  shipping: Charge;
  /** Shipping is quoted once per offer, including its own taxes. */
  shippingCents: number | null;
};

export type OfferCost = {
  terms: OfferTerms;
  subtotalCents: number;
  addedVatCents: number | null;
  amountCents: number;
  chargesKnown: boolean;
};

export const offerCostObservation = {
  where: { sourceType: "TALEPO_OFFER" },
  select: { metadata: true },
  take: 1,
} as const;

// Accept Turkish grouped amounts and decimal keyboards. Never discard punctuation
// from malformed amounts (e.g. 9,999 isn't a valid two-decimal price).
export function parseOfferCents(input: string): number | null {
  const value = input.trim();
  if (!value || value.length > 22) return null;
  const grouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/.test(value);
  if (!grouped && !/^\d+(?:[.,]\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = (grouped ? value.replaceAll(".", "") : value).split(/[.,]/);
  const cents = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

const FRACTIONAL_UNITS = new Set(["kg", "ton", "litre", "m", "m²", "m³", "saat"]);

function validQuantity(value: unknown, unit: OfferUnit): value is number {
  return typeof value === "number" && value > 0 && value <= 1_000_000_000 &&
    (Number.isInteger(value) || (FRACTIONAL_UNITS.has(unit) && Math.round(value * 1000) / 1000 === value));
}

/** The comma is the decimal separator. A dot can group thousands (10.000). */
export function parseOfferQuantity(raw: string, unit: OfferUnit): number | null {
  const text = raw.trim();
  if (text.length > 20 || !/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d{1,3})?$/.test(text)) return null;
  const value = Number(text.replaceAll(".", "").replace(",", "."));
  return validQuantity(value, unit) ? value : null;
}

function isCharge(value: unknown): value is Charge {
  return value === "INCLUDED" || value === "EXCLUDED" || value === "UNKNOWN";
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

// Keep decimal-to-number round trips exact in every existing offer consumer.
const MAX_CENTS = 999_999_999_999_999;

export function calculateOfferCost(value: unknown): OfferCost | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 10) return null;
  const { currency, basis, amountCents, quantity, unit, scope, vat, vatRateBps, shipping, shippingCents } =
    value as Record<string, unknown>;
  if (currency !== "TRY" && currency !== "USD" && currency !== "EUR" && currency !== "GBP") return null;
  if (basis !== "UNIT" && basis !== "TOTAL") return null;
  if (scope !== "FULL" && scope !== "PARTIAL" && scope !== "UNKNOWN") return null;
  if (!isInteger(amountCents, 1, MAX_CENTS) || !isCharge(vat) || !isCharge(shipping)) return null;
  if (quantity === null) {
    if (basis === "UNIT" || unit !== null) return null;
  } else if (!OFFER_UNITS.some((u) => u === unit) || !validQuantity(quantity, unit as OfferUnit)) {
    return null;
  }
  if (vatRateBps !== null && (!isInteger(vatRateBps, 0, 10_000) || vat !== "EXCLUDED")) return null;
  if (shippingCents !== null && (!isInteger(shippingCents, 0, MAX_CENTS) || shipping !== "EXCLUDED")) return null;

  // Use integer thousandths for measured quantities and round the line to cents.
  const subtotalCents = basis === "UNIT"
    ? Number((BigInt(amountCents) * BigInt(Math.round(quantity! * 1000)) + BigInt(500)) / BigInt(1000))
    : amountCents;
  if (subtotalCents < 1 || subtotalCents > MAX_CENTS) return null;
  // Round half up once on the complete line, never on each unit.
  const addedVatCents = vatRateBps === null
    ? null
    : Number((BigInt(subtotalCents) * BigInt(vatRateBps) + BigInt(5000)) / BigInt(10000));
  const total = subtotalCents + (addedVatCents ?? 0) + (shippingCents ?? 0);
  if (total > MAX_CENTS) return null;
  return {
    terms: { currency, basis, amountCents, quantity, unit: unit as OfferUnit | null, scope, vat, vatRateBps, shipping, shippingCents },
    subtotalCents,
    addedVatCents,
    amountCents: total,
    chargesKnown: (vat === "INCLUDED" || addedVatCents !== null) &&
      (shipping === "INCLUDED" || shippingCents !== null),
  };
}

export function readOfferCost(offer: {
  amount: unknown;
  currency: string;
  priceObservations?: Array<{ metadata: unknown }>;
}): OfferCost | null {
  const metadata = offer.priceObservations?.[0]?.metadata;
  if (!metadata || typeof metadata !== "object" || !("offerCostV1" in metadata)) return null;
  const cost = calculateOfferCost(metadata.offerCostV1);
  return cost && cost.terms.currency === offer.currency && cost.amountCents / 100 === Number(offer.amount)
    ? cost : null;
}

/** Used by price statistics only for matching full, fully priced quantities. */
export function offerCostKey(cost: OfferCost | null | undefined) {
  if (!cost?.chargesKnown || cost.terms.scope !== "FULL" || !cost.terms.quantity) return null;
  return [cost.terms.currency, cost.terms.quantity, cost.terms.unit].join("/");
}

type CostRow = {
  amount: number;
  cost?: OfferCost | null;
  currency: string;
  negotiations: ReadonlyArray<{ status: string }>;
};

export function costComparisonWarning(rows: CostRow[], requestedQuantity?: string | null): string | null {
  if (new Set(rows.map((row) => row.currency)).size > 1) return "Para birimleri farklı.";
  if (rows.some((row) => row.negotiations.some((n) => n.status === "PENDING" || n.status === "ACCEPTED"))) {
    return "Karşı teklifin KDV, nakliye ve kapsam bilgilerini teyit edin.";
  }
  if (rows.some(({ cost, amount, currency }) => !cost || cost.terms.currency !== currency || cost.amountCents / 100 !== amount)) {
    return "Fiyatın kapsamını teyit edin.";
  }
  if (rows.some(({ cost }) => !cost?.chargesKnown)) return "KDV veya nakliye bilgisi eksik.";
  if (rows.some(({ cost }) => cost?.terms.scope !== "FULL")) return "Teklif kapsamı kısmi veya belirsiz.";
  const keys = new Set(rows.map(({ cost }) => offerCostKey(cost)));
  if (keys.has(null)) return "Miktar veya ölçü birimi eksik.";
  if (keys.size > 1) return "Miktarlar veya ölçü birimleri farklı.";
  const terms = rows[0]?.cost?.terms;
  if (terms && requestedQuantity?.trim()) {
    const requested = requestedQuantity.trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, "");
    const unit = terms.unit!;
    const quantity = requested.endsWith(unit) ? requested.slice(0, -unit.length)
      : unit === "adet" ? requested : "";
    if (parseOfferQuantity(quantity, unit) !== terms.quantity) {
      return "Talep miktarı ile teklif miktarını teyit edin.";
    }
  }
  return null;
}
