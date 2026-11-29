/** Offline adapter/config tests; NOT a live PostgreSQL verification. */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { PostgresConversationStore } from "../src/server/request-understanding/engine/postgres-conversation-store";
import { ConversationError } from "../src/server/request-understanding/engine/conversation-store";
import { requestDatabaseConfig } from "../src/server/request-understanding/engine/request-database-config";

type State = { id: string; owner: string; revision: number; createdAt: string; updatedAt: string };
const ref = "abcdefghijklmnopqrst";
const env = { TALEPO_SUPABASE_PROJECT_REF: ref, TALEPO_REQUEST_DATABASE_URL: `postgresql://postgres.${ref}:test-password@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=verify-full` };
let assertions = 0;
function check(value: unknown) { assert.ok(value); assertions++; }
const config = requestDatabaseConfig(env);
check(config.ssl && typeof config.ssl === "object" && config.ssl.rejectUnauthorized === true);
check(!config.connectionString?.includes("sslmode"));
check(config.max === 3);
for (const change of [
  { TALEPO_SUPABASE_PROJECT_REF: "" },
  { TALEPO_SUPABASE_PROJECT_REF: "zyxwvutsrqponmlkjihg" },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL.replace(":5432/", ":6543/") },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL.replace("verify-full", "require") },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL.replace("verify-full", "disable") },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL + "&sslmode=disable" },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL + "&host=foreign.example" },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL + "&sslrootcert=foreign-path" },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL + "#other" },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL.replace("test-password", "[YOUR-PASSWORD]") },
  { TALEPO_REQUEST_DATABASE_URL: env.TALEPO_REQUEST_DATABASE_URL.replace("aws-0-eu-central-1.pooler.supabase.com", "foreign.example") },
  { TALEPO_SUPABASE_CA_SHA256: "0".repeat(64) },
]) { assert.throws(() => requestDatabaseConfig({ ...env, ...change })); assertions++; }

class MockDatabase {
  rows = new Map<string, State>(); locks = new Map<string, MockClient>(); clients: MockClient[] = [];
  failUnlock = false;
  async connect() { const client = new MockClient(this); this.clients.push(client); return client; }
  async query(sql: string, values: unknown[]) { return this.select(sql, values); }
  select(sql: string, values: unknown[]) {
    assert.ok(sql.includes('WHERE "owner" = $1') || sql.includes('AND "owner" = $2'));
    const owner = values[sql.includes('AND "owner" = $2') ? 1 : 0];
    const rows = [...this.rows.values()].filter((r) => r.owner === owner && (!sql.includes('$1::uuid') || r.id === values[0]));
    rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
    return { rows: rows.slice(0, 1).map((state) => ({ state: structuredClone(state) })), rowCount: Math.min(1, rows.length) };
  }
}
class MockClient extends EventEmitter {
  destroyed = false; released = false;
  constructor(private db: MockDatabase) { super(); }
  async query(sql: string, values: unknown[]) {
    if (sql.includes("pg_try_advisory_lock")) {
      const key = String(values[0]); const locked = !this.db.locks.has(key);
      if (locked) this.db.locks.set(key, this);
      return { rows: [{ locked }] };
    }
    if (sql.includes("pg_advisory_unlock")) {
      if (this.db.failUnlock) throw new Error("simulated connection failure");
      const key = String(values[0]); const unlocked = this.db.locks.get(key) === this;
      if (unlocked) this.db.locks.delete(key);
      return { rows: [{ unlocked }] };
    }
    if (sql.startsWith("INSERT")) {
      assert.ok(sql.includes('"owner" = EXCLUDED."owner"') && sql.includes('"revision" <= EXCLUDED."revision"'));
      const state = JSON.parse(String(values[3])) as State; const old = this.db.rows.get(state.id);
      if (old && (old.owner !== state.owner || old.revision > state.revision)) return { rows: [], rowCount: 0 };
      this.db.rows.set(state.id, structuredClone(state)); return { rows: [{ id: state.id }], rowCount: 1 };
    }
    return this.db.select(sql, values);
  }
  release(destroyed = false) {
    this.released = true; this.destroyed = destroyed;
    if (destroyed) for (const [key, holder] of this.db.locks) if (holder === this) this.db.locks.delete(key);
  }
}
async function main() {
  const db = new MockDatabase(); const pool = db as unknown as Pool;
  const one = new PostgresConversationStore<State>(pool); const two = new PostgresConversationStore<State>(pool);
  const state = { id: randomUUID(), owner: "owner-one", revision: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  await assert.rejects(one.save(state), ConversationError); assertions++;
  await one.exclusive(state.owner, async () => { await one.save(state); check((await one.read(state.id, state.owner))?.id === state.id); });
  check((await two.read(state.id, state.owner))?.id === state.id);
  check(await two.read(state.id, "other-owner") === null);
  check(await two.latest("other-owner") === null);
  check((await two.latest(state.owner))?.id === state.id);
  await one.exclusive(state.owner, async () => {
    await assert.rejects(two.exclusive(state.owner, async () => {}), ConversationError); assertions++;
    await assert.rejects(one.exclusive(state.owner, async () => {}), ConversationError); assertions++;
    await two.exclusive("other-owner", async () => { check(true); });
  });
  check(db.locks.size === 0);
  await one.exclusive("other-owner", async () => { await assert.rejects(one.save({ ...state, owner: "other-owner" }), ConversationError); assertions++; });
  await one.exclusive(state.owner, async () => { await one.save({ ...state, revision: 2 }); await assert.rejects(one.save({ ...state, revision: 1 }), ConversationError); assertions++; });
  check((await two.read(state.id, state.owner))?.revision === 2);
  await assert.rejects(one.exclusive(state.owner, async () => { throw new Error("action failed"); })); assertions++;
  check(db.clients.at(-1)?.destroyed && db.locks.size === 0);
  db.failUnlock = true;
  await one.exclusive(state.owner, async () => {});
  check(db.clients.at(-1)?.destroyed && db.locks.size === 0);
  check(db.clients.every((c) => c.released));
  console.log(JSON.stringify({ ok: true, assertions, liveDatabase: false, inferenceCalls: 0 }));
}
void main().catch(() => { console.error("Request database offline verification failed"); process.exitCode = 1; });
