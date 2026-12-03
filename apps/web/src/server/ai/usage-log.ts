import "server-only";

import { randomUUID } from "node:crypto";

import { aiFeatureLabel, estimateAiCost } from "@/lib/ai/ai-prices";
import { prisma } from "@/lib/prisma";

import { setAiUsageSink, type AiUsageEvent } from "./usage-sink";

/**
 * YAPAY ZEKÂ KULLANIM KAYDI (kurucu, 2026-12-03). Bu modül yüklendiğinde
 * çağrıların bıraktığı olayları `AiCallLog` tablosuna yazar: araç, model,
 * token sayıları, başarı ve süre. Kişi, cümle ya da cevap yazılmaz. Yazma
 * beklenmez ve hatası yutulur; kayıt düşse de çağrı ve sayfa çalışır.
 * Tablo ham SQL ile yazılır ve okunur.
 */
setAiUsageSink((event: AiUsageEvent) => {
  void prisma.$executeRaw`
    INSERT INTO "AiCallLog" ("id", "feature", "model", "inputTokens", "cachedTokens", "outputTokens", "reasoningTokens", "ok", "durationMs", "createdAt")
    VALUES (${randomUUID()}::uuid, ${event.feature.slice(0, 60)}, ${event.model.slice(0, 60)}, ${event.inputTokens}, ${event.cachedTokens},
            ${event.outputTokens}, ${event.reasoningTokens}, ${event.ok}, ${Math.max(0, Math.round(event.durationMs))}, now())`.catch(() => {});
});

type Row = {
  feature: string;
  model: string;
  calls: number;
  failed: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
};

export type AiCostLine = {
  key: string;
  label: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  /** Dolar; tabloda fiyatı olmayan model varsa null. */
  cost: number | null;
};

export type AiCostSummary = {
  today: AiCostLine;
  month: AiCostLine;
  last30: AiCostLine;
  byFeatureThisMonth: AiCostLine[];
  byDay: AiCostLine[];
  unknownModels: string[];
};

const num = (value: unknown) => Number(value ?? 0) || 0;

function sumLines(key: string, label: string, rows: Row[], unknown: Set<string>): AiCostLine {
  let cost: number | null = 0;
  const line: AiCostLine = { key, label, calls: 0, failed: 0, inputTokens: 0, outputTokens: 0, cost: 0 };
  for (const row of rows) {
    line.calls += num(row.calls);
    line.failed += num(row.failed);
    line.inputTokens += num(row.inputTokens);
    line.outputTokens += num(row.outputTokens);
    const rowCost = estimateAiCost(row.model, {
      inputTokens: num(row.inputTokens),
      cachedTokens: num(row.cachedTokens),
      outputTokens: num(row.outputTokens),
    });
    if (rowCost === null) {
      unknown.add(row.model);
      cost = null;
    } else if (cost !== null) {
      cost += rowCost;
    }
  }
  line.cost = cost;
  return line;
}

/**
 * Admin panelindeki maliyet ekranı için özet. Günler İstanbul saatine göre
 * ayrılır. Maliyet fiyat tablosundan (`ai-prices.ts`) TAHMİNDİR.
 */
export async function readAiCostSummary(): Promise<AiCostSummary> {
  const rows = await prisma.$queryRaw<Array<Row & { day: string; scope: string }>>`
    WITH base AS (
      SELECT "feature", "model", "inputTokens", "cachedTokens", "outputTokens", "ok",
             ("createdAt" AT TIME ZONE 'Europe/Istanbul') AS local_at
      FROM "AiCallLog"
      WHERE "createdAt" >= now() - interval '30 days'
    )
    SELECT "feature", "model", to_char(date_trunc('day', local_at), 'YYYY-MM-DD') AS day,
           CASE
             WHEN date_trunc('day', local_at) = date_trunc('day', now() AT TIME ZONE 'Europe/Istanbul') THEN 'today'
             WHEN date_trunc('month', local_at) = date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul') THEN 'month'
             ELSE 'older'
           END AS scope,
           count(*)::int AS calls, count(*) FILTER (WHERE NOT "ok")::int AS failed,
           sum("inputTokens")::bigint AS "inputTokens", sum("cachedTokens")::bigint AS "cachedTokens",
           sum("outputTokens")::bigint AS "outputTokens"
    FROM base
    GROUP BY 1, 2, 3, 4`;

  const unknown = new Set<string>();
  const today = rows.filter((row) => row.scope === "today");
  const month = rows.filter((row) => row.scope === "today" || row.scope === "month");
  const byFeature = new Map<string, Row[]>();
  for (const row of month) byFeature.set(row.feature, [...(byFeature.get(row.feature) ?? []), row]);
  const byDayRows = new Map<string, Row[]>();
  for (const row of rows) byDayRows.set(row.day, [...(byDayRows.get(row.day) ?? []), row]);

  return {
    today: sumLines("today", "Bugün", today, unknown),
    month: sumLines("month", "Bu ay", month, unknown),
    last30: sumLines("last30", "Son 30 gün", rows, unknown),
    byFeatureThisMonth: [...byFeature]
      .map(([feature, list]) => sumLines(feature, aiFeatureLabel(feature), list, unknown))
      .sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0) || b.calls - a.calls),
    byDay: [...byDayRows]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .slice(0, 14)
      .map(([day, list]) => sumLines(day, day, list, unknown)),
    unknownModels: [...unknown].sort(),
  };
}
