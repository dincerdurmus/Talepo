import { Prisma, type RequestStatus } from "@/generated/prisma/client";
import { TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { publicRequestWhere } from "@/server/request/public-visibility";
import type { OfferGroup, OfferPerformance, OfferQueue, OfferQueueResponse } from "@/lib/admin-offer-performance";

type DB = Prisma.TransactionClient;
export type RequestFilters = { city: string; requestStatus: RequestStatus | null };

// A request can carry "İstanbul / Şişli, Fatih" or arbitrary free text.
// Groups and non-sensitive lists must only expose recognized province names.
const provinceKey = (text: string) => text.trim().toLocaleLowerCase("tr-TR")
  .replaceAll("ı", "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const provinces = new Map(TURKEY_IL_NAMES.map(name => [provinceKey(name), name]));
const provinceLookup = JSON.stringify(Object.fromEntries(provinces));

function cityFilters(city: string) {
  if (!city) return [];
  const canonical = provinces.get(provinceKey(city));
  const variants = canonical ? [canonical, provinceKey(city), city] : [city];
  return [...new Set(variants)].map(value => value.replace(/[\\%_]/g, "\\$&"));
}

export function healthFilter(filters: RequestFilters): Prisma.RequestWhereInput {
  const cities = cityFilters(filters.city);
  return {
    deletedAt: null,
    ...(cities.length ? { OR: cities.flatMap(value => [
      { city: { equals: value, mode: "insensitive" as const } },
      { city: { startsWith: value + " /", mode: "insensitive" as const } },
    ]) } : {}),
    ...(filters.requestStatus ? { status: filters.requestStatus } : {}),
  };
}

// Same predicates for the grouped Postgres queries. All values are bound parameters.
function sqlScope(filters: RequestFilters) {
  const cities = cityFilters(filters.city).map(value =>
    Prisma.sql`r.city ILIKE ${value} OR r.city ILIKE ${value + " /%"}`);
  return Prisma.sql`r."deletedAt" IS NULL
    ${cities.length ? Prisma.sql`AND (${Prisma.join(cities, " OR ")})` : Prisma.empty}
    ${filters.requestStatus ? Prisma.sql`AND r.status = ${filters.requestStatus}::"RequestStatus"` : Prisma.empty}`;
}

// Count offers the seller actually sent, even if later rejected or withdrawn.
// Drafts, hidden offers and rows lacking a submission event cannot establish delivery.
export const sentOffer = {
  status: { not: "DRAFT" }, isModerationHidden: false, submittedAt: { not: null },
} satisfies Prisma.OfferWhereInput;
const sentSql = Prisma.sql`o.status <> 'DRAFT' AND NOT o."isModerationHidden" AND o."submittedAt" IS NOT NULL`;

export function percent(part: number, total: number) {
  return total ? Math.round(part * 1000 / total) / 10 : 0;
}

// Attribute acceptance to the submission cohort, not the date the buyer decided.
export async function offerVolume(db: DB, from: Date, to: Date, filters: RequestFilters) {
  const [row] = await db.$queryRaw<{ offers: number; accepted: number; activeSellers: number }[]>`
    SELECT count(*)::int AS offers,
      count(*) FILTER (WHERE o."acceptedAt" IS NOT NULL)::int AS accepted,
      count(DISTINCT o."submittedById")::int AS "activeSellers"
    FROM "Offer" o JOIN "Request" r ON r.id = o."requestId"
    WHERE ${sqlScope(filters)} AND ${sentSql} AND o."submittedAt" BETWEEN ${from} AND ${to}`;
  return { ...row, acceptanceRate: percent(row.accepted, row.offers) };
}

type GroupRow = OfferGroup & Pick<OfferPerformance, "threeSellers" | "confirmedDeals" | "buyers" | "repeatBuyers"> & { kind: "category" | "city" | "total"; categoryId: string | null };

// Each request contributes just once to coverage and to the median, regardless
// of seller count. Ignore invalid time sequences rather than inventing a zero.
export async function requestPerformance(db: DB, from: Date, to: Date, filters: RequestFilters) {
  const rows = await db.$queryRaw<GroupRow[]>`
    WITH cohort AS (
      SELECT r.id, r."categoryId", c.name AS category, r."createdById" AS buyer,
        count(*) OVER (PARTITION BY r."createdById") AS requests_by_buyer,
        count(DISTINCT coalesce('c:' || o."companyId", 'u:' || o."submittedById")) AS sellers,
        bool_or(d.id IS NOT NULL) AS confirmed,
        coalesce(${provinceLookup}::jsonb ->> lower(translate(trim(split_part(r.city, '/', 1)),
          'İIÇÖŞÜĞıçöşüğ', 'iicosugicosug')), 'Diğer / belirtilmedi') AS city,
        count(o.id)::int AS offers,
        extract(epoch FROM (min(o."submittedAt") FILTER (WHERE o."submittedAt" >= r."publishedAt")
          - r."publishedAt")) / 60.0 AS minutes
      FROM "Request" r JOIN "Category" c ON c.id = r."categoryId"
      LEFT JOIN "Offer" o ON o."requestId" = r.id AND ${sentSql}
      LEFT JOIN "DealOutcome" d ON d."offerId" = o.id AND d."requestId" = r.id
        AND d."buyerUserId" = r."createdById" AND d.status = 'COMPLETED'
        AND d."confirmationLevel" = 'BOTH_CONFIRMED' AND d."completedAt" IS NOT NULL
        AND d."buyerConfirmedAt" IS NOT NULL AND d."supplierConfirmedAt" IS NOT NULL
      WHERE ${sqlScope(filters)} AND r."publishedAt" BETWEEN ${from} AND ${to}
      GROUP BY r.id, c.name
    ), grouped AS (
      SELECT CASE WHEN grouping("categoryId") = 0 THEN 'category'
                  WHEN grouping(city) = 0 THEN 'city' ELSE 'total' END AS kind,
        "categoryId", coalesce(category, city, '') AS label, count(*)::int AS published,
        count(*) FILTER (WHERE offers > 0)::int AS covered, coalesce(sum(offers), 0)::int AS offers,
        count(*) FILTER (WHERE sellers >= 3)::int AS "threeSellers",
        count(*) FILTER (WHERE confirmed)::int AS "confirmedDeals",
        count(DISTINCT buyer)::int AS buyers,
        count(DISTINCT buyer) FILTER (WHERE requests_by_buyer >= 2)::int AS "repeatBuyers",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes::float8) AS "medianFirstOfferMinutes"
      FROM cohort GROUP BY GROUPING SETS ((), ("categoryId", category), (city))
    )
    SELECT kind, "categoryId", label, published, covered, offers, "medianFirstOfferMinutes",
      "threeSellers", "confirmedDeals", buyers, "repeatBuyers"
    FROM (SELECT *, row_number() OVER (PARTITION BY kind ORDER BY published DESC, label, "categoryId") AS position FROM grouped) ranked
    WHERE position <= 10 ORDER BY kind, position`;
  const total = rows.find(row => row.kind === "total")!;
  const categories = rows.filter(row => row.kind === "category");
  const summary = ({ label, published, covered, offers, medianFirstOfferMinutes }: GroupRow): OfferGroup =>
    ({ label, published, covered, offers, medianFirstOfferMinutes });
  const performance: OfferPerformance = {
    threeSellers: total.threeSellers, confirmedDeals: total.confirmedDeals,
    buyers: total.buyers, repeatBuyers: total.repeatBuyers,
    covered: total.covered, medianFirstOfferMinutes: total.medianFirstOfferMinutes,
    byCategory: categories.map(summary), byCity: rows.filter(row => row.kind === "city").map(summary),
  };
  return {
    published: total.published, performance,
    categoryGaps: categories.map(row => ({
      categoryId: row.categoryId!, categoryName: row.label, requests: row.published, offers: row.offers,
      gap: row.published - row.covered,
    })).sort((a, b) => b.gap - a.gap).slice(0, 8),
  };
}

export function queueScope(
  queue: OfferQueue, from: Date, to: Date,
  filters: RequestFilters = { city: "", requestStatus: null }, now: Date = new Date(),
): Prisma.RequestWhereInput {
  const scope = healthFilter(filters);
  if (queue === "all") return { ...scope, publishedAt: { gte: from, lte: to } };
  const age = queue === "noOffer" ? 86_400_000 : 10 * 60_000;
  return {
    AND: [scope, publicRequestWhere(now)],
    publishedAt: { gte: from, lte: new Date(Math.min(to.getTime(), now.getTime() - age)) },
    ...(queue === "noOffer" ? { offers: { none: sentOffer } } : { matches: { none: {} } }),
  };
}

export async function overviewQueues(db: DB, now: Date) {
  const from = new Date(now.getTime() - 30 * 86_400_000 + 1);
  const noOffer = await db.request.count({ where: queueScope("noOffer", from, now, undefined, now) });
  const zeroReach = await db.request.count({ where: queueScope("zeroReach", from, now, undefined, now) });
  return { noOffer, zeroReach };
}

export async function offerQueue(
  db: DB, where: Prisma.RequestWhereInput, queue: OfferQueue, page: number, sensitive: boolean,
): Promise<OfferQueueResponse> {
  const pageSize = 10;
  const total = await db.request.count({ where });
  const requests = await db.request.findMany({
    where, take: pageSize, skip: (page - 1) * pageSize,
    orderBy: [{ publishedAt: queue === "all" ? "desc" : "asc" }, { id: "asc" }],
    select: {
      id: true, requestNumber: true, title: sensitive, city: true, publishedAt: true, viewCount: true,
      category: { select: { name: true } },
      _count: { select: { matches: true } },
    },
  });
  type Reply = { id: string; minutes: number | null; offers: number; offeringCompanies: number; individualOffers: number };
  const replies = requests.length ? await db.$queryRaw<Reply[]>`
    SELECT r.id, count(*)::int AS offers, count(DISTINCT o."companyId")::int AS "offeringCompanies",
      count(*) FILTER (WHERE o."companyId" IS NULL)::int AS "individualOffers",
      (extract(epoch FROM (min(o."submittedAt") FILTER (WHERE o."submittedAt" >= r."publishedAt")
        - r."publishedAt")) / 60.0)::float8 AS minutes
    FROM "Request" r JOIN "Offer" o ON o."requestId" = r.id AND ${sentSql}
    WHERE r.id IN (${Prisma.join(requests.map(row => row.id))})
    GROUP BY r.id` : [];
  const byRequest = new Map(replies.map(row => [row.id, row]));
  const items = requests.map(row => {
    const matchedCompanies = row._count.matches;
    const reply = byRequest.get(row.id);
    const offers = reply?.offers ?? 0;
    // A match is not a confirmed view. A legacy zero counter does not prove nobody visited.
    const views = row.viewCount > 0 ? row.viewCount : null;
    const reason = !matchedCompanies
      ? (offers ? "Firma eşleşmesi olmadan teklif geldi." : "Eşleşen firma kaydı yok. Kategoriyi ve şehir bilgisini kontrol edin.")
      : offers ? "Talep teklif aldı."
        : views ? "Görüntüleme kaydı var. Henüz teklif yok."
          : "Firma eşleşmesi var. Henüz teklif yok.";
    return {
      id: row.id, requestNumber: row.requestNumber, title: sensitive ? row.title : null,
      categoryName: row.category.name, city: provinces.get(provinceKey(row.city?.split("/")[0] ?? "")) ?? null,
      publishedAt: row.publishedAt!.toISOString(),
      matchedCompanies, views, offers, firstOfferMinutes: reply?.minutes ?? null, reason,
      offeringCompanies: reply?.offeringCompanies ?? 0, individualOffers: reply?.individualOffers ?? 0,
    };
  });
  return { ok: true, queue, page, pageSize, total, items };
}

// Bound the trend payload even during a busy period. Accepted offers are counted
// in the same bucket as their submissions, just like the headline percentage.
export async function healthTrend(db: DB, from: Date, to: Date, filters: RequestFilters) {
  const day = 86_400_000;
  const length = to.getTime() - from.getTime() + 1;
  const step = length > 90 * day ? 7 * day : day;
  const metric = {
    newUsers: 0, companyRegistrations: 0, companyClosures: 0,
    published: 0, offers: 0, accepted: 0, failedBilling: 0,
  };
  const points = Array.from({ length: Math.ceil(length / step) }, (_, i) => ({
    date: new Date(from.getTime() + i * step).toISOString(), ...metric,
  }));
  const rows = await db.$queryRaw<{ bucket: number; name: keyof typeof metric; total: number }[]>`
    WITH events AS (
      SELECT "createdAt" AS ts, 'newUsers' AS name FROM "User"
        WHERE "deletedAt" IS NULL AND "createdAt" BETWEEN ${from} AND ${to}
      UNION ALL SELECT "createdAt", 'companyRegistrations' FROM "Company"
        WHERE "deletedAt" IS NULL AND "createdAt" BETWEEN ${from} AND ${to}
      UNION ALL SELECT "deletedAt", 'companyClosures' FROM "Company" WHERE "deletedAt" BETWEEN ${from} AND ${to}
      UNION ALL SELECT r."publishedAt", 'published' FROM "Request" r
        WHERE ${sqlScope(filters)} AND r."publishedAt" BETWEEN ${from} AND ${to}
      UNION ALL SELECT o."submittedAt", event.name FROM "Offer" o JOIN "Request" r ON r.id = o."requestId"
        CROSS JOIN LATERAL (VALUES ('offers'), (CASE WHEN o."acceptedAt" IS NOT NULL THEN 'accepted' END)) AS event(name)
        WHERE ${sqlScope(filters)} AND ${sentSql} AND o."submittedAt" BETWEEN ${from} AND ${to} AND event.name IS NOT NULL
      UNION ALL SELECT "createdAt", 'failedBilling' FROM "BillingEvent"
        WHERE status = 'FAILED' AND "createdAt" BETWEEN ${from} AND ${to}
    )
    SELECT floor(extract(epoch FROM (ts - ${from}::timestamp)) * 1000 / ${step})::int AS bucket,
      name, count(*)::int AS total FROM events GROUP BY 1, 2`;
  for (const row of rows) points[row.bucket][row.name] = row.total;
  return points;
}
