import assert from "node:assert/strict";
import { marketplaceHealth, startMarketplaceJobs } from "../src/server/notifications/marketplace-scheduler";

async function verify() {
  const live = { NODE_ENV: "production", NEXTAUTH_URL: "https://talepo.online" };
  const queue: { run: () => Promise<void>; delay: number }[] = [];
  const schedule = (run: () => Promise<void>, delay: number) => { queue.push({ run, delay }); };
  const fire = async (ms: number) => {
    const index = queue.findIndex(x => x.delay === ms);
    assert.notEqual(index, -1, "missing timer " + ms);
    await queue.splice(index, 1)[0].run();
  };
  const cursors: string[] = [];
  let scans = 0, reminders = 0;
  const jobs = {
    async stock(after: string) {
      cursors.push(after);
      return { nextCursor: cursors.length === 1 ? "last" : "" };
    },
    async followup(now: Date) {
      assert(now instanceof Date);
      if (++scans === 1) throw Error("temporary");
      return scans === 2 ? 100 : 0;
    },
    async reorder(now: Date) {
      assert(now instanceof Date);
      ++reminders;
      return 0;
    },
  };
  for (const guard of [{ CI: "1" }, { NEXT_PHASE: "phase-production-build" }, { NODE_ENV: "test" },
    { NEXTAUTH_URL: "http://localhost:3000" }, { TALEPO_ENVIRONMENT: "staging" }]) {
    startMarketplaceJobs(jobs, schedule, { ...live, ...guard });
  }
  assert.equal(queue.length, 0);
  startMarketplaceJobs(jobs, schedule, { ...live, TALEPO_STOCK_RELEASE: "off" });
  assert.equal(marketplaceHealth("stock_release").detail, "off");
  startMarketplaceJobs(jobs, schedule, live);
  startMarketplaceJobs(jobs, schedule, live);
  assert.equal(queue.length, 3);
  assert.equal(marketplaceHealth("stock_release").detail, "starting");
  await fire(5_000);
  await fire(3_000);
  await fire(10_000);
  assert.equal(marketplaceHealth("no_offer_followup").detail, "retrying");
  await fire(15_000);
  await fire(60_000);
  assert.deepEqual(cursors, ["", "last", ""]);
  assert.equal(marketplaceHealth("stock_release").ok, true);
  await fire(300_000);
  await fire(3_000);
  assert.equal(marketplaceHealth("no_offer_followup").ok, true);
  assert.equal(marketplaceHealth("reorder_reminders", Date.now() + 66 * 60_000).detail, "delayed");
  await fire(3_600_000);
  await fire(3_600_000);
  assert.equal(scans, 4);
  assert.equal(reminders, 2);
  assert.equal(queue.length, 3);
  console.log("PASS production-only inventory, follow-up and reorder scheduling, paging and isolated retries");
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
