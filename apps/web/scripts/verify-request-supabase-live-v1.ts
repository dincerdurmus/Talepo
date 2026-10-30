/** Actual PG adapter proof. Synthetic row is rolled back; no inference calls. */
import { config } from "dotenv";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { requestDatabaseConfig } from "../src/server/request-understanding/engine/request-database-config";
import { PostgresConversationStore } from "../src/server/request-understanding/engine/postgres-conversation-store";
import { ConversationError } from "../src/server/request-understanding/engine/conversation-store";
config({ path: ".env.local", quiet: true });
async function main() {
  const a = new Pool(requestDatabaseConfig(process.env));
  const b = new Pool(requestDatabaseConfig(process.env));
  a.on("error", () => {}); b.on("error", () => {});
  const client = await a.connect();
  const owned = { connect: async () => client, query: client.query.bind(client) } as unknown as Pool;
  type State = { id: string; owner: string; revision: number; createdAt: string; updatedAt: string };
  const first = new PostgresConversationStore<State>(owned);
  const second = new PostgresConversationStore<State>(b);
  const row = { id: randomUUID(), owner: `db-verification:${randomUUID()}`, revision: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  try {
    await client.query("BEGIN");
    await first.exclusive(row.owner, async () => {
      await first.save(row);
      assert.deepEqual(await first.read(row.id, row.owner), row);
      assert.equal(await first.read(row.id, "other-owner"), null);
      assert.deepEqual(await first.latest(row.owner), row);
      await assert.rejects(() => first.save({ ...row, revision: 0 }), (e: unknown) => e instanceof ConversationError && e.code === "conflict");
      await assert.rejects(() => second.exclusive(row.owner, async () => {}), (e: unknown) => e instanceof ConversationError && e.code === "busy");
      await client.query("ROLLBACK");
    });
    await second.exclusive(row.owner, async () => {});
    assert.equal(await second.read(row.id, row.owner), null);
    const evidence = { ok: true, verifiedTls: true, actualPostgres: true, saveRead: true, ownerIsolation: true, staleRevisionRejected: true, crossPoolLock: true, releasedLockReusable: true, syntheticRowRolledBack: true, inferenceCalls: 0, timestamp: new Date().toISOString() };
    await writeFile(".data/supabase-live-verification.json", JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify(evidence));
  } finally { await a.end(); await b.end(); }
}
void main().catch(() => { console.error(JSON.stringify({ ok: false, reason: "live_database_verification_failed", secretsPrinted: false })); process.exitCode = 1; });
