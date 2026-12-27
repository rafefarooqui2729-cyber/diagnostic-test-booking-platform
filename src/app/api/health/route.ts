import { sql } from "drizzle-orm";
import { db } from "@/db";
import { config } from "@/server/config";
import { classifySupabaseKey } from "@/server/supabase";

export const dynamic = "force-dynamic";

function safeDbErrorCode(err: unknown): string {
  const e = err as { code?: unknown; cause?: { code?: unknown }; message?: unknown };
  if (typeof e?.message === "string" && e.message.includes("DATABASE_URL is required")) {
    return "MISSING_DATABASE_URL";
  }
  const raw = e?.code ?? e?.cause?.code;
  if (typeof raw === "string" && /^[A-Z0-9_]{2,32}$/i.test(raw)) return raw;
  return "DB_ERROR";
}

function isStorageConfigured(): boolean {
  if (config.storageDriver !== "supabase") return true;
  const { url, serviceRoleKey, bucket } = config.supabaseStorage;
  if (!url || !serviceRoleKey || !bucket) return false;
  if (config.isProd && !url.startsWith("https://")) return false;
  return classifySupabaseKey(serviceRoleKey) !== "publishable";
}

/** Health + secret-free operational status endpoint (never returns URLs, keys, credentials, or PHI). */
export async function GET() {
  const base = {
    uptimeSeconds: Math.floor(process.uptime()),
    storageDriver: config.storageDriver,
    storageConfigured: isStorageConfigured(),
    emailConfigured: config.smtp.enabled,
  };
  try {
    await db.execute(sql`select 1`);
    return Response.json(
      { ok: true, db: "ok", ...base },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const dbErrorCode = safeDbErrorCode(err);
    console.error(`[health] database check failed (code=${dbErrorCode})`);
    return Response.json(
      { ok: false, db: "error", dbErrorCode, ...base },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
