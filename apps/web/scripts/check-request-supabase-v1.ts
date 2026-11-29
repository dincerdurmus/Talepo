/** Read-only by default. --import-local --apply copies drafts; never applies DDL,
 * never deletes local data, never overwrites a different existing DB state.
 */
import { config } from "dotenv";
import { Pool } from "pg";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { requestDatabaseConfig } from "../src/server/request-understanding/engine/request-database-config";
import { PostgresConversationStore } from "../src/server/request-understanding/engine/postgres-conversation-store";
import { assertId } from "../src/server/request-understanding/engine/conversation-store";
import type { Conversation } from "../src/server/request-understanding/engine/conversation";

config({ path: ".env.local", quiet: true });
async function main() {
  const options = requestDatabaseConfig(process.env);
  const pool = new Pool(options);
  pool.on("error", () => {});
  try {
    const result = await pool.query<{ present: string | null; rls: boolean; anon: boolean; authenticated: boolean }>(
      `SELECT c.oid::regclass::text AS present, c.relrowsecurity AS rls,
       has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS anon,
       has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS authenticated
       FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relname='RequestAssistantConversation'`);
    const table = result.rows[0];
    if (!table) throw new Error("request_database_table_missing");
    if (!table.rls || table.anon || table.authenticated) throw new Error("request_database_table_access_rejected");
    const repo = new PostgresConversationStore<Conversation>(pool);
    const drafts: Conversation[] = [];
    const dir = path.resolve(process.env.TALEPO_REQUEST_STATE_DIR || ".data/request-assistant");
    if (process.argv.includes("--import-local")) {
      for (const name of await readdir(dir)) {
        if (!/^[a-f0-9-]{36}\.json$/i.test(name)) continue;
        const draft = JSON.parse(await readFile(path.join(dir, name), "utf8")) as Conversation;
        assertId(draft.id);
        if (name !== `${draft.id}.json` || typeof draft.owner !== "string" || !draft.owner || !Number.isSafeInteger(draft.revision) || draft.status === "working") throw new Error("request_local_draft_invalid_or_working");
        drafts.push(draft);
      }
      // Preflight the complete set before writing anything.
      for (const draft of drafts) {
        const old = await repo.read(draft.id, draft.owner);
        if (old && JSON.stringify(old) !== JSON.stringify(draft)) {
          // JSONB canonicalizes key order; compare parsed structures below.
          const { isDeepStrictEqual } = await import("node:util");
          if (!isDeepStrictEqual(old, draft)) throw new Error("request_import_existing_state_differs");
        }
      }
    }
    let imported = 0; let existing = 0;
    if (process.argv.includes("--import-local") && process.argv.includes("--apply")) {
      for (const draft of drafts) await repo.exclusive(draft.owner, async () => {
        const old = await repo.read(draft.id, draft.owner);
        if (old) {
          const { isDeepStrictEqual } = await import("node:util");
          if (!isDeepStrictEqual(old, draft)) throw new Error("request_import_existing_state_differs");
          existing++; return;
        }
        await repo.save(draft);
        const { isDeepStrictEqual } = await import("node:util");
        if (!isDeepStrictEqual(await repo.read(draft.id, draft.owner), draft)) throw new Error("request_import_roundtrip_failed");
        imported++;
      });
    }
    console.log(JSON.stringify({ ok: true, verifiedTls: true, rls: true, browserRolesDenied: true,
      localDrafts: drafts.length, imported, alreadyPresent: existing, schemaChanged: false, localFilesDeleted: false, inferenceCalls: 0 }));
  } finally { await pool.end(); }
}
void main().catch((error) => {
  // Never print pg messages, connection strings, owners or user text.
  const reason = error instanceof Error && /^request_[a-z_]+$/.test(error.message) ? error.message : "request_database_unavailable";
  console.error(JSON.stringify({ ok: false, reason, secretsPrinted: false })); process.exitCode = 1;
});
