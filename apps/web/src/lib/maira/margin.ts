import { usdToKurus } from "@/lib/billing/usd-try";
import { MAIRA_COSTS, MAIRA_MONTHLY_CREDITS } from "@/lib/maira/credits";
import { PROFESSIONAL_MONTHLY_USD } from "@/lib/membership/pricing-config";

export const FULL_MONTH_REQUESTS = Math.floor(MAIRA_MONTHLY_CREDITS / MAIRA_COSTS.request);
export const MARGIN_TARGET = 0.5;

type Inputs = {
  rate: string;
  revenue: string;
  fee: string;
  overhead: string;
  requestUsd: string;
  reserve: boolean;
};

// No thousands separators: a missing expense is unknown, not a zero.
function decimal(raw: string, places: number) {
  const s = raw.trim().replace(",", ".");
  if (!/^\d{1,8}(?:\.\d+)?$/.test(s) || (s.split(".")[1]?.length ?? 0) > places) return null;
  return Number(s);
}

/** Local scenario only. Calculate the target from net sales, before deducting expenses. */
export function mairaMargin(input: Inputs) {
  const rate = decimal(input.rate, 4);
  const cost = decimal(input.requestUsd, 6);
  if (!rate || rate < 0.0025 || rate >= 100_000 || !cost) return null;
  const gross = usdToKurus(PROFESSIONAL_MONTHLY_USD, rate) / 100;
  const monthlyUsd = FULL_MONTH_REQUESTS * cost;
  const api = monthlyUsd * rate;
  const budget = api * (input.reserve ? 1.25 : 1);
  const totals = { gross, monthlyUsd, api, budget };
  const revenue = decimal(input.revenue, 2);
  const fee = decimal(input.fee, 2);
  const overhead = decimal(input.overhead, 2);
  if (!revenue || revenue > gross || fee === null || overhead === null) {
    return { ...totals, result: null, aboveGross: revenue !== null && revenue > gross };
  }

  // Leave the margin intact when an odd number of kuruş must be split.
  const expenses = Math.round(fee * 100) + Math.round(overhead * 100);
  const allowance = Math.floor(Math.round(revenue * 100) * (1 - MARGIN_TARGET)) - expenses;
  const maximum = Math.max(0, allowance) / 100;
  const profit = revenue - expenses / 100 - budget;
  const headroom = allowance / 100 - budget;
  return {
    ...totals, aboveGross: false,
    result: {
      maximum, perRequest: maximum / FULL_MONTH_REQUESTS,
      profit, margin: profit / revenue, headroom, fits: headroom >= -1e-9,
    },
  };
}
