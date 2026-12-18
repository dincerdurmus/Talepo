import { aiFeatureLabel, estimateAiCost } from "@/lib/ai/ai-prices";
import { istanbulMonthStart } from "@/lib/membership/month";

export type AiCostRow = {
  day: string;
  feature: string;
  model: string;
  calls: number;
  failed: number;
  missing: number;
  inputTokens: number | bigint;
  cachedTokens: number | bigint;
  outputTokens: number | bigint;
};

export type AiCostLine = {
  key: string;
  label: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  /** USD estimate for complete periods only. */
  cost: number | null;
  /** Priced tokens only. Never present this subtotal as a complete bill. */
  knownCost: number;
  unpricedCalls: number;
  missingUsageCalls: number;
};

export type AiCostSummary = {
  today: AiCostLine;
  month: AiCostLine;
  last30: AiCostLine;
  byFeatureThisMonth: AiCostLine[];
  byDay: AiCostLine[];
  unknownModels: string[];
};

const DAY = 86_400_000;
const ISTANBUL = 3 * 3_600_000;
const dateKey = (ms: number) => new Date(ms + ISTANBUL).toISOString().slice(0, 10);

/** A calendar month can be longer than 30 days. Query the union once. */
export function aiCostPeriod(now: Date) {
  const today = Math.floor((+now + ISTANBUL) / DAY) * DAY - ISTANBUL;
  const month = +istanbulMonthStart(now);
  const last30 = today - 29 * DAY;
  return {
    since: new Date(Math.min(month, last30)),
    month: dateKey(month),
    last30: dateKey(last30),
    today: dateKey(today),
    days: Array.from({ length: 14 }, (_, n) => dateKey(today - n * DAY)),
  };
}

function sumLines(key: string, label: string, rows: AiCostRow[], unknown: Set<string>): AiCostLine {
  const line: AiCostLine = {
    key, label, calls: 0, failed: 0, inputTokens: 0, outputTokens: 0, cost: 0,
    knownCost: 0, unpricedCalls: 0, missingUsageCalls: 0,
  };
  for (const row of rows) {
    line.calls += row.calls;
    line.failed += row.failed;
    line.inputTokens += Number(row.inputTokens);
    line.outputTokens += Number(row.outputTokens);
    line.missingUsageCalls += row.missing;
    const rowCost = estimateAiCost(row.model, {
      inputTokens: Number(row.inputTokens),
      cachedTokens: Number(row.cachedTokens),
      outputTokens: Number(row.outputTokens),
    });
    if (rowCost === null) {
      unknown.add(row.model);
      line.unpricedCalls += row.calls;
    } else {
      line.knownCost += rowCost;
      line.unpricedCalls += row.missing;
    }
  }
  line.cost = line.unpricedCalls ? null : line.knownCost;
  return line;
}

export function summarizeAiCosts(rows: AiCostRow[], period: ReturnType<typeof aiCostPeriod>): AiCostSummary {
  const unknown = new Set<string>();
  const active = rows.filter(row => row.day <= period.today);
  const today = active.filter(row => row.day === period.today);
  const month = active.filter(row => row.day >= period.month);
  const last30 = active.filter(row => row.day >= period.last30);
  const byFeature = new Map<string, AiCostRow[]>();
  for (const row of month) {
    const entries = byFeature.get(row.feature) ?? [];
    entries.push(row);
    byFeature.set(row.feature, entries);
  }
  return {
    today: sumLines("today", "Bugün", today, unknown),
    month: sumLines("month", "Bu ay", month, unknown),
    last30: sumLines("last30", "Son 30 gün", last30, unknown),
    byFeatureThisMonth: [...byFeature]
      .map(([feature, list]) => sumLines(feature, aiFeatureLabel(feature), list, unknown))
      .sort((a, b) => b.knownCost - a.knownCost || b.calls - a.calls),
    byDay: period.days.map(day => sumLines(day, day, active.filter(row => row.day === day), unknown)),
    unknownModels: [...unknown].sort(),
  };
}
