/** Server-only Supabase admin client for private Storage access.
 * Supports BOTH legacy JWT `service_role` keys and newer `sb_secret_...` API keys.
 * Uses the secret credential exclusively on the server; never imported by client components. */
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

export type SupabaseKeyKind = "secret" | "legacy_jwt" | "publishable" | "unknown";

/** Classifies a Supabase API key without ever logging or returning its value. */
export function classifySupabaseKey(key: string): SupabaseKeyKind {
  if (key.startsWith("sb_secret_")) return "secret";
  if (key.startsWith("sb_publishable_")) return "publishable";
  if (key.split(".").length === 3 && key.startsWith("eyJ")) return "legacy_jwt";
  return "unknown";
}

/** Creates a fetch wrapper that sends new-format `sb_secret_...` keys ONLY in `apikey`
 *  (never as `Authorization: Bearer sb_secret_...`), fixing Storage compatibility in supabase-js. */
export function createSecretKeyFetch(secretKey: string, baseFetch: typeof fetch = fetch): typeof fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("apikey", secretKey);
    const auth = headers.get("Authorization");
    if (auth === `Bearer ${secretKey}`) {
      headers.delete("Authorization");
    }
    return baseFetch(input, { ...init, headers });
  };
}

const SUPABASE_SERVICE_PATH_RE = /^\/(?:rest|storage|auth|functions|graphql|realtime)\/v1(?:\/.*)?$/i;

let warnedSubpath = false;

/** Normalizes SUPABASE_URL to the bare project origin so supabase-js always targets
 *  `/storage/v1/object/...` and never accidentally hits PostgREST (`/rest/v1/...` -> PGRST125).
 *  Never includes the raw URL or any secret in thrown errors or warnings. */
export function normalizeSupabaseProjectUrl(rawUrl: string, isProd: boolean): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiError(503, "Private document storage URL is invalid");
  }
  if (parsed.protocol !== "https:" && (isProd || parsed.protocol !== "http:")) {
    throw new ApiError(
      503,
      isProd ? "Private document storage requires HTTPS in production" : "Private document storage URL must use HTTP or HTTPS",
    );
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new ApiError(503, "Private document storage URL must not contain credentials, query parameters, or fragments");
  }
  if (parsed.pathname === "/" || parsed.pathname === "") {
    return parsed.origin;
  }
  if (SUPABASE_SERVICE_PATH_RE.test(parsed.pathname)) {
    if (!warnedSubpath) {
      warnedSubpath = true;
      console.warn("[storage:supabase] SUPABASE_URL included a service path suffix; using the base project origin instead. Remove /rest/v1 or /storage/v1 from SUPABASE_URL.");
    }
    return parsed.origin;
  }
  throw new ApiError(503, "Private document storage URL must be the base Supabase project URL");
}

let cached: SupabaseAdminClient | null = null;
let cachedKey = "";

/** Returns a lazily created server-side admin client (no session persistence, no token refresh). */
export function getSupabaseAdmin(): SupabaseAdminClient {
  const { url, serviceRoleKey, bucket } = config.supabaseStorage;
  if (!url || !serviceRoleKey || !bucket) {
    throw new ApiError(503, "Private document storage is not configured");
  }
  const projectUrl = normalizeSupabaseProjectUrl(url, config.isProd);
  const keyKind = classifySupabaseKey(serviceRoleKey);
  if (keyKind === "publishable") {
    throw new ApiError(503, "Private document storage requires a server-side secret key, not a publishable key");
  }
  const signature = `${projectUrl}:${serviceRoleKey}`;
  if (cached && cachedKey === signature) return cached;
  cached = createClient(projectUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: { "x-client-info": "carepoint-server" },
      ...(keyKind === "secret" ? { fetch: createSecretKeyFetch(serviceRoleKey) } : {}),
    },
  }) as unknown as SupabaseClient as unknown as SupabaseAdminClient;
  cachedKey = signature;
  return cached;
}

/** Clears the cached client when environment configuration changes (used by tests). */
export function resetSupabaseClientCache() {
  cached = null;
  cachedKey = "";
  warnedSubpath = false;
}
