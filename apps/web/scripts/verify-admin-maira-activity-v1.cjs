// node scripts/verify-admin-maira-activity-v1.cjs
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

const now = new Date("2026-12-31T21:02:00Z");
const start = new Date("2026-12-31T21:00:00Z");
let features = [];
let movements = [];
let queries = 0;
const load = createLoader({
  "@/lib/prisma": { prisma: {
    aiUsage: {
      async groupBy(args) {
        queries++;
        assert.deepEqual(args, {
          by: ["feature"],
          where: { feature: { startsWith: "maira:used:" }, createdAt: { gte: start, lte: now } },
          _count: { _all: true },
        });
        return features.map(([feature, count]) => ({ feature, _count: { _all: count } }));
      },
    },
    async $queryRaw(strings, ...values) {
      queries++;
      const sql = strings.join("?");
      assert.match(sql, /"entryType" IN \('PURCHASE', 'REFUND'\)/);
      assert.match(sql, /'maira:mock:%'/);
      assert.match(sql, /'offer:mock:%'/);
      assert.match(sql, /GROUP BY "packId", simulation/);
      assert.doesNotMatch(sql, /subjectId|userId|note/);
      assert.deepEqual(values, [start, now, ["maira_400", "maira_1100", "maira_2400", "PACK_5", "PACK_10", "PACK_25"]]);
      return movements;
    },
  } },
});
const { readMairaActivity } = load("src/server/admin/maira-activity.ts");

async function test() {
  const empty = await readMairaActivity(now);
  assert.deepEqual(empty.totals, { uses: 0, trials: 0, monthly: 0, extra: 0 });
  assert.equal(empty.actions.length, 6);
  assert.equal(empty.packs.length, 6);
  features = [
    ["maira:used:illustration:29:4", 2],
    ["maira:used:offer_draft:0:0", 5],
    ["maira:used:request:5:0", 1], // old allocation, independent of current price
    ["maira:used:request:18:0", 1],
    ["maira:used:offer_compare:0:10", 2],
    ["maira:used:negotiation:0:1", 6],
    ["maira:hold:request:5:0", 8],
    ["maira:used:request:bad:5", 9],
    ["maira:used:unlisted:4:3", 10],
    ["maira:used:request:5:0:ignore", 1],
  ];
  movements = [
    { packId: "maira_400", purchases: 2, refunds: 0, simulation: true },
    { packId: "PACK_5", purchases: 3, refunds: 1, simulation: false },
    { packId: "PACK_5", purchases: 1, refunds: 1, simulation: true },
  ];
  const active = await readMairaActivity(now);
  assert.equal(queries, 4);
  assert.deepEqual(active.totals, { uses: 17, trials: 5, monthly: 81, extra: 34 });
  assert.equal(active.actions.find(row => row.action === "offer_compare").extra, 20);
  assert.equal(active.actions.find(row => row.action === "request").monthly, 23);
  assert.equal(active.actions.find(row => row.action === "illustration").extra, 8);
  assert.deepEqual(active.packs.find(row => row.id === "PACK_5"), {
    id: "PACK_5", kind: "offer", credits: 5, priceUsd: 2, purchases: 3, refunds: 1, mockPurchases: 1, mockRefunds: 1,
  });
  const maira = active.packs.find(row => row.id === "maira_400");
  assert.deepEqual([maira.purchases, maira.mockPurchases], [0, 2]);
  assert.equal(empty.totals.uses, 0);
  console.log("PASS Istanbul monthly activity, trial and settled credits, separated pack events, no account details");
}
test().catch(error => { console.error(error); process.exitCode = 1; });
