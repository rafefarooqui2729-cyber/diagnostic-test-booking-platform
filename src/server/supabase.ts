/** Server-only Supabase admin client for private Storage access.
 * Uses the service-role key exclusively on the server; it is never imported by client components. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "./config";
import { ApiError } from "./http";

export type SupabaseStorageError = {
  message: string;
  status?: number;
  statusCode?: number | string;
  code?: string;
};
export interface SupabaseBucketApi {
  upload(path: string, data: Uint8Array, options?: { upsert?: boolean; contentType?: string; cacheControl?: string }): Promise<{ error: SupabaseStorageError | null }>;
  download(path: string): Promise<{ data: Blob | null; error: SupabaseStorageError | null }>;
  remove(paths: string[]): Promise<{ error: SupabaseStorageError | null }>;
}
export interface SupabaseAdminClient {
  storage: { from(bucket: string): SupabaseBucketApi };
}

let cached: SupabaseAdminClient | null = null;
let cachedKey = "";

/** Returns a lazily created service-role client (no session persistence, no token refresh). */
export function getSupabaseAdmin(): SupabaseAdminClient {
  const { url, serviceRoleKey, bucket } = config.supabaseStorage;
  if (!url || !serviceRoleKey || !bucket) {
    throw new ApiError(503, "Private document storage is not configured");
  }
  if (config.isProd && !url.startsWith("https://")) {
    throw new ApiError(503, "Private document storage requires HTTPS in production");
  }
  const signature = `${url}:${serviceRoleKey}`;
  if (cached && cachedKey === signature) return cached;
  cached = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "x-client-info": "carepoint-server" } },
  }) as unknown as SupabaseClient as unknown as SupabaseAdminClient;
  cachedKey = signature;
  return cached;
}

/** Clears the cached client when environment configuration changes (used by tests). */
export function resetSupabaseClientCache() {
  cached = null;
  cachedKey = "";
}
