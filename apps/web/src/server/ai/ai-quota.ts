import "server-only";

import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { AI_MONTHLY_QUOTA, istanbulMonthStart } from "./ai-quota-core";

export { AI_MONTHLY_QUOTA } from "./ai-quota-core";

/**
 * PRO YAPAY ZEKÂ KOTASI (kurucu, 2026-12-03: "Pro'ya dahil, aylık kotalı",
 * "ayda 300"). Taslak, özet ve kurulum aynı kotadan düşer. Sayım ham SQL'dir:
 * tablo `AiUsage` ve istemci tipleri derlemede üretilir, bu dosya onlara
 * bağlı kalmasın diye.
 */
export async function aiUsesThisMonth(userId: string, now = new Date()): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ count: number }>>`
    SELECT count(*)::int AS count FROM "AiUsage"
    WHERE "userId" = ${userId} AND "feature" NOT LIKE 'illustration:%' AND "createdAt" >= ${istanbulMonthStart(now)}`;
  return Number(rows[0]?.count ?? 0);
}

export async function aiQuotaRemaining(userId: string, now = new Date()): Promise<number> {
  return Math.max(0, AI_MONTHLY_QUOTA - (await aiUsesThisMonth(userId, now)));
}

export async function recordAiUse(userId: string, feature: "offer_draft" | "request_summary" | "company_setup"): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "AiUsage" ("id", "userId", "feature") VALUES (${randomUUID()}::uuid, ${userId}, ${feature})`;
}
