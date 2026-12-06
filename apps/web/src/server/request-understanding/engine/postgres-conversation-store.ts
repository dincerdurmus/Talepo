import { AsyncLocalStorage } from "node:async_hooks";
import type { Pool, PoolClient } from "pg";
import { assertId, ConversationError, type ConversationRepository } from "./conversation-store";

type State = { id: string; owner: string; revision: number; createdAt: string; updatedAt: string };

const ENSURE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS public."RequestAssistantConversation" (
    "id" UUID NOT NULL,
    "owner" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "state" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RequestAssistantConversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RequestAssistantConversation_state_identity" CHECK (COALESCE((
      jsonb_typeof("state") = 'object' AND
      "state" ?& ARRAY['id', 'owner', 'revision'] AND
      jsonb_typeof("state"->'id') = 'string' AND
      jsonb_typeof("state"->'owner') = 'string' AND
      jsonb_typeof("state"->'revision') = 'number' AND
      "state"->>'id' = "id"::text AND
      "state"->>'owner' = "owner" AND
      ("state"->>'revision')::integer = "revision" AND "revision" >= 0
    ), false))
);
CREATE INDEX IF NOT EXISTS "RequestAssistantConversation_owner_updatedAt_id_idx"
    ON public."RequestAssistantConversation"("owner", "updatedAt", "id");
`;

const ENSURE_RLS_SQL = `
ALTER TABLE public."RequestAssistantConversation" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."RequestAssistantConversation" FROM PUBLIC;
REVOKE ALL ON TABLE public."RequestAssistantConversation" FROM anon, authenticated;
`;

function isMissingTableError(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: unknown }).code === "42P01",
  );
}

/** Backend-only persistence. Requires a direct/session-mode Postgres connection.
 * The owner lock spans inference, but writes are autocommitted: no long database
 * transaction and no second pool connection needed while a lock is held.
 */
export class PostgresConversationStore<T extends State> implements ConversationRepository<T> {
  private active = new AsyncLocalStorage<{ client: PoolClient; owner: string }>();
  private ensurePromise: Promise<void> | null = null;
  constructor(private pool: Pool) {}
  private executor() { return this.active.getStore()?.client ?? this.pool; }
  private async ensureTable() {
    if (!this.ensurePromise) {
      this.ensurePromise = (async () => {
        await this.executor().query(ENSURE_TABLE_SQL);
        try {
          await this.executor().query(ENSURE_RLS_SQL);
        } catch {
          // Best-effort RLS hardening when the runtime DB role is not table owner.
        }
      })().finally(() => {
        this.ensurePromise = null;
      });
    }
    await this.ensurePromise;
  }
  private async withTable<R>(op: () => Promise<R>): Promise<R> {
    try {
      return await op();
    } catch (error) {
      if (!isMissingTableError(error)) throw error;
      await this.ensureTable();
      return await op();
    }
  }
  async read(id: string, owner: string): Promise<T | null> {
    assertId(id);
    const result = await this.withTable(() =>
      this.executor().query<{ state: T }>(
        'SELECT "state" FROM public."RequestAssistantConversation" WHERE "id" = $1::uuid AND "owner" = $2', [id, owner]),
    );
    // Ownership is part of the SQL predicate; another owner learns no contents.
    return result.rows[0]?.state ?? null;
  }
  async latest(owner: string): Promise<T | null> {
    const result = await this.withTable(() =>
      this.executor().query<{ state: T }>(
        'SELECT "state" FROM public."RequestAssistantConversation" WHERE "owner" = $1 ORDER BY "updatedAt" DESC, "id" DESC LIMIT 1', [owner]),
    );
    return result.rows[0]?.state ?? null;
  }
  async save(value: T) {
    assertId(value.id);
    const active = this.active.getStore();
    if (!active || active.owner !== value.owner) throw new ConversationError("invalid");
    const result = await this.withTable(() =>
      active.client.query(
        `INSERT INTO public."RequestAssistantConversation" ("id", "owner", "revision", "state", "createdAt", "updatedAt")
         VALUES ($1::uuid, $2, $3, $4::jsonb, $5::timestamptz, $6::timestamptz)
         ON CONFLICT ("id") DO UPDATE SET "revision" = EXCLUDED."revision", "state" = EXCLUDED."state", "updatedAt" = EXCLUDED."updatedAt"
         WHERE "RequestAssistantConversation"."owner" = EXCLUDED."owner" AND "RequestAssistantConversation"."revision" <= EXCLUDED."revision"
         RETURNING "id"`,
        [value.id, value.owner, value.revision, JSON.stringify(value), value.createdAt, value.updatedAt]),
    );
    if (result.rowCount !== 1) throw new ConversationError("conflict");
  }
  async exclusive<R>(owner: string, action: () => Promise<R>): Promise<R> {
    // pg advisory locks are re-entrant. Reject nesting rather than leave an
    // extra acquisition on a pooled connection after one unlock.
    if (this.active.getStore()) throw new ConversationError("busy");
    const client = await this.pool.connect();
    const key = `talepo.request-assistant:${owner}`;
    let acquired = false; let destroyed = false;
    // Prevent an unhandled idle-client error while an external inference runs.
    const connectionError = () => { destroyed = true; };
    client.on("error", connectionError);
    try {
      const result = await client.query<{ locked: boolean }>(
        'SELECT pg_try_advisory_lock(hashtextextended($1::text, 271028)) AS locked', [key]);
      acquired = result.rows[0]?.locked === true;
      if (!acquired) throw new ConversationError("busy");
      return await this.active.run({ client, owner }, action);
    } catch (error) {
      if (!(error instanceof ConversationError)) destroyed = true;
      throw error;
    } finally {
      try {
        if (acquired && !destroyed) {
          const result = await client.query<{ unlocked: boolean }>(
            'SELECT pg_advisory_unlock(hashtextextended($1::text, 271028)) AS unlocked', [key]);
          if (result.rows[0]?.unlocked !== true) destroyed = true;
        }
      } catch { destroyed = true; }
      client.removeListener("error", connectionError);
      client.release(destroyed);
    }
  }
}
