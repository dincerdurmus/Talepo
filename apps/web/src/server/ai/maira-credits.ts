import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveEffectivePlanTier, resolveStoredPlanTier } from "@/lib/membership/plan-tier-utils";
import { MAIRA_COSTS, MAIRA_MONTHLY_CREDITS, MAIRA_PACKS, MAIRA_TRIALS, type MairaAction } from "@/lib/maira/credits";
import { istanbulMonthStart } from "./ai-quota-core";

export class MairaCreditError extends Error {}

// Store the actual allocation at reservation time. A price change never reprices
// old calls. No prompts or customer data in feature. Ignore abandoned holds after
// ten minutes (longest handler 300s), including after a worker restart.
async function snapshot(tx: Prisma.TransactionClient, userId: string, now: Date) {
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId }, select: { planTier: true, planExpiresAt: true },
  });
  const professional = resolveEffectivePlanTier(resolveStoredPlanTier(user.planTier), user.planExpiresAt, now).effectivePlanTier === "PROFESSIONAL";
  const since = istanbulMonthStart(now);
  const expiry = new Date(now.getTime() - 600_000);
  const usage = await tx.$queryRaw<{ feature: string; uses: number; currentUses: number }[]>`
    SELECT feature, COUNT(*)::int AS uses,
      (COUNT(*) FILTER (WHERE "createdAt" >= ${since}))::int AS "currentUses"
    FROM "AiUsage" WHERE "userId" = ${userId}
      AND (feature LIKE 'maira:used:%' OR (feature LIKE 'maira:hold:%' AND "createdAt" >= ${expiry}))
    GROUP BY feature`;
  // Only the Maira product namespace. Offer credits are never interchangeable.
  const grants = await tx.creditLedgerEntry.aggregate({
    where: { subjectId: userId, subjectType: "USER", packId: { in: MAIRA_PACKS.map(p => p.id) } },
    _sum: { credits: true },
  });
  let monthly = professional ? MAIRA_MONTHLY_CREDITS : 0;
  let extra = grants._sum.credits ?? 0;
  const trials = { ...MAIRA_TRIALS };
  for (const row of usage) {
    const [, , action, included, paid] = row.feature.split(":");
    monthly -= Number(included) * row.currentUses;
    extra -= Number(paid) * row.uses;
    if (included === "0" && paid === "0" && Object.hasOwn(trials, action)) {
      trials[action as MairaAction] -= row.uses;
    }
  }
  for (const key of Object.keys(trials) as MairaAction[]) trials[key] = professional ? 0 : Math.max(0, trials[key]);
  monthly = Math.max(0, monthly);
  extra = Math.max(0, extra);
  return { professional, monthly, extra, remaining: monthly + extra, trials };
}

export function mairaBalance(userId: string) {
  return prisma.$transaction(tx => snapshot(tx, userId, new Date()));
}

export async function withMairaCredits<T>(
  userId: string, action: MairaAction, run: () => Promise<T>,
  successful: (value: T) => boolean = () => true,
  maxCost?: number,
  reservationId?: string,
) {
  const id = reservationId ?? randomUUID();
  // Lock only through reservation. Never hold the connection across a provider call.
  const reservation = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(48771032, hashtext(${userId}))`;
    if (reservationId && await tx.aiUsage.findUnique({ where: { id }, select: { id: true } })) {
      throw new MairaCreditError("Bu istek daha önce işleme alındı. Yeniden kredi alınmadı.");
    }
    const now = new Date();
    const balance = await snapshot(tx, userId, now);
    if (action === "illustration" && !balance.professional) {
      throw new MairaCreditError("Yeni görsel oluşturmak için Profesyonel üyelik gerekiyor.");
    }
    const trial = balance.trials[action] > 0;
    const cost = trial ? 0 : MAIRA_COSTS[action];
    if (maxCost !== undefined && cost > maxCost) {
      throw new MairaCreditError("Ücretsiz denemeleriniz bitti. Kredi harcanmadı.");
    }
    if (cost > balance.remaining) {
      throw new MairaCreditError("Bu işlem için " + cost + " Maira kredisi gerekiyor. Kalan krediniz " + balance.remaining + ". Elle devam edebilirsiniz.");
    }
    const monthly = Math.min(cost, balance.monthly);
    const allocation = [action, monthly, cost - monthly].join(":");
    await tx.aiUsage.create({ data: { id, userId, feature: "maira:hold:" + allocation, createdAt: now } });
    return { allocation, remaining: balance.remaining - cost, trial };
  });
  let settled = false;
  try {
    const value = await run();
    if (successful(value)) {
      await prisma.aiUsage.update({ where: { id }, data: { feature: "maira:used:" + reservation.allocation } });
      settled = true;
    }
    return { value, remaining: reservation.remaining, trial: reservation.trial };
  } finally {
    if (!settled) await prisma.aiUsage.deleteMany({ where: { id, userId, feature: "maira:hold:" + reservation.allocation } });
  }
}
