const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { mkdtemp, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

const draft = randomUUID();
const facts = [{ key: "model", displayValue: "iPhone 16 Pro Max" }];
const rows = [];
const metrics = { reservations: 0, configs: 0, wallet: 0, renders: 0, charges: 0 };
let pro = false, hasCredits = true;
class MairaCreditError extends Error {}
const usage = {
  async findFirst({ where }) { return rows.find(r => r.userId === where.userId && r.feature === where.feature); },
  async count({ where }) { return rows.filter(r => r.feature.startsWith(where.feature.startsWith) && (!where.userId || r.userId === where.userId)).length; },
  async create({ data }) { rows.push(data); },
  async deleteMany({ where }) { rows.splice(rows.findIndex(r => r.id === where.id), 1); },
};
const load = createLoader({
  "@/lib/prisma": { prisma: {
    aiUsage: usage,
    async $transaction(fn) {
      metrics.reservations++;
      return fn({ aiUsage: usage, $queryRaw: async () => {} });
    },
  } },
  "@/server/auth/require-user": { requireUser: async () => ({ id: pro ? "pro" : "standard" }) },
  "@/server/auth/assert-user-can-act": { assertUserCanAct: async () => {} },
  "@/lib/membership/resolve-entitlements": {
    resolveEntitlements: async () => ({ effectivePlanTier: pro ? "PROFESSIONAL" : "STANDARD" }),
  },
  "@/lib/observability/rate-limit": { assertRateLimitAsync: async () => {} },
  "@/server/request-understanding/engine/server": {
    resolveEngineConfig() { metrics.configs++; return { enabled: true, apiKey: "fixture" }; },
  },
  "@/server/ai/request-illustration": {
    async renderIllustration() {
      metrics.renders++;
      return Buffer.from([255, 216, 255, ...Array(30).fill(0), 255, 217]);
    },
  },
  "@/server/ai/maira-credits": {
    MairaCreditError,
    async withMairaCredits(id, feature, run) {
      metrics.wallet++;
      assert.equal(id, "pro");
      assert.equal(feature, "illustration");
      if (!hasCredits) throw new MairaCreditError("Kredi yok.");
      const value = await run();
      metrics.charges++;
      return { value, remaining: 88 };
    },
  },
});
const { POST } = load("src/app/api/requests/illustration/route.ts");
const post = (action, attempt = randomUUID(), origin = "https://example.test") => POST(new Request("http://localhost:3213/api/requests/illustration", {
  method: "POST", headers: { origin, "content-type": "application/json" },
  body: JSON.stringify({ action, draft, attempt, facts, pro: true, extra: 9999 }),
}));

async function main() {
  const previous = process.env.MAIRA_ILLUSTRATION_DIR;
  const previousSite = process.env.APP_BASE_URL;
  process.env.APP_BASE_URL = "https://example.test/";
  const root = await mkdtemp(path.join(os.tmpdir(), "maira-gate-"));
  process.env.MAIRA_ILLUSTRATION_DIR = root;
  try {
    assert.equal((await post("lookup", undefined, "https://external.test")).status, 403);
    assert.equal((await post("lookup", undefined, "http://localhost:3213")).status, 403);
    const miss = await post("lookup");
    assert.equal(miss.status, 204);
    assert.equal(miss.headers.get("X-Maira-Can-Generate"), "0");
    for (const action of ["generate", "variant"]) {
      const denied = await post(action);
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).code, "PROFESSIONAL_REQUIRED");
    }
    assert.deepEqual(metrics, { reservations: 0, configs: 0, wallet: 0, renders: 0, charges: 0 });

    pro = true;
    assert.equal((await post("lookup")).headers.get("X-Maira-Can-Generate"), "1");
    const created = await post("generate");
    assert.equal(created.status, 200);
    assert.equal(created.headers.get("X-Maira-Receipt"), "88");
    const attempt = randomUUID();
    assert.equal((await post("variant", attempt)).status, 200);
    assert.equal((await post("variant", attempt)).status, 429);
    hasCredits = false;
    assert.equal((await post("variant")).status, 429);
    assert.equal(rows.length, 2);
    assert.equal(metrics.renders, 2);
    assert.equal(metrics.charges, 2);
    const before = { ...metrics };
    assert.equal((await post("generate")).headers.get("X-Maira-Receipt"), "library");

    pro = false;
    const hit = await post("lookup");
    assert.equal(hit.status, 200);
    assert.equal(hit.headers.get("X-Maira-Can-Generate"), "0");
    assert.equal(hit.headers.get("X-Maira-Receipt"), "library");
    assert.equal((await post("generate")).status, 403);
    assert.equal((await post("variant")).status, 403);
    assert.deepEqual(metrics, before);
    console.log("PASS illustration gate: Standard denied before billing or render, free reuse, Pro generation, variant, replay and credit checks.");
  } finally {
    if (previousSite === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = previousSite;
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.MAIRA_ILLUSTRATION_DIR;
    else process.env.MAIRA_ILLUSTRATION_DIR = previous;
  }
}

void main();
