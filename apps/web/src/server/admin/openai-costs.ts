import "server-only";

import { istanbulMonthStart } from "@/lib/membership/month";

export type OpenAiProjectCosts =
  | { status: "unconfigured" | "unavailable"; usd: null }
  | { status: "available"; usd: number };

const unavailable = { status: "unavailable", usd: null } as const;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Project filtering is mandatory on both the query and every returned line.
 * The Costs API currently uses daily buckets. Reject truncated or misaligned
 * periods instead of displaying a partial month as the whole month's cost. */
function totalForProject(page: unknown, project: string, start: number, end: number): OpenAiProjectCosts {
  if (!record(page) || page.object !== "page" || !Array.isArray(page.data) ||
      page.has_more !== false || page.next_page != null) return unavailable;
  let cursor = start;
  let usd = 0;
  for (const bucket of page.data) {
    if (!record(bucket) || bucket.object !== "bucket" || !Array.isArray(bucket.results) ||
        bucket.start_time !== cursor || typeof bucket.end_time !== "number" ||
        !Number.isSafeInteger(bucket.end_time) || bucket.end_time <= cursor || bucket.end_time > end) {
      return unavailable;
    }
    cursor = bucket.end_time;
    for (const line of bucket.results) {
      if (!record(line) || line.object !== "organization.costs.result" || line.project_id !== project ||
          !record(line.amount) || line.amount.currency !== "usd" ||
          typeof line.amount.value !== "number" || !Number.isFinite(line.amount.value)) {
        return unavailable;
      }
      usd += line.amount.value;
    }
  }
  return cursor === end && Number.isFinite(usd) ? { status: "available", usd } : unavailable;
}

/** Called only after Super Admin and MFA checks. Never use a model key here,
 * and never forward organization credentials to model, browser or log code. */
export async function readOpenAiProjectCosts(now = new Date(), send: typeof fetch = fetch): Promise<OpenAiProjectCosts> {
  const key = process.env.TALEPO_OPENAI_COSTS_ADMIN_KEY?.trim();
  const project = process.env.TALEPO_OPENAI_PROJECT_ID?.trim();
  if (!key || !project) return { status: "unconfigured", usd: null };
  if (!/^proj_[a-zA-Z0-9_-]{1,160}$/.test(project) || /\s/.test(key)) return unavailable;
  const start = istanbulMonthStart(now).getTime() / 1000;
  const end = Math.floor(now.getTime() / 1000);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) return unavailable;
  const url = new URL("https://api.openai.com/v1/organization/costs");
  url.search = new URLSearchParams({
    start_time: String(start), end_time: String(end), bucket_width: "1d",
    limit: "40", project_ids: project, group_by: "project_id",
  }).toString();

  try {
    const response = await send(url, {
      method: "GET", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(4000),
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    });
    if (response.status !== 200 || response.redirected) return unavailable;
    return totalForProject(await response.json(), project, start, end);
  } catch {
    return unavailable;
  }
}
