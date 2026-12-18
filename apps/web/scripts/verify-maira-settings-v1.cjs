// node scripts/verify-maira-settings-v1.cjs — no database or external API access.
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const site = "https://app.example.test";
const secret = "sk-proj-" + randomBytes(26).toString("hex");
const vault = randomBytes(32).toString("base64");
Object.assign(process.env, {
  APP_BASE_URL: site,
  TALEPO_MAIRA_VAULT_KEY: vault,
  TALEPO_LUNA_BASE_URL: "https://untrusted.example.test",
  TALEPO_LUNA_MODEL: "gpt-6-luna",
});

class PlatformAuthorizationError extends Error {}
class AuthenticationError extends Error {}
let role = "SUPER_ADMIN", limited = false, available = true, auditFails = false;
let row = null, dbState = "ok", apiRequests = 0;
const audits = [];
const prisma = {
  async $queryRaw(sql) {
    if (dbState === "offline") throw new Error("offline");
    if (sql[0].includes("to_regclass")) return [{ absent: dbState === "absent" }];
    if (dbState === "absent") throw new Error("missing table");
    return row ? [row] : [];
  },
  async $transaction(work) {
    const next = row ? { ...row } : { budgetCents: null, encryptedKey: null };
    await work({
      async $executeRaw(sql, value) {
        assert.ok(!sql.join("").includes(secret));
        if (sql[0].includes("budgetCents")) next.budgetCents = value;
        else next.encryptedKey = value;
      },
      adminAuditLog: {
        create: async ({ data }) => {
          if (auditFails) throw Error(secret);
          assert.equal(data.actorId, "super");
          assert.equal(data.metadata.resourceType, "MAIRA_SETTINGS");
          assert.ok(!JSON.stringify(data).includes(secret));
          if (next.encryptedKey) assert.ok(!JSON.stringify(data).includes(next.encryptedKey));
          audits.push(data);
        },
      },
    });
    row = next;
  },
};
const load = createLoader({
  "@/lib/prisma": { prisma },
  "@/server/auth/require-user": { AuthenticationError },
  "@/server/auth/require-platform-admin": {
    PlatformAuthorizationError,
    requirePlatformAdmin: async (permission, options) => {
      assert.equal(permission, "billing.manage");
      assert.equal(options?.skipMfa, undefined);
      if (role === "guest") throw new AuthenticationError();
      if (role === "no-mfa") throw new PlatformAuthorizationError();
      return { id: "super", platformRole: role };
    },
  },
  "@/lib/observability/rate-limit": { userKey: () => "super", checkRateLimitAsync: () => ({ allowed: !limited }) },
});
const { POST } = load("src/app/api/admin/maira-settings/route.ts");
const { readMairaSettings } = load("src/server/admin/maira-settings.ts");
const connect = { action: "connect", apiKey: secret };
async function post(payload, status, origin = site) {
  const res = await POST(new Request("http://localhost:3000/api/admin/maira-settings", {
    method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }));
  const data = await res.json();
  assert.equal(res.status, status);
  assert.equal(data.ok, status === 200);
  assert.deepEqual(Object.keys(data).sort(), ["message", "ok"]);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.ok(!JSON.stringify(data).includes(secret));
}
async function run() {
  const sql = readFileSync(join(__dirname, "../prisma/migrations/20261218010000_maira_settings/migration.sql"), "utf8");
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  for (const roleName of ["PUBLIC", "anon", "authenticated", "service_role"]) {
    assert.ok(sql.includes('REVOKE ALL ON TABLE "MairaSettings" FROM ' + roleName));
  }
  dbState = "absent";
  assert.equal((await readMairaSettings()).locked, false);
  dbState = "offline";
  assert.equal((await readMairaSettings()).locked, true);
  dbState = "ok";
  assert.equal((await readMairaSettings()).locked, false);
  for (const [subject, status] of [["guest", 401], ["no-mfa", 403], ["ADMIN", 403], ["SUPER_ADMIN", 403]]) {
    role = subject;
    await post(connect, status, subject === "SUPER_ADMIN" ? "https://untrusted.example.test" : site);
  }
  limited = true;
  await post(connect, 429);
  limited = false;
  for (const budgetUsd of [-1, 0, 1.001, 10000001, "5"]) await post({ action: "budget", budgetUsd }, 400);
  for (const body of [{ ...connect, endpoint: "custom" }, { action: "disconnect", extra: true },
    { action: "connect", apiKey: "a".repeat(3000) }, { action: "connect", apiKey: "sk-admin-" + secret }]) await post(body, 400);
  delete process.env.TALEPO_MAIRA_VAULT_KEY;
  await post(connect, 503);
  assert.equal(apiRequests, 0);
  assert.equal(row, null);
  await post({ action: "budget", budgetUsd: 25.01 }, 200);
  assert.equal(row.budgetCents, 2501);
  process.env.TALEPO_MAIRA_VAULT_KEY = vault;
  await post(connect, 200);
  const first = row.encryptedKey;
  assert.ok(first?.startsWith("v1.") && !first.includes(secret));
  await post(connect, 200);
  assert.notEqual(row.encryptedKey, first);
  assert.equal((await readMairaSettings()).apiKey, secret);
  const saved = row.encryptedKey;
  available = false;
  await post(connect, 502);
  assert.equal(row.encryptedKey, saved);
  assert.equal(apiRequests, 3);
  assert.equal((await readMairaSettings()).budgetUsd, 25.01);
  await post({ action: "budget", budgetUsd: null }, 200);
  assert.equal(row.budgetCents, null);
  assert.equal(row.encryptedKey, saved);
  for (const vaultKey of ["", randomBytes(32).toString("hex")]) {
    process.env.TALEPO_MAIRA_VAULT_KEY = vaultKey;
    const config = await readMairaSettings();
    assert.equal(config.locked, true);
    assert.equal(config.apiKey, null);
  }
  process.env.TALEPO_MAIRA_VAULT_KEY = vault;
  row.encryptedKey = saved.slice(0, -3) + "XXX";
  assert.equal((await readMairaSettings()).locked, true);
  auditFails = true;
  await post({ action: "disconnect" }, 503);
  assert.ok(row.encryptedKey);
  auditFails = false;
  await post({ action: "disconnect" }, 200);
  assert.equal((await readMairaSettings()).locked, false);
  assert.equal(row.encryptedKey, null);
  assert.equal(audits.length, 5);
  console.log("PASS Maira settings · MFA, permissions, origin, randomized encryption, fixed model GET, encrypted vault, fail closed and atomic audits");
}
const original = global.fetch;
global.fetch = async (url, options) => {
  apiRequests++;
  assert.equal(String(url), "https://api.openai.com/v1/models/gpt-6-luna");
  assert.equal(options.method, "GET");
  assert.equal(options.cache, "no-store");
  assert.equal(options.redirect, "error");
  assert.equal(options.headers.Authorization, "Bearer " + secret);
  assert.ok(options.signal instanceof AbortSignal);
  if (!available) throw new Error(secret);
  return Response.json({ id: "gpt-6-luna" });
};
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { global.fetch = original; });
