/** Against the running local preview. Never sends a valid inference action. */
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3000";
async function main() {
  const state = await fetch(`${base}/api/request-assistant`);
  const data = await state.json();
  assert.equal(state.status, 200);
  assert.equal(data.enabled, true);
  assert.equal(data.localPreview, true);
  assert.deepEqual(Object.keys(data).sort(), ["ok", "enabled", "localPreview", "conversation"].sort());
  assert.ok(!/api_key|reasoning|profileVersion/i.test(JSON.stringify(data)));
  const denied = await fetch(`${base}/api/request-assistant`, { method: "POST", headers: { origin: "https://foreign.example", "content-type": "application/json" }, body: "{}" });
  assert.equal(denied.status, 403);
  const missing = await fetch(`${base}/api/request-assistant`, { method: "POST", body: "{}" });
  assert.equal(missing.status, 403);
  const invalid = await fetch(`${base}/api/request-assistant`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify({ action: "forged_counter", id: "00000000-0000-0000-0000-000000000000", remaining: 99 }) });
  assert.equal(invalid.status, 409);
  const blocked = await fetch(`${base}/api/requests`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: "{}" });
  assert.equal(blocked.status, 409);
  assert.ok((await blocked.json()).message.includes("yayımlanmaz"));
  const categories = await fetch(`${base}/api/categories/active`);
  assert.equal((await categories.json()).preview, true);
  console.log(JSON.stringify({ ok: true, assertions: 10, inferenceCalls: 0, publicationBlocked: true }));
}
void main().catch(() => { console.error("Local HTTP contract verification failed"); process.exitCode = 1; });
