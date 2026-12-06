import "server-only";
import { createHash } from "node:crypto";
import path from "node:path";
import { Pool } from "pg";
import type { Conversation } from "./conversation";
import { ConversationStore, type ConversationRepository } from "./conversation-store";
import { PostgresConversationStore } from "./postgres-conversation-store";
import { requestDatabaseConfig } from "./request-database-config";

function resolveSessionFallbackUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = [
    env.TALEPO_REQUEST_DATABASE_URL?.trim(),
    env.DIRECT_URL?.trim(),
    env.DATABASE_URL?.trim(),
  ].find((candidate) => candidate && !/[<>\[\]]/.test(candidate));
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.port === "6543") url.port = "5432";
    url.searchParams.delete("pgbouncer");
    return url.toString();
  } catch {
    return raw
      .replace("?pgbouncer=true", "")
      .replace("&pgbouncer=true", "")
      .replace(":6543/", ":5432/");
  }
}

const globalStore = globalThis as unknown as { requestStatePool?: { fingerprint: string; pool: Pool } };
export function requestConversationRepository(): ConversationRepository<Conversation> {
  const kind = process.env.TALEPO_REQUEST_STORE;
  if (kind === "postgres" || (!kind && process.env.NODE_ENV === "production")) {
    let config: ReturnType<typeof requestDatabaseConfig>;
    try {
      config = requestDatabaseConfig(process.env);
    } catch {
      const fallbackUrl = resolveSessionFallbackUrl(process.env);
      if (!fallbackUrl) throw new Error("request_database_not_configured");
      config = {
        connectionString: fallbackUrl,
        max: 3,
        connectionTimeoutMillis: 8000,
        idleTimeoutMillis: 15_000,
        application_name: "talepo-request-state",
        query_timeout: 15_000,
      };
    }
    const fingerprint = createHash("sha256").update(JSON.stringify(config)).digest("hex");
    const cached = globalStore.requestStatePool;
    if (cached && cached.fingerprint !== fingerprint) throw new Error("request_database_configuration_changed_restart_required");
    const pool = cached?.pool ?? new Pool(config);
    if (!cached) { pool.on("error", () => { /* Errors are surfaced as generic service failures, never raw pg credentials. */ }); globalStore.requestStatePool = { fingerprint, pool }; }
    return new PostgresConversationStore<Conversation>(pool);
  }
  if (kind && kind !== "file") throw new Error("request_store_invalid");
  if (process.env.NODE_ENV === "production") throw new Error("persistent_request_database_required");
  return new ConversationStore<Conversation>(path.resolve(process.env.TALEPO_REQUEST_STATE_DIR || path.join(process.cwd(), ".data", "request-assistant")));
}
