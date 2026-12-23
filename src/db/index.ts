import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

function poolMax() {
  const n = Number(process.env.DATABASE_POOL_MAX);
  return Number.isFinite(n) && n > 0 ? Math.min(50, Math.floor(n)) : 10;
}

function sslConfig() {
  const explicitSsl = process.env.DATABASE_SSL === "true";
  const urlRequiresSsl = /[?&]sslmode=(require|verify-ca|verify-full)\b/i.test(databaseUrl ?? "");
  const rejectUnauthorized = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false";
  // Honor DATABASE_SSL=true, or explicit DATABASE_SSL_REJECT_UNAUTHORIZED=false with sslmode=require.
  if (explicitSsl || (urlRequiresSsl && !rejectUnauthorized)) {
    return { ssl: { rejectUnauthorized } };
  }
  return {};
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: databaseUrl,
    max: poolMax(),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...sslConfig(),
  });

globalForDb.__arenaNextJsPostgresqlPool = pool;

export const db = drizzle(pool);
