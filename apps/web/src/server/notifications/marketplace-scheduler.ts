import { EXPIRY_BATCH_SIZE, isLiveTalepoServer } from "./expiry-scheduler";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const intervals = { stock_release: MINUTE, no_offer_followup: HOUR, reorder_reminders: HOUR };
export type MarketplaceJob = keyof typeof intervals;
type State = { lastSuccess?: number; started: number; retrying: boolean };
type Jobs = {
  stock: (after: string) => Promise<{ nextCursor: string; failed?: boolean }>;
  followup: (now: Date) => Promise<number>;
  reorder: (now: Date) => Promise<number>;
};
type Schedule = (tick: () => Promise<void>, delay: number) => void;
const host = globalThis as typeof globalThis & {
  talepoMarketplaceJobs?: Partial<Record<MarketplaceJob, State>>;
};

export function marketplaceHealth(job: MarketplaceJob, now = Date.now()) {
  const state = host.talepoMarketplaceJobs?.[job];
  if (!state) return { ok: false, detail: "off" };
  if (state.retrying) return { ok: false, detail: "retrying" };
  if (state.lastSuccess == null) {
    return { ok: false, detail: now - state.started > 2 * MINUTE ? "delayed" : "starting" };
  }
  if (now - state.lastSuccess > intervals[job] + 5 * MINUTE) return { ok: false, detail: "delayed" };
  return { ok: true, detail: "active" };
}

// Each Node process schedules its next scan only after the previous one settles.
// Cross-process delivery is deduplicated in PostgreSQL by each job.
export function startMarketplaceJobs(
  jobs: Jobs,
  schedule: Schedule = (tick, delay) => { setTimeout(tick, delay).unref(); },
  env: Record<string, string | undefined> = process.env,
) {
  if (!isLiveTalepoServer(env)) return;
  const states = host.talepoMarketplaceJobs ??= {};
  function register(job: MarketplaceJob, initialDelay: number, run: () => Promise<boolean>) {
    if (states[job] || env["TALEPO_" + job.toUpperCase()] === "off") return;
    const state: State = { started: Date.now(), retrying: false };
    states[job] = state;
    async function tick() {
      let delay = intervals[job];
      try {
        if (await run()) delay = 3_000;
        state.lastSuccess = Date.now();
        state.retrying = false;
      } catch {
        state.retrying = true;
        delay = Math.min(delay, 5 * MINUTE);
        console.warn("[marketplace] Scan failed, will retry", job);
      }
      schedule(tick, delay);
    }
    schedule(tick, initialDelay);
  }

  let after = "";
  register("stock_release", 5_000, async () => {
    const page = await jobs.stock(after);
    after = page.nextCursor;
    if (page.failed) throw new Error("Stock scan incomplete");
    return Boolean(after);
  });
  register("no_offer_followup", 10_000, async () => await jobs.followup(new Date()) >= 100);
  register("reorder_reminders", 15_000, async () => await jobs.reorder(new Date()) >= EXPIRY_BATCH_SIZE);
}
