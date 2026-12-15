// One timer per running Node process. Workers and restarts share the unique
// per-deadline notification ID in Postgres, not an in-memory delivery list.
const HOUR = 60 * 60_000;
export const EXPIRY_BATCH_SIZE = 500;

type State = { started: number; lastSuccess?: number; retrying: boolean };
const host = globalThis as typeof globalThis & { talepoExpiryTimer?: State };
type Schedule = (tick: () => Promise<void>, delay: number) => void;

export function isLiveTalepoServer(env: Record<string, string | undefined>) {
  if (env.NODE_ENV !== "production" || env.NEXT_PHASE === "phase-production-build" ||
      env.NEXT_QA_DIST_DIR || env.CI || env.VERCEL ||
      (env.TALEPO_ENVIRONMENT && env.TALEPO_ENVIRONMENT !== "production")) return false;
  // Never infer production from a request Host header or a local next start.
  try {
    const url = new URL(env.NEXTAUTH_URL?.trim() || env.APP_BASE_URL?.trim() || "");
    return !url.username && !url.password &&
      (url.origin === "https://talepo.online" || url.origin === "https://www.talepo.online");
  } catch {
    return false;
  }
}

export function remindersEnabled(env: Record<string, string | undefined>) {
  return isLiveTalepoServer(env) && env.TALEPO_EXPIRY_REMINDERS !== "off";
}

export function expiryReminderHealth(now = Date.now()) {
  const state = host.talepoExpiryTimer;
  if (!state) return { ok: false, detail: "off" };
  if (state.retrying) return { ok: false, detail: "retrying" };
  const overdue = state.lastSuccess == null
    ? now - state.started > 60_000
    : now - state.lastSuccess > HOUR + 5 * 60_000;
  if (overdue) return { ok: false, detail: "delayed" };
  if (state.lastSuccess == null) return { ok: false, detail: "starting" };
  return { ok: true, detail: "active" };
}

export function startExpiryReminders(
  deliver: (now: Date) => Promise<number>,
  schedule: Schedule = (tick, delay) => { setTimeout(tick, delay).unref(); },
  env: Record<string, string | undefined> = process.env,
) {
  if (host.talepoExpiryTimer || !remindersEnabled(env)) return;
  const state: State = { started: Date.now(), retrying: false };
  host.talepoExpiryTimer = state;
  async function tick() {
    let delay = HOUR;
    try {
      const sent = await deliver(new Date());
      state.lastSuccess = Date.now();
      state.retrying = false;
      // Yield the connection between pages when a backlog fills a batch.
      if (sent >= EXPIRY_BATCH_SIZE) delay = 5_000;
    } catch {
      state.retrying = true;
      delay = 5 * 60_000;
      console.warn("[expiry-reminders] Scan failed. Retrying in five minutes.");
    }
    schedule(tick, delay);
  }
  // Run after startup and catch up after a restart without delaying requests.
  schedule(tick, 3_000);
}
