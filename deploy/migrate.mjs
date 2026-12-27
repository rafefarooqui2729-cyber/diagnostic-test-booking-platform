/** Applies Drizzle-generated SQL migrations in order, once per tag.
 * Runs inside the production image or Render Shell with only runtime dependencies (pg, dotenv).
 * Uses a transaction-scoped advisory lock so it works with PgBouncer / Supabase poolers. */
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const dir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(dir, "../drizzle");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for migrations");

const explicitSsl = process.env.DATABASE_SSL === "true";
const urlRequiresSsl = /[?&]sslmode=(require|verify-ca|verify-full)\b/i.test(url);
const rejectUnauthorized = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false";

const pool = new Pool({
  connectionString: url,
  max: 2,
  connectionTimeoutMillis: 15_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  ...(explicitSsl || (urlRequiresSsl && !rejectUnauthorized) ? { ssl: { rejectUnauthorized } } : {}),
});
pool.on("error", (err) => {
  const code = err && typeof err === "object" && "code" in err ? String(err.code) : "unknown";
  console.error(`[migrate:pool] idle client error (code=${code})`);
});
let client;
try {
  client = await pool.connect();
} catch (e) {
  const code = e && typeof e === "object" && "code" in e ? String(e.code) : "unknown";
  console.error(`[migrate] database connection failed (code=${code}). Check DATABASE_URL (on Render Free, use the Supabase Session Pooler URI with URL-encoded password).`);
  await pool.end().catch(() => {});
  process.exit(1);
}
try {
  await client.query("begin");
  await client.query("select pg_advisory_xact_lock(hashtext('carepoint:schema_migrations'))");
  await client.query(`create table if not exists schema_migrations (
    tag text primary key,
    applied_at timestamptz not null default now()
  )`);
  const journal = JSON.parse(await fs.readFile(path.join(migrationsDir, "meta/_journal.json"), "utf8"));
  const entries = [...journal.entries].sort((a, b) => a.idx - b.idx);
  let applied = 0;
  for (const entry of entries) {
    const { rows } = await client.query("select 1 from schema_migrations where tag = $1", [entry.tag]);
    if (rows.length) continue;
    const sqlText = await fs.readFile(path.join(migrationsDir, `${entry.tag}.sql`), "utf8");
    const statements = sqlText.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
    for (const statement of statements) await client.query(statement);
    await client.query("insert into schema_migrations (tag) values ($1)", [entry.tag]);
    applied++;
    console.log(`[migrate] applied ${entry.tag}`);
  }
  await client.query("commit");
  console.log(`[migrate] done (${applied} applied, ${entries.length - applied} already current)`);
} catch (e) {
  await client.query("rollback").catch(() => {});
  throw e;
} finally {
  client.release();
  await pool.end();
}
