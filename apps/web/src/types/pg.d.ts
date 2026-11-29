declare module "pg" {
  import { EventEmitter } from "node:events";
  export type PoolConfig = {
    connectionString: string;
    max?: number;
    idleTimeoutMillis?: number;
    connectionTimeoutMillis?: number;
    query_timeout?: number;
    application_name?: string;
    ssl?: boolean | import("node:tls").ConnectionOptions;
  };
  export type QueryResult<Row extends object = Record<string, unknown>> = {
    rows: Row[];
    rowCount: number | null;
  };
  export class Client extends EventEmitter {
    constructor(options: PoolConfig);
    connect(): Promise<void>;
    end(): Promise<void>;
    query<Row extends object = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
  }

  export class PoolClient extends Client {
    release(destroy?: Error | boolean): void;
  }

  export class Pool extends EventEmitter {
    constructor(options: PoolConfig);
    connect(): Promise<PoolClient>;
    query<Row extends object = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
    end(): Promise<void>;
  }
}
