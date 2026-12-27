import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db, pool } from "@/db";
import { auditLogs, prescriptions } from "@/db/schema";
import { POST as uploadRx } from "@/app/api/v1/prescriptions/route";
import { GET as rxFile } from "@/app/api/v1/prescriptions/[id]/file/route";
import { POST as reportUpload } from "@/app/api/v1/admin/orders/[id]/report/route";
import { GET as reportGet } from "@/app/api/v1/orders/[id]/report/route";
import { config } from "@/server/config";
import { classifySupabaseKey, createSecretKeyFetch, getSupabaseAdmin, normalizeSupabaseProjectUrl, resetSupabaseClientCache } from "@/server/supabase";
import { newStorageKey, safeKey, storage, validateUpload } from "@/server/storage";
import { resetDatabase, seedDemo } from "@/server/seed";
import { call, loginAs, pdfBuffer, rxForm } from "./helpers";

const state = vi.hoisted(() => ({
  objects: new Map<string, Buffer>(),
  uploads: [] as { bucket: string; path: string; bytes: Buffer; options: unknown }[],
  removes: [] as string[],
  putError: null as { message: string; status?: number; statusCode?: number | string; code?: string } | null,
  getError: null as { message: string; status?: number; statusCode?: number | string; code?: string } | null,
  removeError: null as { message: string; status?: number; statusCode?: number | string; code?: string } | null,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, data: Uint8Array, options?: unknown) => {
          const bytes = Buffer.from(data);
          state.uploads.push({ bucket, path, bytes, options });
          if (state.putError) return { data: null, error: state.putError };
          state.objects.set(`${bucket}/${path}`, bytes);
          return { data: { path }, error: null };
        },
        download: async (path: string) => {
          if (state.getError) return { data: null, error: state.getError };
          const buf = state.objects.get(`${bucket}/${path}`);
          if (!buf) return { data: null, error: { message: "Object not found", statusCode: 404 } };
          return { data: new Blob([new Uint8Array(buf)]), error: null };
        },
        remove: async (paths: string[]) => {
          state.removes.push(...paths);
          if (state.removeError) return { data: null, error: state.removeError };
          for (const p of paths) state.objects.delete(`${bucket}/${p}`);
          return { data: [], error: null };
        },
      }),
    },
  })),
}));

let seeded: Awaited<ReturnType<typeof seedDemo>>;
const env = process.env as Record<string, string | undefined>;
const saved = { driver: env.STORAGE_DRIVER, url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY, bucket: env.SUPABASE_STORAGE_BUCKET };

function useSupabase() {
  env.STORAGE_DRIVER = "supabase";
  env.SUPABASE_URL = "https://example.supabase.co";
  env.SUPABASE_SERVICE_ROLE_KEY = "server-only-test-role-key";
  env.SUPABASE_STORAGE_BUCKET = "diagnostic-private-files";
  resetSupabaseClientCache();
}
function useLocal() {
  env.STORAGE_DRIVER = "local";
  resetSupabaseClientCache();
}
function clearMock() {
  state.objects.clear();
  state.uploads.length = 0;
  state.removes.length = 0;
  state.putError = null;
  state.getError = null;
  state.removeError = null;
}

beforeAll(async () => {
  await resetDatabase();
  seeded = await seedDemo();
});
afterEach(() => {
  useLocal();
  clearMock();
  vi.restoreAllMocks();
});
afterAll(async () => {
  useLocal();
  Object.assign(env, saved);
  await pool.end();
});

describe("local encrypted disk adapter (regression)", () => {
  it("encrypts at rest, roundtrips, replaces and deletes files; rejects traversal keys", async () => {
    useLocal();
    expect(config.storageDriver).toBe("local");
    const key = newStorageKey("reports");
    const original = pdfBuffer("local-regression");
    await storage.put(key, original);
    const onDisk = await readFile(`${process.env.STORAGE_DIR}/${key}`);
    expect(onDisk.equals(original)).toBe(false);
    expect((await storage.get(key)).equals(original)).toBe(true);

    const replacement = pdfBuffer("local-replacement");
    await storage.put(key, replacement); // replace
    expect((await storage.get(key)).equals(replacement)).toBe(true);

    await storage.remove(key);
    await expect(storage.get(key)).rejects.toMatchObject({ status: 404 });
    await expect(storage.remove(key)).resolves.toBeUndefined(); // idempotent
    expect(() => safeKey("../../etc/passwd")).toThrow("Invalid storage key");
    expect(() => safeKey("prescriptions/not-a-uuid.bin")).toThrow("Invalid storage key");
    expect(() => safeKey("other/00000000-0000-4000-8000-000000000000.bin")).toThrow("Invalid storage key");
    expect(() => safeKey("prescriptions/000000000000000000000000000000000000.bin")).toThrow("Invalid storage key");
  });
});

describe("Supabase encrypted storage adapter", () => {
  it("uploads only AES-256-GCM ciphertext under the private bucket and decrypts it back", async () => {
    useSupabase();
    expect(config.storageDriver).toBe("supabase");
    const key = newStorageKey("prescriptions");
    const original = pdfBuffer("supabase-roundtrip");
    await storage.put(key, original);
    const upload = state.uploads.at(-1)!;
    expect(upload.bucket).toBe("diagnostic-private-files");
    expect(upload.path).toBe(key);
    expect(upload.options).toMatchObject({ upsert: true, contentType: "application/octet-stream" });
    expect(upload.bytes.equals(original)).toBe(false);
    expect(upload.bytes.subarray(0, 5).toString("latin1")).not.toBe("%PDF-");
    expect((await storage.get(key)).equals(original)).toBe(true);

    // Tampered ciphertext fails GCM authentication
    const stored = state.objects.get(`diagnostic-private-files/${key}`)!;
    const tampered = Buffer.from(stored);
    tampered[tampered.length - 1] ^= 0xff;
    state.objects.set(`diagnostic-private-files/${key}`, tampered);
    await expect(storage.get(key)).rejects.toThrow();
  });

  it("supports replacement and deletion", async () => {
    useSupabase();
    const key = newStorageKey("reports");
    await storage.put(key, pdfBuffer("v1"));
    await storage.put(key, pdfBuffer("v2"));
    expect((await storage.get(key)).toString("latin1")).toContain("v2");
    expect(state.uploads.every((u) => u.options && (u.options as { upsert?: boolean }).upsert === true)).toBe(true);
    await storage.remove(key);
    expect(state.removes).toContain(key);
    await expect(storage.get(key)).rejects.toMatchObject({ status: 404 });
  });

  it("maps storage failures to safe API errors and tolerates remove failures", async () => {
    useSupabase();
    const key = newStorageKey("reports");
    state.putError = { message: "network down", statusCode: 500 };
    await expect(storage.put(key, pdfBuffer("fail"))).rejects.toMatchObject({ status: 502 });

    state.putError = null;
    state.getError = { message: "Object not found", statusCode: 404 };
    await expect(storage.get(key)).rejects.toMatchObject({ status: 404 });
    // Real @supabase/storage-js v2 StorageApiError returns string statusCode + numeric status + code
    state.getError = { message: "Object not found", status: 404, statusCode: "404", code: "NoSuchKey" };
    await expect(storage.get(key)).rejects.toMatchObject({ status: 404 });
    state.getError = { message: "No such key", code: "NoSuchKey" };
    await expect(storage.get(key)).rejects.toMatchObject({ status: 404 });
    state.getError = { message: "backend error", status: 500, statusCode: "500" };
    await expect(storage.get(key)).rejects.toMatchObject({ status: 502 });

    state.getError = null;
    state.removeError = { message: "backend error" };
    await expect(storage.remove(key)).resolves.toBeUndefined(); // best-effort cleanup

    // Classified upload error messages (safe, no secrets leaked)
    state.removeError = null;
    state.putError = { message: "Access denied", status: 403, statusCode: "403", code: "AccessDenied" };
    await expect(storage.put(key, pdfBuffer("auth"))).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/authentication/i) });
    state.putError = { message: "Bucket not found", status: 404, statusCode: "404", code: "NoSuchBucket" };
    await expect(storage.put(key, pdfBuffer("bucket"))).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/bucket/i) });
    state.putError = { message: "mime type application/octet-stream is not supported", status: 415, statusCode: "415", code: "InvalidMimeType" };
    await expect(storage.put(key, pdfBuffer("mime"))).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/file type/i) });
    state.putError = { message: "The object exceeded the maximum allowed size", status: 413, statusCode: "413", code: "EntityTooLarge" };
    await expect(storage.put(key, pdfBuffer("big"))).rejects.toMatchObject({ status: 413 });
    state.putError = { message: "Invalid path specified in request URL", status: 400, statusCode: "400", code: "PGRST125" };
    await expect(storage.put(key, pdfBuffer("bad-url"))).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/URL is misconfigured/i) });
  });

  it("normalizes accidental /rest/v1 suffixes on SUPABASE_URL so uploads hit /storage/v1/object/", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(normalizeSupabaseProjectUrl("https://proj.supabase.co", true)).toBe("https://proj.supabase.co");
    expect(normalizeSupabaseProjectUrl("https://proj.supabase.co/", true)).toBe("https://proj.supabase.co");
    expect(normalizeSupabaseProjectUrl("https://proj.supabase.co/rest/v1", true)).toBe("https://proj.supabase.co");
    expect(normalizeSupabaseProjectUrl("https://proj.supabase.co/rest/v1/", true)).toBe("https://proj.supabase.co");
    expect(normalizeSupabaseProjectUrl("https://proj.supabase.co/storage/v1/", true)).toBe("https://proj.supabase.co");
    expect(warnSpy).toHaveBeenCalled();
    expect(String(warnSpy.mock.calls[0]?.[0] ?? "")).not.toContain("proj.supabase.co");

    // Reject arbitrary subpaths, credentials, query strings, and HTTP in production
    expect(() => normalizeSupabaseProjectUrl("https://proj.supabase.co/custom/path", true)).toThrow(/base Supabase project URL/i);
    expect(() => normalizeSupabaseProjectUrl("https://proj.supabase.co?foo=1", true)).toThrow(/query parameters/i);
    expect(() => normalizeSupabaseProjectUrl("https://user:pass@proj.supabase.co", true)).toThrow(/credentials/i);
    expect(() => normalizeSupabaseProjectUrl("not-a-url", true)).toThrow(/invalid/i);
    expect(() => normalizeSupabaseProjectUrl("http://proj.supabase.co", true)).toThrow(/HTTPS/i);

    // End-to-end URL + header check using the real @supabase/supabase-js client
    const actual = await vi.importActual<typeof import("@supabase/supabase-js")>("@supabase/supabase-js");
    let capturedUrl = "";
    let capturedHeaders: Headers | undefined;
    const baseUrl = normalizeSupabaseProjectUrl("https://proj.supabase.co/rest/v1/", true);
    const client = actual.createClient(baseUrl, "sb_secret_test_only", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: createSecretKeyFetch("sb_secret_test_only", async (input, init) => {
          capturedUrl = String(input);
          capturedHeaders = new Headers(init?.headers);
          return new Response(JSON.stringify({ Key: "diagnostic-private-files/prescriptions/ok.bin" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }),
      },
    });
    const key = newStorageKey("prescriptions");
    const { error } = await client.storage.from("diagnostic-private-files").upload(key, new Uint8Array([1, 2, 3]), {
      upsert: true,
      contentType: "application/octet-stream",
    });
    expect(error).toBeNull();
    expect(capturedUrl).toBe(`https://proj.supabase.co/storage/v1/object/diagnostic-private-files/${key}`);
    expect(capturedUrl).not.toContain("/rest/v1");
    expect(capturedHeaders?.get("apikey")).toBe("sb_secret_test_only");
    expect(capturedHeaders?.get("authorization")).toBeNull();
  });

  it("supports sb_secret_ keys safely without Bearer header and rejects sb_publishable_ keys", async () => {
    expect(classifySupabaseKey("sb_secret_test_example")).toBe("secret");
    expect(classifySupabaseKey("sb_publishable_test_example")).toBe("publishable");
    expect(classifySupabaseKey("eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig")).toBe("legacy_jwt");
    expect(classifySupabaseKey("random")).toBe("unknown");

    // Verify custom fetch strips Authorization: Bearer sb_secret_... and keeps apikey
    let captured: Headers | undefined;
    const wrapped = createSecretKeyFetch("sb_secret_demo_only", async (_input, init) => {
      captured = new Headers(init?.headers);
      return new Response("ok");
    });
    await wrapped("https://example.supabase.co/storage/v1/object/diagnostic-private-files/a", {
      headers: { apikey: "sb_secret_demo_only", Authorization: "Bearer sb_secret_demo_only" },
    });
    expect(captured?.get("apikey")).toBe("sb_secret_demo_only");
    expect(captured?.get("authorization")).toBeNull();

    // Reject publishable key for server-side private storage
    useSupabase();
    env.SUPABASE_SERVICE_ROLE_KEY = "sb_publishable_wrong_key";
    resetSupabaseClientCache();
    expect(() => getSupabaseAdmin()).toThrow(/secret key/i);

    // Accept image/jpg alias when JPEG magic bytes are valid, still reject spoofed content
    const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const ok = await validateUpload(new File([new Uint8Array(validJpg)], "rx.jpg", { type: "image/jpg" }));
    expect(ok.mime).toBe("image/jpeg");
    await expect(validateUpload(new File(["not-a-jpg"], "rx.jpg", { type: "image/jpg" }))).rejects.toMatchObject({ status: 415 });
  });

  it("enforces HTTPS SUPABASE_URL and dedicated FILE_ENCRYPTION_KEY in production", async () => {
    const prevNodeEnv = env.NODE_ENV;
    const prevFileKey = env.FILE_ENCRYPTION_KEY;
    try {
      env.NODE_ENV = "production";
      useSupabase();
      env.SUPABASE_URL = "http://insecure.supabase.co";
      resetSupabaseClientCache();
      await expect(storage.put(newStorageKey("reports"), pdfBuffer("http-blocked"))).rejects.toMatchObject({ status: 503 });

      delete env.FILE_ENCRYPTION_KEY;
      expect(() => config.fileKey).toThrow("FILE_ENCRYPTION_KEY");
    } finally {
      env.NODE_ENV = prevNodeEnv;
      env.FILE_ENCRYPTION_KEY = prevFileKey;
      resetSupabaseClientCache();
    }
  });

  it("replaces an existing remote report atomically and deletes the previous encrypted object", async () => {
    useSupabase();
    const admin = await loginAs("admin@example.com");
    const patient = await loginAs("patient@example.com");
    const targetOrder = seeded.o1.id;

    const uploadReport = async (tag: string) => {
      const rf = new FormData();
      rf.set("file", new File([new Uint8Array(pdfBuffer(tag))], `${tag}.pdf`, { type: "application/pdf" }));
      return call(reportUpload, { cookie: admin, params: { id: targetOrder }, form: rf });
    };

    expect((await uploadReport("report-v1")).status).toBe(200);
    const firstKey = state.uploads.at(-1)!.path;
    expect((await uploadReport("report-v2")).status).toBe(200);
    const secondKey = state.uploads.at(-1)!.path;
    expect(secondKey).not.toBe(firstKey);
    expect(state.removes).toContain(firstKey);
    expect(state.objects.has(`diagnostic-private-files/${firstKey}`)).toBe(false);
    expect(state.objects.has(`diagnostic-private-files/${secondKey}`)).toBe(true);

    // Admin can download v2; owner still blocked until status is report_ready/completed
    const dl = await reportGet(
      new Request(`http://localhost/api/v1/orders/${targetOrder}/report`, { headers: { cookie: admin } }),
      { params: Promise.resolve({ id: targetOrder }) },
    );
    expect(dl.status).toBe(200);
    expect(await dl.text()).toContain("report-v2");
    expect((await call(reportGet, { cookie: patient, params: { id: targetOrder } })).status).toBe(403);
  });

  it("allows importing @/db without DATABASE_URL at build time and still validates at runtime", async () => {
    const prev = env.DATABASE_URL;
    const prevPool = (globalThis as { __arenaNextJsPostgresqlPool?: unknown }).__arenaNextJsPostgresqlPool;
    const prevDb = (globalThis as { __arenaNextJsPostgresqlDb?: unknown }).__arenaNextJsPostgresqlDb;
    try {
      delete env.DATABASE_URL;
      delete (globalThis as { __arenaNextJsPostgresqlPool?: unknown }).__arenaNextJsPostgresqlPool;
      delete (globalThis as { __arenaNextJsPostgresqlDb?: unknown }).__arenaNextJsPostgresqlDb;
      vi.resetModules();
      const mod = await import("@/db");
      expect(mod.db).toBeDefined();
      expect(mod.pool).toBeDefined();
      expect(() => mod.getPool()).toThrow("DATABASE_URL is required");
      expect(() => mod.getDb()).toThrow("DATABASE_URL is required");
    } finally {
      env.DATABASE_URL = prev;
      (globalThis as { __arenaNextJsPostgresqlPool?: unknown }).__arenaNextJsPostgresqlPool = prevPool;
      (globalThis as { __arenaNextJsPostgresqlDb?: unknown }).__arenaNextJsPostgresqlDb = prevDb;
    }
  });

  it("handles idle pg.Pool errors without crashing the server and reports safe health diagnostics", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const prevPool = (globalThis as { __arenaNextJsPostgresqlPool?: unknown }).__arenaNextJsPostgresqlPool;
    const prevDb = (globalThis as { __arenaNextJsPostgresqlDb?: unknown }).__arenaNextJsPostgresqlDb;
    try {
      delete (globalThis as { __arenaNextJsPostgresqlPool?: unknown }).__arenaNextJsPostgresqlPool;
      delete (globalThis as { __arenaNextJsPostgresqlDb?: unknown }).__arenaNextJsPostgresqlDb;
      vi.resetModules();
      const mod = await import("@/db");
      const freshPool = mod.getPool();
      expect(freshPool.listenerCount("error")).toBeGreaterThan(0);
      expect(() => freshPool.emit("error", Object.assign(new Error("secret://user:pw@host"), { code: "57P01" }))).not.toThrow();
      const logged = errSpy.mock.calls.map((c) => String(c[0])).join(" ");
      expect(logged).toContain("57P01");
      expect(logged).not.toContain("secret://");
      await freshPool.end();
    } finally {
      (globalThis as { __arenaNextJsPostgresqlPool?: unknown }).__arenaNextJsPostgresqlPool = prevPool;
      (globalThis as { __arenaNextJsPostgresqlDb?: unknown }).__arenaNextJsPostgresqlDb = prevDb;
    }

    const { GET: healthGet } = await import("@/app/api/health/route");
    const res = await healthGet();
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ ok: true, db: "ok" });
    expect(JSON.stringify(body)).not.toMatch(/DATABASE_URL|SUPABASE_SERVICE_ROLE_KEY|postgres(ql)?:\/\/|sb_secret_/i);
  });

  it("verifies SHA-256 integrity of decrypted prescription files on download", async () => {
    useSupabase();
    const patient = await loginAs("patient@example.com");
    const up = await call(uploadRx, { cookie: patient, form: rxForm({ buf: pdfBuffer("integrity-orig") }) });
    expect(up.status).toBe(201);
    const rxId = up.body.data.id as string;

    // Simulate a swapped/corrupted DB hash (even though ciphertext itself decrypts cleanly)
    await db.update(prescriptions).set({ fileSha256: "0".repeat(64) }).where(eq(prescriptions.id, rxId));
    const bad = await call(rxFile, { cookie: patient, params: { id: rxId } });
    expect(bad.status).toBe(500);
    expect(bad.body.message).toMatch(/integrity/i);
  });

  it("enforces document authorisation when the Supabase driver is active", async () => {
    useSupabase();
    const patient = await loginAs("patient@example.com");
    const patient2 = await loginAs("patient2@example.com");
    const staff = await loginAs("staff@example.com");
    const admin = await loginAs("admin@example.com");

    const up = await call(uploadRx, { cookie: patient, form: rxForm({ addressId: undefined }) });
    expect(up.status).toBe(201);
    const rxId = up.body.data.id as string;
    expect(state.uploads).toHaveLength(1);
    expect(state.uploads[0].bytes.toString("latin1")).not.toContain("%PDF-");

    expect((await call(rxFile, { cookie: patient2, params: { id: rxId } })).status).toBe(404);
    expect((await call(rxFile, { cookie: staff, params: { id: rxId } })).status).toBe(403);
    expect((await call(rxFile, { params: { id: rxId } })).status).toBe(401);

    const ownerRes = await rxFile(
      new Request(`http://localhost/api/v1/prescriptions/${rxId}/file`, { headers: { cookie: patient } }),
      { params: Promise.resolve({ id: rxId }) },
    );
    expect(ownerRes.status).toBe(200);
    expect(await ownerRes.text()).toContain("%PDF-");
    expect(ownerRes.headers.get("cache-control")).toContain("no-store");
    expect(ownerRes.headers.get("content-security-policy")).toContain("sandbox");

    expect((await call(rxFile, { cookie: admin, params: { id: rxId } })).status).toBe(200);
    const auditRows = await db.execute(`select count(*)::int c from audit_logs where action = 'prescription.file_view'`);
    expect((auditRows.rows[0] as { c: number }).c).toBeGreaterThan(0);

    // Reports stay private until released, even with remote encrypted storage
    const unreleased = seeded.o1.id;
    const rf = new FormData();
    rf.set("file", new File([new Uint8Array(pdfBuffer("remote-report"))], "r.pdf", { type: "application/pdf" }));
    expect((await call(reportUpload, { cookie: admin, params: { id: unreleased }, form: rf })).status).toBe(200);
    expect((await call(reportGet, { cookie: patient, params: { id: unreleased } })).status).toBe(403);
    expect((await call(reportGet, { cookie: patient2, params: { id: unreleased } })).status).toBe(404);
    expect((await call(reportGet, { cookie: admin, params: { id: unreleased } })).status).toBe(200);
  });

  it("cleans up remote objects when upload or database persistence fails", async () => {
    useSupabase();
    const patient = await loginAs("patient@example.com");
    const before = (await db.select({ c: sql<number>`count(*)::int` }).from(prescriptions))[0].c;

    state.putError = { message: "provider outage" };
    const failUpload = await call(uploadRx, { cookie: patient, form: rxForm() });
    expect(failUpload.status).toBe(502);
    expect((await db.select({ c: sql<number>`count(*)::int` }).from(prescriptions))[0].c).toBe(before);

    state.putError = null;
    vi.spyOn(db, "insert").mockImplementationOnce(() => { throw new Error("Simulated DB failure"); });
    const failedDb = await call(uploadRx, { cookie: patient, form: rxForm({ buf: pdfBuffer("orphan-check") }) });
    expect(failedDb.status).toBe(500);
    expect(state.removes).toHaveLength(1); // orphan ciphertext deleted
    expect(state.objects.size).toBe(0);
  });
});
