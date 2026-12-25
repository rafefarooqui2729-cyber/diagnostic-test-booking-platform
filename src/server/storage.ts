import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "crypto";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { config } from "./config";
import { ApiError, notFound } from "./http";
import { sha256 } from "./auth";
import { getSupabaseAdmin } from "./supabase";

/** Backends store the SAME encrypted bytes under the SAME opaque keys, so existing
 *  document IDs and storage references remain valid when switching drivers. */
export interface StorageProvider {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const encKey = () => createHash("sha256").update(config.fileKey).digest();

function encrypt(data: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const enc = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]);
}
function decrypt(blob: Buffer): Buffer {
  if (blob.length < 28) throw new Error("Invalid encrypted document");
  const d = createDecipheriv("aes-256-gcm", encKey(), blob.subarray(0, 12));
  d.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([d.update(blob.subarray(28)), d.final()]);
}

/** Strict key format prevents path traversal (local) and unexpected object paths (Supabase). */
export const safeKey = (key: string) => {
  if (!/^(prescriptions|reports)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.bin$/.test(key)) {
    throw new Error("Invalid storage key");
  }
  return key;
};
const safePath = (key: string) => path.join(path.resolve(config.storageDir), safeKey(key));

function isSupabaseNotFound(error: { message?: string; status?: number; statusCode?: number | string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.status === 404 || String(error.statusCode) === "404") return true;
  if (error.code === "NoSuchKey" || error.code === "NotFound") return true;
  return /\bnot found\b/i.test(error.message ?? "");
}

function classifyStorageError(error: { message?: string; status?: number; statusCode?: number | string; code?: string } | null | undefined): { code: string; reason: string; status: number; clientMessage: string } {
  const statusNum = Number(error?.status ?? error?.statusCode ?? 0);
  const code = String(error?.code || error?.statusCode || error?.status || "unknown");
  const msg = error?.message ?? "";
  if (/^PGRST\d+$/i.test(code) || /invalid path specified in request url/i.test(msg)) {
    return { code, reason: "invalid_storage_url", status: 502, clientMessage: "Document storage URL is misconfigured. Please contact the administrator." };
  }
  if (statusNum === 401 || statusNum === 403 || code === "AccessDenied" || code === "InvalidJWT" || /unauthori[sz]ed|invalid.*key|invalid jwt|access denied|row-level security/i.test(msg)) {
    return { code, reason: "auth_or_policy", status: 502, clientMessage: "Document storage authentication failed. Please contact the administrator." };
  }
  if (code === "NoSuchBucket" || /bucket not found/i.test(msg)) {
    return { code, reason: "bucket_missing", status: 502, clientMessage: "Document storage bucket is unavailable. Please contact the administrator." };
  }
  if (statusNum === 415 || code === "InvalidMimeType" || /mime type.*not supported/i.test(msg)) {
    return { code, reason: "mime_rejected", status: 502, clientMessage: "Document storage rejected the encrypted file type. Please contact the administrator." };
  }
  if (statusNum === 413 || code === "EntityTooLarge" || /maximum allowed size|payload too large/i.test(msg)) {
    return { code, reason: "file_too_large", status: 413, clientMessage: "File is too large for document storage." };
  }
  return { code, reason: "provider_error", status: 502, clientMessage: "Document storage is temporarily unavailable" };
}

function logStorageError(op: string, error: { message?: string; status?: number; statusCode?: number | string; code?: string } | null | undefined) {
  const { code, reason } = classifyStorageError(error);
  // Never log object keys, URLs, tokens or patient details.
  console.error(`[storage:supabase] ${op} failed (status=${code}, reason=${reason})`);
}

let warnedUnsetDriver = false;

class LocalEncryptedStorage implements StorageProvider {
  async put(key: string, data: Buffer) {
    const p = safePath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, encrypt(data), { mode: 0o600 });
  }
  async get(key: string) {
    try {
      return decrypt(await readFile(safePath(key)));
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") throw notFound("Document");
      throw err;
    }
  }
  async remove(key: string) {
    await unlink(safePath(key)).catch(() => undefined);
  }
}

/** Private Supabase Storage bucket; only AES-256-GCM ciphertext is ever uploaded.
 *  Delivery is ALWAYS through our authorised API routes, never public bucket URLs. */
export class SupabaseEncryptedStorage implements StorageProvider {
  private bucketApi() {
    return getSupabaseAdmin().storage.from(config.supabaseStorage.bucket);
  }
  async put(key: string, data: Buffer) {
    safeKey(key);
    const encrypted = encrypt(data);
    const { error } = await this.bucketApi().upload(key, new Uint8Array(encrypted), {
      upsert: true, // supports safe replacement of an existing report key
      contentType: "application/octet-stream",
      cacheControl: "3600",
    });
    if (error) {
      logStorageError("upload", error);
      const mapped = classifyStorageError(error);
      throw new ApiError(mapped.status, mapped.clientMessage);
    }
  }
  async get(key: string) {
    safeKey(key);
    const { data, error } = await this.bucketApi().download(key);
    if (isSupabaseNotFound(error)) throw notFound("Document");
    if (error || !data) {
      logStorageError("download", error);
      const mapped = classifyStorageError(error);
      throw new ApiError(mapped.status, mapped.clientMessage);
    }
    return decrypt(Buffer.from(await data.arrayBuffer()));
  }
  async remove(key: string) {
    safeKey(key);
    // Best-effort cleanup: must not mask the original error during failure recovery.
    const res = await this.bucketApi().remove([key]).catch(() => ({ error: { code: "network_error", message: "network error" } }));
    if (res?.error) logStorageError("remove", res.error);
  }
}

const local = new LocalEncryptedStorage();
const supabase = new SupabaseEncryptedStorage();
const active = (): StorageProvider => {
  if (config.isProd && !process.env.STORAGE_DRIVER?.trim() && !warnedUnsetDriver) {
    warnedUnsetDriver = true;
    console.warn("[storage] STORAGE_DRIVER is not set in production; defaulting to local disk (ephemeral on Render). Set STORAGE_DRIVER=supabase for Supabase Storage.");
  }
  return config.storageDriver === "supabase" ? supabase : local;
};

export const storage: StorageProvider = {
  put: (key, data) => active().put(key, data),
  get: (key) => active().get(key),
  remove: (key) => active().remove(key),
};
export const newStorageKey = (folder: "prescriptions" | "reports") => `${folder}/${randomUUID()}.bin`;

const ALLOWED: Record<string, { mime: string; aliases?: string[]; sig: (b: Buffer) => boolean }> = {
  jpg: { mime: "image/jpeg", aliases: ["image/jpg", "image/pjpeg"], sig: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: "image/jpeg", aliases: ["image/jpg", "image/pjpeg"], sig: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: "image/png", sig: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  pdf: { mime: "application/pdf", sig: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
};

export interface ValidatedUpload {
  buffer: Buffer;
  mime: string;
  name: string;
  size: number;
  sha256: string;
}

/** Validates extension, declared MIME, size and file signature (magic bytes). */
export async function validateUpload(file: unknown): Promise<ValidatedUpload> {
  if (!file || typeof file === "string" || typeof (file as File).arrayBuffer !== "function") {
    throw new ApiError(422, "A file is required", [{ field: "file", message: "Select a JPG, PNG or PDF file" }]);
  }
  const f = file as File;
  if (f.size === 0) throw new ApiError(422, "The uploaded file is empty");
  if (f.size > config.maxUploadBytes) {
    throw new ApiError(413, `File is too large. Maximum size is ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB`);
  }
  const rawName = f.name.trim();
  const ext = (rawName.split(".").pop() || "").toLowerCase().trim();
  const rule = ALLOWED[ext];
  if (!rule) throw new ApiError(415, "Unsupported file type. Allowed: JPG, JPEG, PNG, PDF");
  const declaredMime = f.type.trim().toLowerCase();
  const mimeOk = !declaredMime || declaredMime === rule.mime || Boolean(rule.aliases?.includes(declaredMime));
  if (!mimeOk) throw new ApiError(415, "File content type does not match its extension");
  const buffer = Buffer.from(await f.arrayBuffer());
  if (!rule.sig(buffer)) throw new ApiError(415, "File contents do not match the declared file type");
  const name = rawName.replace(/[^\w.\- ]+/g, "_").slice(0, 120).trim() || `upload.${ext}`;
  return { buffer, mime: rule.mime, name, size: buffer.length, sha256: sha256(buffer) };
}

export function fileResponse(buf: Buffer, mime: string, name: string, download: boolean) {
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(buf.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    },
  });
}
