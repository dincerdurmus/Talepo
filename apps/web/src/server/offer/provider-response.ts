import type { Prisma } from "@/generated/prisma/client";
import { MIN_REPLY_BUYERS, REPLY_WINDOW_DAYS, sellerReplyBand } from "@/lib/offer/provider-trust";

/** Called only with provider IDs from the authenticated buyer's visible offers.
 * A company is a separate actor from the individual submitting its offers.
 * No message content, raw commercial data or buyer identifiers leave Postgres.
 */
export async function providerResponseBands(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  personalIds: string[],
  companyIds: string[],
  now = new Date(),
) {
  if (!personalIds.length && !companyIds.length) return [];
  const since = new Date(now.getTime() - REPLY_WINDOW_DAYS * 86_400_000);
  const rows = await db.$queryRaw<{
    company: boolean;
    provider: string;
    seconds: number | null;
  }[]>`
    WITH replies AS (
      SELECT o."companyId" IS NOT NULL AS company,
             COALESCE(o."companyId", o."submittedById") AS provider,
             n."proposedByUserId" AS buyer,
             n."createdAt" AS sent, n.id,
             EXTRACT(EPOCH FROM (n."respondedAt" - n."createdAt"))::float8 AS delay
      FROM "Offer" o
      JOIN "Request" r ON r.id = o."requestId"
      JOIN "OfferNegotiation" n ON n."offerId" = o.id AND n."requestId" = r.id
      WHERE (o."companyId" = ANY(${companyIds}::text[])
            OR (o."companyId" IS NULL AND o."submittedById" = ANY(${personalIds}::text[])))
        AND NOT o."isModerationHidden" AND o.status <> 'DRAFT'
        AND NOT r."isModerationHidden" AND r."deletedAt" IS NULL
        AND n."proposedBySide" = 'BUYER' AND n."proposedByUserId" = r."createdById"
        AND n."proposedByUserId" <> o."submittedById"
        AND n.status IN ('ACCEPTED', 'REJECTED', 'SUPERSEDED')
        AND n."createdAt" >= ${since} AND n."respondedAt" <= ${now}
        AND n."respondedAt" >= n."createdAt"
    ), per_buyer AS (
      SELECT DISTINCT ON (company, provider, buyer) company, provider, delay
      FROM replies ORDER BY company, provider, buyer, sent DESC, id DESC
    )
    SELECT company, provider, percentile_cont(0.5) WITHIN GROUP (ORDER BY delay) AS seconds
    FROM per_buyer GROUP BY company, provider HAVING COUNT(*) >= ${MIN_REPLY_BUYERS}
  `;
  return rows.map(({ company, provider, seconds }) => ({
    company, provider, replyBand: sellerReplyBand(seconds),
  }));
}
