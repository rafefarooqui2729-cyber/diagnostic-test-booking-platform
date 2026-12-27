import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

type Db = NodePgDatabase;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlDb?: Db;
};

function poolMax() {
  const n = Number(process.env.DATABASE_POOL_MAX);
  return Number.isFinite(n) && n > 0 ? Math.min(50, Math.floor(n)) : 10;
}

function sslConfig(databaseUrl: string) {
  const explicitSsl = process.env.DATABASE_SSL === "true";
  const urlRequiresSsl = /[?&]sslmode=(require|verify-ca|verify-full)\b/i.test(databaseUrl);
  const rejectUnauthorized = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false";
  // Honor DATABASE_SSL=true, or explicit DATABASE_SSL_REJECT_UNAUTHORIZED=false with sslmode=require.
  if (explicitSsl || (urlRequiresSsl && !rejectUnauthorized)) {
    return { ssl: { rejectUnauthorized } };
  }
  return {};
}

function createPool(): Pool {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }
  const created = new Pool({
    connectionString: databaseUrl,
    max: poolMax(),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ...sslConfig(databaseUrl),
  });
  // Without an 'error' listener, an idle client disconnect from Supabase Pooler crashes the Node process (502).
  // Log only the error code — never DATABASE_URL, credentials, or query contents.
  created.on("error", (err) => {
    const code = (err as { code?: string })?.code || "unknown";
    console.error(`[db:pool] idle client error (code=${String(code)})`);
  });
  return created;
}

/** Lazily create the shared PostgreSQL pool so Next.js builds never require DATABASE_URL at import time. */
export function getPool(): Pool {
  if (!globalForDb.__arenaNextJsPostgresqlPool) {
    globalForDb.__arenaNextJsPostgresqlPool = createPool();
  }
  return globalForDb.__arenaNextJsPostgresqlPool;
}

/** Lazily create the shared Drizzle client so route modules can be imported during `next build`. */
export function getDb(): Db {
  if (!globalForDb.__arenaNextJsPostgresqlDb) {
    globalForDb.__arenaNextJsPostgresqlDb = drizzle(getPool());
  }
  return globalForDb.__arenaNextJsPostgresqlDb;
}

function lazyProxy<T extends object>(resolve: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      // Never trigger lazy DB init from Promise assimilation checks or build-time introspection.
      if (prop === "then") return undefined;
      const instance = resolve();
      const value = Reflect.get(instance, prop, instance);
      return typeof value === "function" ? value.bind(instance) : value;
    },
    set(_target, prop, value) {
      return Reflect.set(resolve(), prop, value);
    },
    defineProperty(_target, prop, descriptor) {
      return Reflect.defineProperty(resolve(), prop, descriptor);
    },
    deleteProperty(_target, prop) {
      return Reflect.deleteProperty(resolve(), prop);
    },
    has(_target, prop) {
      return prop in resolve();
    },
    ownKeys() {
      return Reflect.ownKeys(resolve());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Object.getOwnPropertyDescriptor(resolve(), prop);
    },
  });
}

export const pool: Pool = lazyProxy(getPool);
export const db: Db = lazyProxy(getDb);
