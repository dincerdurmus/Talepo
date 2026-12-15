import type { Prisma } from "@/generated/prisma/client";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { getDealReviewWindowCutoff } from "@/lib/offer/deal-review";
import {
  FULFILMENT_QUESTIONS,
  HISTORY_WINDOW_DAYS,
  MIN_HISTORY_BUYERS,
  type FulfilmentAnswers,
  type ProviderHistory,
} from "@/lib/offer/provider-trust";

const SCOPE = "deal.review.fulfilment.v1";
const PREFIX = "review-feedback-";

// One immutable receipt per buyer review. Only server-generated values may be stored.
// v1 positions are fixed independently of the display order. "-" is an abstention.
export function reviewFeedbackCode(side: "BUYER" | "PROVIDER", value: unknown) {
  if (value == null) return null;
  if (side !== "BUYER") {
    throw new DomainError({
      code: DomainErrorCode.FORBIDDEN,
      userMessage: "Teslimat, fiyat ve sorun çözümünü yalnızca alıcı değerlendirebilir.",
    });
  }
  if (typeof value !== "object" || Array.isArray(value) ||
      Object.entries(value).some(([name, answer]) =>
        typeof answer !== "boolean" || !FULFILMENT_QUESTIONS.some(({ key }) => name === key))) {
    throw new DomainError({
      code: DomainErrorCode.VALIDATION_FAILED,
      userMessage: "Yanıtlamak istediğiniz sorular için Evet veya Hayır seçin.",
    });
  }
  const { onTime, agreedPrice, resolved } = value as FulfilmentAnswers;
  const code = [onTime, agreedPrice, resolved]
    .map(answer => answer === true ? "Y" : answer === false ? "N" : "-").join("");
  return code === "---" ? null : code;
}

export function reviewFeedbackReceipt(userId: string, reviewId: string, code: string) {
  return {
    id: PREFIX + reviewId,
    userId,
    scope: SCOPE,
    key: code + ":" + reviewId,
    resourceId: reviewId,
  };
}

type Aggregate = {
  company: boolean;
  provider: string;
  buyers: number;
  repeatBuyers: number;
  onTimeYes: number;
  onTimeTotal: number;
  priceYes: number;
  priceTotal: number;
  resolvedYes: number;
  resolvedTotal: number;
};

function share(yes: number, total: number) {
  return total >= MIN_HISTORY_BUYERS ? { yes, total } : null;
}

// Callers supply only providers from visible offers or authorized profiles. Repeat business
// is independent of review participation. Each question counts the buyer's latest
// revealed answer only, never an unreviewed job or time between confirmations.
export async function providerHistories(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  personalIds: string[],
  companyIds: string[],
  now = new Date(),
) {
  if (!personalIds.length && !companyIds.length) return [];
  const since = new Date(now.getTime() - HISTORY_WINDOW_DAYS * 86_400_000);
  const cutoff = getDealReviewWindowCutoff(now);
  const rows = await db.$queryRaw<Aggregate[]>`
    WITH jobs AS (
      SELECT o."companyId" IS NOT NULL AS company,
             COALESCE(o."companyId", o."submittedById") AS provider,
             d."buyerUserId" AS buyer, d."requestId", b."createdAt" AS answered_at, d.id,
             substr(f.key, 1, 1) AS on_time, substr(f.key, 2, 1) AS price,
             substr(f.key, 3, 1) AS resolved
      FROM "Offer" o
      JOIN "DealOutcome" d ON d."offerId" = o.id AND d."requestId" = o."requestId"
        AND d."companyId" IS NOT DISTINCT FROM o."companyId"
      JOIN "Request" r ON r.id = d."requestId" AND r."createdById" = d."buyerUserId"
      JOIN "User" u ON u.id = d."buyerUserId" AND u.status = 'ACTIVE' AND u."deletedAt" IS NULL
      LEFT JOIN "DealReview" b ON b."dealOutcomeId" = d.id AND b."reviewerSide" = 'BUYER'
        AND b."reviewerUserId" = d."buyerUserId" AND b."offerId" = o.id AND b."requestId" = r.id
        AND ((b."targetType" = 'COMPANY' AND b."targetCompanyId" = o."companyId")
          OR (o."companyId" IS NULL AND b."targetType" = 'USER' AND b."targetUserId" = o."submittedById"))
        AND (d."completedAt" <= ${cutoff} OR EXISTS (
          SELECT 1 FROM "DealReview" p WHERE p."dealOutcomeId" = d.id AND p."reviewerSide" = 'PROVIDER'
        ))
      LEFT JOIN "IdempotencyRecord" f ON f.id = ${PREFIX} || b.id AND f.scope = ${SCOPE}
        AND f."resourceId" = b.id AND f."userId" = b."reviewerUserId"
        AND left(f.key, 3) ~ '^[YN-]{3}$' AND substr(f.key, 4) = ':' || b.id
      WHERE (o."companyId" = ANY(${companyIds}::text[])
            OR (o."companyId" IS NULL AND o."submittedById" = ANY(${personalIds}::text[])))
        AND o.status = 'ACCEPTED' AND NOT o."isModerationHidden"
        AND r."deletedAt" IS NULL AND NOT r."isModerationHidden"
        AND o."submittedById" <> d."buyerUserId"
        AND (o."companyId" IS NULL OR r."companyId" IS DISTINCT FROM o."companyId")
        AND d.status = 'COMPLETED' AND d."confirmationLevel" = 'BOTH_CONFIRMED'
        AND d."buyerConfirmedAt" IS NOT NULL AND d."supplierConfirmedAt" IS NOT NULL
        AND d."completedAt" BETWEEN ${since} AND ${now}
    ), per_buyer AS (
      SELECT company, provider, buyer, count(DISTINCT "requestId") > 1 AS is_repeat,
        (array_agg(on_time ORDER BY answered_at DESC, id DESC) FILTER (WHERE on_time IN ('Y','N')))[1] AS on_time,
        (array_agg(price ORDER BY answered_at DESC, id DESC) FILTER (WHERE price IN ('Y','N')))[1] AS price,
        (array_agg(resolved ORDER BY answered_at DESC, id DESC) FILTER (WHERE resolved IN ('Y','N')))[1] AS resolved
      FROM jobs GROUP BY company, provider, buyer
    )
    SELECT company, provider, count(*)::int AS buyers,
      count(*) FILTER (WHERE is_repeat)::int AS "repeatBuyers",
      count(*) FILTER (WHERE on_time = 'Y')::int AS "onTimeYes", count(on_time)::int AS "onTimeTotal",
      count(*) FILTER (WHERE price = 'Y')::int AS "priceYes", count(price)::int AS "priceTotal",
      count(*) FILTER (WHERE resolved = 'Y')::int AS "resolvedYes", count(resolved)::int AS "resolvedTotal"
    FROM per_buyer GROUP BY company, provider HAVING count(*) >= ${MIN_HISTORY_BUYERS}
  `;
  return rows.map(row => ({
    company: row.company,
    provider: row.provider,
    history: {
      repeat: { yes: row.repeatBuyers, total: row.buyers },
      onTime: share(row.onTimeYes, row.onTimeTotal),
      agreedPrice: share(row.priceYes, row.priceTotal),
      resolved: share(row.resolvedYes, row.resolvedTotal),
    } satisfies ProviderHistory,
  }));
}
