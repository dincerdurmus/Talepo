import assert from "node:assert/strict";
import {
  expiryReminderHealth, remindersEnabled, startExpiryReminders,
} from "../src/server/notifications/expiry-scheduler";

// No network or real timers. Run one scheduler per isolated test process.
async function verify() {
  const production = { NODE_ENV: "production", NEXTAUTH_URL: "https://talepo.online" };
  assert.equal(remindersEnabled(production), true);
  assert.equal(remindersEnabled({ NODE_ENV: "production", APP_BASE_URL: "https://www.talepo.online" }), true);
  for (const override of [
    { NODE_ENV: "development" }, { NODE_ENV: "test" }, { CI: "1" }, { VERCEL: "1" },
    { NEXT_PHASE: "phase-production-build" }, { NEXT_QA_DIST_DIR: ".qa" },
    { TALEPO_ENVIRONMENT: "acceptance" }, { TALEPO_EXPIRY_REMINDERS: "off" },
    { NEXTAUTH_URL: "" }, { NEXTAUTH_URL: "http://localhost:3000" },
    { NEXTAUTH_URL: "https://talepo.online.example.org" },
  ]) assert.equal(remindersEnabled({ ...production, ...override }), false);

  const queue: { run: () => Promise<void>; delay: number }[] = [];
  const schedule = (run: () => Promise<void>, delay: number) => { queue.push({ run, delay }); };
  let calls = 0;
  const deliver = async (now: Date) => {
    assert.ok(now instanceof Date);
    assert.equal(queue.length, 0, "next scan scheduled before previous completion");
    calls++;
    if (calls === 1) return 500;
    if (calls === 3) throw new Error("temporary outage");
    return 1;
  };
  const runAfter = async (delay: number) => {
    assert.equal(queue.length, 1);
    const tick = queue.shift()!;
    assert.equal(tick.delay, delay);
    await tick.run();
  };
  startExpiryReminders(deliver, schedule, { ...production, CI: "1" });
  assert.equal(queue.length, 0);
  assert.equal(expiryReminderHealth().detail, "off");
  startExpiryReminders(deliver, schedule, production);
  startExpiryReminders(deliver, schedule, production);
  assert.equal(calls, 0);
  assert.equal(expiryReminderHealth().detail, "starting");
  await runAfter(3_000);
  await runAfter(5_000);
  assert.deepEqual(expiryReminderHealth(), { ok: true, detail: "active" });
  assert.equal(expiryReminderHealth(Date.now() + 66 * 60_000).detail, "delayed");
  await runAfter(3_600_000);
  assert.deepEqual(expiryReminderHealth(), { ok: false, detail: "retrying" });
  await runAfter(300_000);
  assert.equal(expiryReminderHealth().ok, true);
  await runAfter(3_600_000);
  assert.equal(calls, 5);
  assert.equal(queue.length, 1);
  console.log("PASS reminder runtime, single startup, batches, hourly cadence, health and retry");
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
