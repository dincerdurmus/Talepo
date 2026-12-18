import "server-only";

import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { aiCostPeriod, summarizeAiCosts, type AiCostRow, type AiCostSummary } from "./usage-costs";
export type { AiCostLine, AiCostSummary } from "./usage-costs";

import { setAiUsageSink, type AiUsageEvent } from "./usage-sink";

/**
 * YAPAY ZEKÂ KULLANIM KAYDI (kurucu, 2026-12-03). Bu modül yüklendiğinde
 * çağrıların bıraktığı olayları `AiCallLog` tablosuna yazar: araç, model,
 * token sayıları, başarı ve süre. Kişi, cümle ya da cevap yazılmaz. Yazma
 * beklenmez. Yazılamadığında yalnızca sabit bir uyarı kaydedilir.
 * Tablo ham SQL ile yazılır ve okunur.
 */
setAiUsageSink((event: AiUsageEvent) => {
  void prisma.$executeRaw`
    INSERT INTO "AiCallLog" ("id", "feature", "model", "inputTokens", "cachedTokens", "outputTokens", "reasoningTokens", "ok", "durationMs", "createdAt")
    VALUES (${randomUUID()}::uuid, ${event.feature.slice(0, 60)}, ${event.model.slice(0, 60)}, ${event.inputTokens}, ${event.cachedTokens},
            ${event.outputTokens}, ${event.reasoningTokens}, ${event.ok}, ${Math.max(0, Math.round(event.durationMs))}, now())`.catch(() => {
    console.warn("[ai-usage] AiCallLog kaydı yazılamadı. Maliyet özeti eksik olabilir.");
  });
});

/** Read whole İstanbul calendar days, including the first day of 31-day months.
 * Count missing usage per request before grouping. Otherwise valid requests in
 * the same tool and model group would hide those with no token receipt. */
export async function readAiCostSummary(now = new Date()): Promise<AiCostSummary> {
  const period = aiCostPeriod(now);
  const rows = await prisma.$queryRaw<AiCostRow[]>`
    SELECT "feature", "model", to_char("createdAt" AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS day,
           count(*)::int AS calls, count(*) FILTER (WHERE NOT "ok")::int AS failed,
           count(*) FILTER (WHERE "inputTokens" <= 0 OR "outputTokens" <= 0 OR
                              "cachedTokens" < 0 OR "cachedTokens" > "inputTokens")::int AS missing,
           sum("inputTokens")::bigint AS "inputTokens", sum("cachedTokens")::bigint AS "cachedTokens",
           sum("outputTokens")::bigint AS "outputTokens"
    FROM "AiCallLog"
    WHERE "createdAt" >= ${period.since} AND "createdAt" <= ${now}
    GROUP BY 1, 2, 3`;
  return summarizeAiCosts(rows, period);
}
