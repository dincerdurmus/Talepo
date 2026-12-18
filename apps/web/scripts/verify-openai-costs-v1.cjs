// Offline only. Never sends a request or reads an active key into the adapter.
const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
const { readOpenAiProjectCosts } = createLoader()("src/server/admin/openai-costs.ts");

const now = new Date("2026-12-02T01:21:00.000Z");
const start = Date.parse("2026-11-30T21:00:00Z") / 1000;
const end = now.getTime() / 1000;
const project = "proj_talepo_test";
const line = value => ({ object: "organization.costs.result", project_id: project, amount: { value, currency: "usd" } });
const sample = {
  object: "page", has_more: false, next_page: null,
  data: [
    { object: "bucket", start_time: start, end_time: start + 86400, results: [line(1.25), line(0.125)] },
    { object: "bucket", start_time: start + 86400, end_time: end, results: [line(0.005)] },
  ],
};
const unavailable = { status: "unavailable", usd: null };
const unconfigured = { status: "unconfigured", usd: null };
async function main() {
  let calls = 0;
  let request;
  const send = async (url, options) => {
    calls++;
    request = { url: new URL(url), options };
    return Response.json(sample);
  };
  delete process.env.TALEPO_OPENAI_PROJECT_ID;
  delete process.env.TALEPO_OPENAI_COSTS_ADMIN_KEY;
  assert.deepEqual(await readOpenAiProjectCosts(now, send), unconfigured);
  process.env.TALEPO_OPENAI_COSTS_ADMIN_KEY = "fixture-key";
  assert.deepEqual(await readOpenAiProjectCosts(now, send), unconfigured);
  process.env.TALEPO_OPENAI_PROJECT_ID = "proj_bad&project_ids=other";
  assert.deepEqual(await readOpenAiProjectCosts(now, send), unavailable);
  assert.equal(calls, 0);
  process.env.TALEPO_OPENAI_PROJECT_ID = project;
  assert.deepEqual(await readOpenAiProjectCosts(now, send), { status: "available", usd: 1.38 });
  assert.equal(calls, 1);
  const { url, options } = request;
  assert.equal(url.origin + url.pathname, "https://api.openai.com/v1/organization/costs");
  assert.equal(url.searchParams.get("start_time"), String(start));
  assert.equal(url.searchParams.get("end_time"), String(end));
  assert.deepEqual(url.searchParams.getAll("project_ids"), [project]);
  assert.equal(url.searchParams.get("group_by"), "project_id");
  assert.equal(options.headers.Authorization, "Bearer fixture-key");
  assert.equal(options.method, "GET");
  assert.equal(options.redirect, "error");
  assert.equal(options.cache, "no-store");
  assert.ok(options.signal);
  for (const mutate of [
    x => x.has_more = true, x => x.next_page = "next", x => x.data.pop(),
    x => x.data[0].results[0].project_id = "proj_other",
    x => x.data[0].results[0].project_id = null,
    x => x.data[0].results[1].amount.currency = "eur",
    x => x.data[1].results[0].amount.value = "12",
    x => x.data[1].start_time++, x => x.data[0].start_time--,
    x => x.data[0].results = null, x => x.data = [],
  ]) {
    const payload = structuredClone(sample);
    mutate(payload);
    assert.deepEqual(await readOpenAiProjectCosts(now, async () => Response.json(payload)), unavailable);
  }
  const empty = structuredClone(sample);
  empty.data.forEach(day => day.results = []);
  assert.deepEqual(await readOpenAiProjectCosts(now, async () => Response.json(empty)), { status: "available", usd: 0 });
  for (const failure of [
    async () => new Response("not json"), async () => Response.json(sample, { status: 403 }),
    async () => { throw new Error("fixture secret must not escape"); },
  ]) assert.deepEqual(await readOpenAiProjectCosts(now, failure), unavailable);
  console.log("PASS project costs · server credential isolation, Istanbul period, filtered USD, incomplete and unavailable reports");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
