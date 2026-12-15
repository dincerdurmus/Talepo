import type { Prisma } from "@/generated/prisma/client";

import type { EntitlementSubject } from "./types";

type Tx = Prisma.TransactionClient;
const BONUS_SCOPE = "offer.bonus.used";

// Count the included allowance exactly once. A seller's elapsed deadline still
// uses it, but buyer changes invalidate quotes before their original deadline.
// The debit marker also keeps paid submissions out of the free allowance when
// a *different* (included) offer is subsequently invalidated.
export async function countBillableOffers(db: Pick<Tx, "$queryRaw">, subject: EntitlementSubject, monthStart: Date) {
  const companyId = subject.type === "company" ? subject.id : null;
  const [row] = await db.$queryRaw<Array<{ used: number }>>`
    SELECT COUNT(*)::int AS used
    FROM "Offer" o
    WHERE (o."companyId" = ${companyId}
      OR (${companyId}::text IS NULL AND o."companyId" IS NULL AND o."submittedById" = ${subject.id}))
      AND o."submittedAt" >= ${monthStart}
      AND o.status NOT IN ('DRAFT', 'WITHDRAWN')
      AND (o.status <> 'EXPIRED' OR o."expiredAt" IS NULL OR o."expiredAt" >= o."validUntil")
      AND NOT EXISTS (
        SELECT 1 FROM "IdempotencyRecord" d
        WHERE d."userId" = o."submittedById" AND d.scope = ${BONUS_SCOPE}
          AND d.key = o.id AND d."resourceId" = ${subject.id}
      )
  `;
  return row.used;
}

// Record only an actual debit, in the same transaction as the new offer.
export async function trackOfferBonus(tx: Tx, offerId: string, userId: string, companyId: string | null) {
  await tx.idempotencyRecord.create({
    data: { userId, scope: BONUS_SCOPE, key: offerId, resourceId: companyId ?? userId },
  });
}

type Invalidated = { id: string; submittedById: string; companyId: string | null };

export async function restoreInvalidatedOfferBonuses(tx: Tx, offers: readonly Invalidated[]) {
  if (!offers.length) return;
  const byId = new Map(offers.map((offer) => [offer.id, offer]));
  const debits = await tx.idempotencyRecord.findMany({
    where: { scope: BONUS_SCOPE, key: { in: [...byId.keys()] } },
    select: { id: true, key: true, userId: true, resourceId: true },
    orderBy: { resourceId: "asc" },
  });
  for (const debit of debits) {
    const offer = byId.get(debit.key);
    if (!offer || offer.submittedById !== debit.userId ||
        (offer.companyId ?? offer.submittedById) !== debit.resourceId) continue;
    const restored = await tx.idempotencyRecord.deleteMany({ where: { id: debit.id, scope: BONUS_SCOPE } });
    if (!restored.count) continue;
    const data = { bonusOfferCredits: { increment: 1 } };
    if (offer.companyId) {
      await tx.company.update({ where: { id: offer.companyId }, data });
    } else {
      await tx.user.update({ where: { id: offer.submittedById }, data });
    }
  }
}
