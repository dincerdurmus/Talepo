import type { Prisma } from "@/generated/prisma/client";
import type { AdvisorInput, HistorySummary } from "@/lib/maira/advisor";
import { BILATERAL_COMPLETED_WHERE } from "@/lib/offer/deal-completion";
import { OFFER_UNITS, parseOfferQuantity, readOfferCost, type OfferUnit } from "@/lib/offer/offer-cost";
import { products } from "@/lib/printing/catalog";
import { parsePrintJob } from "@/lib/printing/match";

// Never interpolate a market price from the user's budget, list prices, or chat.
// This stricter cohort is for comparable delivered totals, not single-unit listings.
const MIN = 10;
const DAYS = 90;
const MAX_CANDIDATES = 500;
const printProducts = new Map(products.flatMap(p => [[p.id, p.id], [p.name, p.id]] as const));
const mixedScope = /(?:^|\s)(?:alternatif (?:fiyat|teklif|ölçü|ebat)|ayrı (?:fiyat|teklif)|iki farklı (?:ölçü|ebat))/u;
const foreignCurrency = /[$€£]|\b(?:USD|EUR|GBP|dolar|euro|sterlin)\b/iu;

function normalize(value: string) {
  return value.normalize("NFC").toLocaleLowerCase("tr-TR")
    .replace(/(\d)\.(?=\d{3}\b)/gu, "$1")
    .replace(/(\d)\s*[×x*]\s*(?=\d)/gu, "$1 x ")
    .replace(/(\d)\s*(?:gr|gram|g)(?=\s|$|[.,/])/gu, "$1 g")
    .replace(/(\d)\s*(cm|mm|gb|tb|kg)\b/gu, "$1 $2")
    .replace(/(\d),(?=\d)/gu, "$1.")
    .replace(/[^\p{L}\p{N}./+%-]+/gu, " ").replace(/\.(?!\d)/gu, " ")
    .replace(/\s+/gu, " ").trim();
}

const quantities = /(\d+(?:\.\d+)?)\s*(adet|tane|paket|koli|kg|ton|litre|m²|m³|metre|m|saat|gün|ay|iş)(?![\p{L}\p{N}])/gu;
function unitOf(value: string) {
  return value === "tane" ? "adet" : value === "metre" ? "m" : value;
}
function criteria(input: AdvisorInput) {
  if (!input.city?.trim() || !input.category || foreignCurrency.test([input.text, input.budget, input.details].join(" "))) return null;
  const text = normalize(input.text);
  if (mixedScope.test(text)) return null;
  const supplied = normalize(input.quantity ?? "");
  const explicit = supplied.match(/^(\d+(?:\.\d+)?)\s*([\p{L}²³]*)$/u);
  const stated = [...text.matchAll(quantities)];
  const match = explicit ?? stated[0];
  if (!match || (supplied && !explicit)) return null;
  const unit = unitOf(match[2] || "adet") as OfferUnit;
  if (!OFFER_UNITS.includes(unit)) return null;
  const quantity = parseOfferQuantity(match[1].replace(".", ","), unit);
  if (!quantity || stated.some(m => unitOf(m[2]) === unit && Number(m[1]) !== quantity)) return null;
  const product = input.category === "printing" && input.product ? printProducts.get(input.product) : undefined;
  if (input.category === "printing" && !product) return null;
  const days = Number(input.delivery?.trim().match(/^(\d+)\s*gün$/iu)?.[1]) || null;
  const details = input.details.split("\n").filter(line => line.includes("·") &&
    !/^(Ürün|Miktar|Konum|Teslim yeri|Toplam bütçe|Bütçe|Teslim süresi|Üretim)\s*·/iu.test(line))
    .map(line => normalize(line.split("·").slice(1).join(" "))).filter(Boolean);
  const key = signature(text, quantity, unit);
  const known = [key, ...details].join(" ");
  // A category name or generic "çanta" alone cannot identify the goods.
  if (known.split(" ").filter(Boolean).length < 3 || !/\p{L}/u.test(key)) return null;
  if (product?.includes("canta") && (!/\d+ x \d+ x \d+ (cm|mm)\b/.test(known) ||
      !/\d+ g\b/.test(known) || !/(kuşe|kraft|karton|bez|pamuk)/u.test(known))) return null;
  const mode = input.answers.find(a => a.question === "Üretim")?.answer;
  const partner = mode === "Kendi bünyesinde üretsin" ? false : mode === "İş ortağı olabilir" ? true : null;
  return { key, product, city: input.city, partner, quantity, unit, days, details };
}

// Preserve technical tokens, dimensions in order, brand/model, finish, condition
// and exclusions. Only remove filler and the independently validated quantity.
function signature(text: string, quantity: number, unit: OfferUnit) {
  return text.replace(quantities, (all, n, u) =>
    Number(n) === quantity && unitOf(u) === unit ? " " : all)
    .replace(/(^|\s)(?:arıyorum|istiyorum|bastırmak|yaptırmak|almak|satın|lütfen|lazım|ihtiyacım var)(?=\s|$)/gu, " ")
    .replace(/\s+/gu, " ").trim();
}

const projection = {
  requestId: true, buyerUserId: true, agreedPrice: true, currency: true, completedAt: true,
  request: { select: {
    rawInput: true, professionalDescription: true, discoveryProjection: true,
    createdById: true, companyId: true, budgetMax: true, budgetMin: true,
    priceObservations: { where: { sourceType: "TALEPO_REQUEST" }, select: { price: true, currency: true }, take: 2 },
  } },
  offer: { select: {
    requestId: true, submittedById: true, companyId: true, amount: true, currency: true, deliveryDays: true,
    submittedAt: true, acceptedAt: true,
    priceObservations: {
      where: { sourceType: { in: ["TALEPO_OFFER", "TALEPO_ACCEPTED_OFFER"] } },
      select: { requestId: true, sourceType: true, price: true, currency: true, metadata: true }, take: 3,
    },
    negotiations: {
      where: { status: { in: ["PENDING", "ACCEPTED"] } },
      select: { status: true, requestId: true, amount: true, currency: true, respondedAt: true }, take: 2,
    },
  } },
} satisfies Prisma.DealOutcomeSelect;
type RecordRow = Prisma.DealOutcomeGetPayload<{ select: typeof projection }>;
type Criteria = NonNullable<ReturnType<typeof criteria>>;

function comparable(row: RecordRow, spec: Criteria) {
  const { request, offer, requestId } = row;
  if (row.buyerUserId !== request.createdById || row.buyerUserId === offer.submittedById ||
      requestId !== offer.requestId || !request.rawInput ||
      (request.companyId && request.companyId === offer.companyId)) return null;
  if (!offer.submittedAt || !offer.acceptedAt || !row.completedAt ||
      offer.submittedAt > offer.acceptedAt || offer.acceptedAt > row.completedAt) return null;
  const text = normalize(request.rawInput);
  if (signature(text, spec.quantity, spec.unit) !== spec.key) return null;
  const description = normalize(request.professionalDescription ?? "");
  // A single accepted total cannot tell us which of two alternatives won.
  if (mixedScope.test(description) || foreignCurrency.test(request.rawInput)) return null;
  if (spec.details.some(d => !(" " + description + " ").includes(" " + d + " "))) return null;
  if (spec.days && offer.deliveryDays !== spec.days) return null;
  if (spec.product) {
    const data = request.discoveryProjection;
    const job = parsePrintJob(data && typeof data === "object" && !Array.isArray(data) ? data.printingJob : null);
    if (!job || job.productId !== spec.product || job.quantity !== spec.quantity || job.unit !== spec.unit ||
        job.city !== spec.city || (spec.partner !== null && job.allowPartner !== spec.partner) ||
        (spec.days && spec.days !== job.days)) return null;
    const known = [text, ...spec.details].join(" ");
    if (job.operations.some(operation => !known.includes(normalize(operation)))) return null;
  }

  // No inference from counteroffer text. We compare the original all-in scope
  // with the recorded agreement, not an invoice or a claim of unchanged taxes.
  const first = Number(offer.amount), agreed = Number(row.agreedPrice);
  if (!(first > 0 && agreed > 0) || offer.currency !== "TRY" || row.currency !== "TRY" ||
      offer.priceObservations.length !== 2 || offer.priceObservations.some(o => o.requestId !== requestId || o.currency !== "TRY")) return null;
  const initial = offer.priceObservations.find(o => o.sourceType === "TALEPO_OFFER");
  const accepted = offer.priceObservations.find(o => o.sourceType === "TALEPO_ACCEPTED_OFFER");
  if (!initial || Number(initial.price) !== first || !accepted || Number(accepted.price) !== agreed) return null;
  const terms = readOfferCost({ amount: first, currency: offer.currency, priceObservations: [initial] })?.terms;
  if (!terms || terms.scope !== "FULL" || terms.vat !== "INCLUDED" || terms.shipping !== "INCLUDED" ||
      terms.quantity !== spec.quantity || terms.unit !== spec.unit) return null;
  const [counter] = offer.negotiations;
  if (offer.negotiations.length > 1 || (counter ?
    counter.status !== "ACCEPTED" || !counter.respondedAt || counter.respondedAt < offer.submittedAt ||
      counter.respondedAt > row.completedAt || counter.currency !== "TRY" || counter.requestId !== requestId || Number(counter.amount) !== agreed :
    first !== agreed)) return null;
  const [opening] = request.priceObservations;
  // Older observations may store a floor when no ceiling was provided.
  const ceiling = Number(request.budgetMax);
  const floor = Number(request.budgetMin ?? 0);
  const budget = request.priceObservations.length === 1 && opening.currency === "TRY" &&
    Number.isFinite(ceiling) && ceiling > 0 && floor >= 0 && floor <= ceiling &&
    Number(opening.price) === ceiling ? ceiling : null;
  return {
    requestId, buyer: request.companyId || request.createdById, seller: offer.companyId || offer.submittedById,
    first, agreed, budget, negotiated: Boolean(counter),
  };
}

type Trade = NonNullable<ReturnType<typeof comparable>>;
function diverse(rows: Trade[]) {
  if (rows.length < MIN) return false;
  return (["buyer", "seller"] as const).every(key => {
    const parties = new Map<string, number>();
    for (const row of rows) parties.set(row[key], (parties.get(row[key]) ?? 0) + 1);
    return parties.size >= 5 && Math.max(...parties.values()) <= rows.length / 4;
  });
}

function quantile(values: number[], p = 0.5) {
  const ordered = [...values].sort((a, b) => a - b);
  const index = (ordered.length - 1) * p;
  const lo = Math.floor(index);
  return ordered[lo] + (ordered[Math.ceil(index)] - ordered[lo]) * (index - lo);
}

/** Equal weighting per request. Return medians and the middle half, never extremes.
 * A subset doesn't inherit the parent cohort's anonymity threshold. */
export function summarizeHistory(records: Trade[]): HistorySummary | null {
  const byRequest = new Map<string, Trade>();
  for (const row of records) if (!byRequest.has(row.requestId)) byRequest.set(row.requestId, row);
  const rows = [...byRequest.values()];
  if (!diverse(rows)) return null;
  const budgets = rows.filter(t => t.budget !== null);
  const negotiated = rows.filter(t => t.negotiated);
  const amounts = rows.map(t => t.agreed);
  const difference = diverse(negotiated)
    ? quantile(negotiated.map(t => (t.first - t.agreed) / t.first * 100)) : null;
  return {
    count: rows.length, days: DAYS, negotiated: negotiated.length,
    first: Math.round(quantile(rows.map(t => t.first))),
    budget: diverse(budgets) ? Math.round(quantile(budgets.map(t => t.budget!))) : null,
    agreed: Math.round(quantile(amounts)),
    low: Math.round(quantile(amounts, .25)), high: Math.round(quantile(amounts, .75)),
    discount: difference === null ? null : Math.round(difference * 10) / 10,
  };
}

export function aggregateComparableRows(input: AdvisorInput, rows: RecordRow[]): HistorySummary | null {
  const spec = criteria(input);
  if (!spec) return null;
  return summarizeHistory(rows.flatMap(row => comparable(row, spec) ?? []));
}

export async function comparableHistory(userId: string, input: AdvisorInput): Promise<HistorySummary | null> {
  const spec = criteria(input);
  if (!userId || !spec) return null;
  const { prisma } = await import("@/lib/prisma");
  const now = new Date();
  const period = { gte: new Date(now.getTime() - DAYS * 86400000), lte: now };
  const rows = await prisma.dealOutcome.findMany({
    where: {
      ...BILATERAL_COMPLETED_WHERE,
      completedAt: period,
      buyerUserId: { not: userId }, agreedPrice: { gt: 0 }, currency: "TRY",
      request: {
        category: { slug: input.category, isActive: true }, status: "COMPLETED",
        city: input.city, district: input.district || undefined, currency: "TRY",
        deletedAt: null, isModerationHidden: false, isUrgent: false, rawInput: { not: null },
        ...(spec.product ? {
          discoveryProjection: { path: ["printingJob", "productId"], equals: spec.product },
        } : {}),
        changes: { none: { field: { not: "status" } } },
      },
      offer: {
        isModerationHidden: false, status: "ACCEPTED", currency: "TRY",
        submittedById: { not: userId }, amount: { gt: 0 }, acceptedAt: period, submittedAt: period,
      },
    },
    select: projection, take: MAX_CANDIDATES,
    orderBy: [{ completedAt: "desc" }, { id: "desc" }],
  });
  return aggregateComparableRows(input, rows);
}
