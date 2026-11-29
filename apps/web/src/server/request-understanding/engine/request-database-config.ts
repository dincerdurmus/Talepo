import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import type { PoolConfig } from "pg";

/** Never returns or logs a credential to the browser. Session semantics matter:
 * advisory locks are unsafe on Supavisor's transaction-pooling port 6543.
 */
export function requestDatabaseConfig(env: NodeJS.ProcessEnv): PoolConfig {
  const raw = env.TALEPO_REQUEST_DATABASE_URL?.trim() || env.DIRECT_URL?.trim() || env.DATABASE_URL?.trim();
  const expectedRef = env.TALEPO_SUPABASE_PROJECT_REF?.trim();
  if (!raw || !expectedRef || !/^[a-z0-9]{20}$/.test(expectedRef)) throw new Error("request_database_not_configured");
  if (/[<>\[\]]/.test(raw)) throw new Error("request_database_placeholder");
  const url = new URL(raw);
  const host = url.hostname;
  const direct = host === `db.${expectedRef}.supabase.co` && decodeURIComponent(url.username) === "postgres";
  const session = /^(?:aws-[a-z0-9-]+)\.pooler\.supabase\.com$/.test(host) && decodeURIComponent(url.username) === `postgres.${expectedRef}`;
  if (!["postgres:", "postgresql:"].includes(url.protocol) || (!direct && !session) || url.port !== "5432" || url.pathname !== "/postgres" || url.hash) throw new Error("request_database_target_rejected");
  if (!url.password) throw new Error("request_database_password_missing");
  const params = [...url.searchParams.entries()];
  if (params.length !== 1 || params[0][0] !== "sslmode" || params[0][1] !== "verify-full") throw new Error("request_database_verified_tls_required");
  // Keep TLS config out of the connection string so pg cannot replace the
  // explicit verified CA/hostname configuration with URL-derived SSL settings.
  url.search = "";
  let ca: string | undefined;
  const caPath = env.TALEPO_SUPABASE_CA_FILE?.trim();
  if (caPath) {
    const expected = env.TALEPO_SUPABASE_CA_SHA256?.trim().toLowerCase();
    if (!expected || !/^[a-f0-9]{64}$/.test(expected)) throw new Error("request_database_ca_pin_required");
    ca = readFileSync(caPath, "utf8");
    if ((ca.match(/-----BEGIN CERTIFICATE-----/g) ?? []).length !== 1 || ca.includes("PRIVATE KEY")) throw new Error("request_database_ca_invalid");
    const cert = new X509Certificate(ca);
    const actual = createHash("sha256").update(cert.raw).digest("hex");
    const now = Date.now();
    if (!cert.ca || actual !== expected || now < Date.parse(cert.validFrom) || now > Date.parse(cert.validTo)) throw new Error("request_database_ca_invalid");
  } else if (env.TALEPO_SUPABASE_CA_SHA256?.trim()) throw new Error("request_database_ca_missing");
  return { connectionString: url.toString(), ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    max: 3, connectionTimeoutMillis: 8000, idleTimeoutMillis: 15_000, application_name: "talepo-request-state", query_timeout: 15_000 };
}
