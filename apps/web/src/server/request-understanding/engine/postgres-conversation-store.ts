import { AsyncLocalStorage } from "node:async_hooks";
import type { Pool, PoolClient } from "pg";
import { assertId, ConversationError, type ConversationRepository } from "./conversation-store";

type State = { id: string; owner: string; revision: number; createdAt: string; updatedAt: string };
/** Backend-only persistence. Requires a direct/session-mode Postgres connection.
 * The owner lock spans inference, but writes are autocommitted: no long database
 * transaction and no second pool connection needed while a lock is held.
 */
export class PostgresConversationStore<T extends State> implements ConversationRepository<T> {
  private active = new AsyncLocalStorage<{ client: PoolClient; owner: string }>();
  constructor(private pool: Pool) {}
  private executor() { return this.active.getStore()?.client ?? this.pool; }
  async read(id: string, owner: string): Promise<T | null> {
    assertId(id);
    const result = await this.executor().query<{ state: T }>(
      'SELECT "state" FROM public."RequestAssistantConversation" WHERE "id" = $1::uuid AND "owner" = $2', [id, owner]);
    // Ownership is part of the SQL predicate; another owner learns no contents.
    return result.rows[0]?.state ?? null;
  }
  async latest(owner: string): Promise<T | null> {
    const result = await this.executor().query<{ state: T }>(
      'SELECT "state" FROM public."RequestAssistantConversation" WHERE "owner" = $1 ORDER BY "updatedAt" DESC, "id" DESC LIMIT 1', [owner]);
    return result.rows[0]?.state ?? null;
  }
  async save(value: T) {
    assertId(value.id);
    const active = this.active.getStore();
    if (!active || active.owner !== value.owner) throw new ConversationError("invalid");
    const result = await active.client.query(
      `INSERT INTO public."RequestAssistantConversation" ("id", "owner", "revision", "state", "createdAt", "updatedAt")
       VALUES ($1::uuid, $2, $3, $4::jsonb, $5::timestamptz, $6::timestamptz)
       ON CONFLICT ("id") DO UPDATE SET "revision" = EXCLUDED."revision", "state" = EXCLUDED."state", "updatedAt" = EXCLUDED."updatedAt"
       WHERE "RequestAssistantConversation"."owner" = EXCLUDED."owner" AND "RequestAssistantConversation"."revision" <= EXCLUDED."revision"
       RETURNING "id"`,
      [value.id, value.owner, value.revision, JSON.stringify(value), value.createdAt, value.updatedAt]);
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
