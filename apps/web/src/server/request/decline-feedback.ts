import { Prisma } from "@/generated/prisma/client";
import { buildSupplierVisibilityFilter } from "@/lib/membership/assert-entitlement";
import { canMutateCompanyWorkspace, COMPANY_STORED_WRITE_ROLES } from "@/lib/membership/company-permissions";
import type { EntitlementContext } from "@/lib/membership/types";
import { isDeclineReason, type DeclineReason } from "@/lib/request/decline-reasons";
import { publicRequestWhere } from "./public-visibility";

type DB = Prisma.TransactionClient;
const SCOPE = "request.decline";

// One current answer per company and match. A fresh match starts with no answer.
// No free text, author identity or supplier name is returned to buyers.
async function eligibleMatch(db: DB, userId: string, requestId: string, ctx: EntitlementContext) {
  if (userId !== ctx.userId || ctx.subject.type !== "company" ||
      !canMutateCompanyWorkspace(ctx.companyRole)) return null;
  const companyId = ctx.subject.id;
  const now = new Date();
  return db.requestMatch.findFirst({
    where: {
      companyId, requestId,
      company: {
        status: "ACTIVE", deletedAt: null,
        members: { some: { userId, status: "ACTIVE", role: { in: [...COMPANY_STORED_WRITE_ROLES] },
          user: { status: "ACTIVE", deletedAt: null } } },
      },
      request: {
        AND: [publicRequestWhere(now), buildSupplierVisibilityFilter(ctx, now),
          { OR: [{ companyId: null }, { companyId: { not: companyId } }] }],
        createdById: { not: userId }, cancelledAt: null, completedAt: null,
        publishedAt: { lte: now },
        offers: { none: { companyId, status: { not: "DRAFT" } } },
      },
    },
    select: { id: true, request: { select: { publishedAt: true } } },
  });
}

export async function getCompanyDecline(
  db: DB, userId: string, requestId: string, ctx: EntitlementContext,
) {
  const match = await eligibleMatch(db, userId, requestId, ctx);
  if (!match) return null;
  const stored = await db.idempotencyRecord.findFirst({
    where: { id: "decline-" + match.id, scope: SCOPE, resourceId: requestId,
      createdAt: { gte: match.request.publishedAt! } },
    select: { key: true },
  });
  const reason = stored?.key.split(":")[0];
  return { matchId: match.id, reason: isDeclineReason(reason) ? reason : null };
}

// The caller supplies a transaction. Lock the shared match before reading so a
// stale tab cannot erase or replace another member's more recent choice.
export async function setCompanyDecline(
  tx: DB, userId: string, requestId: string, ctx: EntitlementContext,
  reason: DeclineReason | null, previous: DeclineReason | null,
) {
  if (ctx.subject.type !== "company" || userId !== ctx.userId || !canMutateCompanyWorkspace(ctx.companyRole) ||
      (reason !== null && !isDeclineReason(reason)) || (previous !== null && !isDeclineReason(previous))) return "denied";
  await tx.$queryRaw`SELECT id FROM "RequestMatch"
    WHERE "requestId" = ${requestId} AND "companyId" = ${ctx.subject.id} FOR UPDATE`;
  const current = await getCompanyDecline(tx, userId, requestId, ctx);
  if (!current) return "denied";
  if (current.reason === reason) return "ok";
  if (current.reason !== previous) return "stale";

  const id = "decline-" + current.matchId;
  if (reason === null) {
    await tx.idempotencyRecord.deleteMany({ where: { id, scope: SCOPE, resourceId: requestId } });
  } else {
    const data = { userId, scope: SCOPE, key: reason + ":" + current.matchId, resourceId: requestId };
    await tx.idempotencyRecord.upsert({
      where: { id }, create: { id, ...data }, update: { ...data, createdAt: new Date() },
    });
  }
  return "ok";
}

// An active company response also suppresses an urgent redistribution.
export async function declinedMatchIds(
  db: DB, requestId: string, publishedAt: Date | null, matchIds: string[],
) {
  if (!matchIds.length) return new Set<string>();
  const rows = await db.idempotencyRecord.findMany({
    where: { id: { in: matchIds.map(id => "decline-" + id) }, scope: SCOPE, resourceId: requestId,
      ...(publishedAt ? { createdAt: { gte: publishedAt } } : {}) },
    select: { id: true },
  });
  return new Set(rows.map(row => row.id.slice("decline-".length)));
}

export async function getDeclineCounts(db: DB, requestIds: string[]) {
  const counts = new Map<string, Partial<Record<DeclineReason, number>>>();
  if (!requestIds.length) return counts;
  // Suppress stale votes after rematching, a sent offer, republishing, loss of
  // membership, or closure. Only grouped counts leave this query.
  const rows = await db.$queryRaw<{ requestId: string; reason: string; total: number }[]>`
    SELECT m."requestId", split_part(d.key, ':', 1) AS reason, count(*)::int AS total
    FROM "RequestMatch" m
    JOIN "IdempotencyRecord" d ON d.id = 'decline-' || m.id AND d.scope = ${SCOPE}
      AND d."resourceId" = m."requestId"
    JOIN "Request" r ON r.id = m."requestId" AND r."createdById" <> d."userId"
      AND r."companyId" IS DISTINCT FROM m."companyId"
    JOIN "Category" cat ON cat.id = r."categoryId" AND cat."isActive"
    JOIN "Company" c ON c.id = m."companyId" AND c.status = 'ACTIVE' AND c."deletedAt" IS NULL
    JOIN "CompanyMember" cm ON cm."companyId" = c.id AND cm."userId" = d."userId"
      AND cm.status = 'ACTIVE' AND cm.role::text IN (${Prisma.join([...COMPANY_STORED_WRITE_ROLES])})
    JOIN "User" u ON u.id = d."userId" AND u.status = 'ACTIVE' AND u."deletedAt" IS NULL
    WHERE m."requestId" IN (${Prisma.join([...new Set(requestIds)])})
      AND r.status IN ('PUBLISHED', 'RECEIVING_OFFERS') AND r."deletedAt" IS NULL
      AND NOT r."isModerationHidden" AND r."categoryPausedAt" IS NULL
      AND r."cancelledAt" IS NULL AND r."completedAt" IS NULL
      AND r."publishedAt" <= d."createdAt" AND r."publishedAt" <= timezone('UTC', now())
      AND coalesce(r."expiresAt", r."publishedAt" + interval '1 month') > timezone('UTC', now())
      AND NOT EXISTS (SELECT 1 FROM "RequestChange" ch WHERE ch."requestId" = r.id
        AND ch.field = 'category' AND ch."createdAt" > d."createdAt")
      AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."requestId" = m."requestId"
        AND o."companyId" = m."companyId" AND o.status <> 'DRAFT')
    GROUP BY 1, 2`;
  for (const { requestId, reason, total } of rows) {
    if (isDeclineReason(reason)) counts.set(requestId, { ...counts.get(requestId), [reason]: total });
  }
  return counts;
}
