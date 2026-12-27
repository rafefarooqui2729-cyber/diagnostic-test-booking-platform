import { spawnSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { authTokens, invoices, orders, payments } from "@/db/schema";
import { POST as uploadRx } from "@/app/api/v1/prescriptions/route";
import { POST as reportUpload } from "@/app/api/v1/admin/orders/[id]/report/route";
import { GET as reportGet } from "@/app/api/v1/orders/[id]/report/route";
import { GET as invoiceGet } from "@/app/api/v1/orders/[id]/invoice/route";
import { POST as forgot } from "@/app/api/v1/auth/forgot-password/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as reset } from "@/app/api/v1/auth/reset-password/route";
import { POST as webhook } from "@/app/api/v1/payments/webhook/route";
import { GET as exportCsv } from "@/app/api/v1/admin/export/route";
import { hmacHex } from "@/server/services/payments";
import { newStorageKey, storage, validateUpload } from "@/server/storage";
import { resetDatabase, seedDemo } from "@/server/seed";
import { call, loginAs, pdfBuffer, rxForm } from "./helpers";

let seeded: Awaited<ReturnType<typeof seedDemo>>;
let patient: string, patient2: string, admin: string, staff: string, superAdmin: string;
const WH_SECRET = "unit-test-webhook-secret";

beforeAll(async () => {
  await resetDatabase();
  seeded = await seedDemo();
  [patient, patient2, admin, staff, superAdmin] = await Promise.all([
    loginAs("patient@example.com"), loginAs("patient2@example.com"),
    loginAs("admin@example.com"), loginAs("staff@example.com"), loginAs("superadmin@example.com"),
  ]);
});
afterAll(async () => {
  await pool.end();
});

describe("private file privacy and encrypted storage", () => {
  it("encrypts files at rest, rejects traversal keys, and validates magic bytes", async () => {
    const key = newStorageKey("reports");
    const data = pdfBuffer("storage-integrity");
    await storage.put(key, data);
    const onDisk = await import("node:fs/promises").then((fs) => fs.readFile(`${process.env.STORAGE_DIR}/${key}`));
    expect(onDisk.equals(data)).toBe(false); // never stored plaintext
    expect((await storage.get(key)).equals(data)).toBe(true);
    await expect(storage.get("../../etc/passwd")).rejects.toThrow("Invalid storage key");
    await expect(storage.get("prescriptions/not-a-uuid.bin")).rejects.toThrow("Invalid storage key");
    await storage.remove(key);

    const valid = await validateUpload(new File([new Uint8Array(data)], " prescription.pdf ", { type: "application/pdf" }));
    expect(valid.mime).toBe("application/pdf");
    expect(valid.name).toBe("prescription.pdf");
    await expect(validateUpload(new File(["<script>alert(1)</script>"], "x.pdf", { type: "application/pdf" }))).rejects.toMatchObject({ status: 415 });
    await expect(validateUpload(new File([new Uint8Array(data)], "x.exe", { type: "application/pdf" }))).rejects.toMatchObject({ status: 415 });
  });

  it("rejects oversized multipart bodies before buffering when Content-Length is declared", async () => {
    const form = rxForm();
    const r = await call(uploadRx, {
      cookie: patient,
      form,
      headers: { "content-length": String(20 * 1024 * 1024) },
    });
    expect(r.status).toBe(413);
    expect(r.body.message).toMatch(/too large/i);
  });

  it("protects reports until released and limits access to owner and lab admins", async () => {
    const unreleasedOrder = seeded.o1.id; // staff_assigned
    const rf = new FormData();
    rf.set("file", new File([new Uint8Array(pdfBuffer("lab-report"))], "report.pdf", { type: "application/pdf" }));
    expect((await call(reportUpload, { cookie: staff, params: { id: unreleasedOrder }, form: rf })).status).toBe(403);
    expect((await call(reportUpload, { cookie: admin, params: { id: unreleasedOrder }, form: rf })).status).toBe(200);

    expect((await call(reportGet, { cookie: patient, params: { id: unreleasedOrder } })).status).toBe(403);
    expect((await call(reportGet, { cookie: admin, params: { id: unreleasedOrder } })).status).toBe(200);
    expect((await call(reportGet, { cookie: patient2, params: { id: unreleasedOrder } })).status).toBe(404);
    expect((await call(reportGet, { cookie: staff, params: { id: unreleasedOrder } })).status).toBe(403);
    expect((await call(reportGet, { params: { id: unreleasedOrder } })).status).toBe(401);

    // o2 is completed; upload and release its report
    const releasedOrder = seeded.o2.id;
    const rf2 = new FormData();
    rf2.set("file", new File([new Uint8Array(pdfBuffer("released-report"))], "final.pdf", { type: "application/pdf" }));
    expect((await call(reportUpload, { cookie: admin, params: { id: releasedOrder }, form: rf2 })).status).toBe(200);
    await db.update(orders).set({ status: "report_ready" }).where(eq(orders.id, releasedOrder));

    const ok = await call(reportGet, { cookie: patient, params: { id: releasedOrder } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
    expect(ok.headers.get("content-security-policy")).toContain("sandbox");
    expect((await call(reportGet, { cookie: patient2, params: { id: releasedOrder } })).status).toBe(404);
    expect((await call(reportGet, { cookie: staff, params: { id: releasedOrder } })).status).toBe(403);
  });
});

describe("invoice integrity", () => {
  it("is idempotent, matches the order total, and is denied for other patients or cancelled orders", async () => {
    const [o] = await db.select().from(orders).where(eq(orders.id, seeded.o2.id));
    const first = await call(invoiceGet, { cookie: patient, params: { id: o.id } });
    const second = await call(invoiceGet, { cookie: patient, params: { id: o.id } });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(String(first.body)).toBe(String(second.body));
    expect(String(first.body)).toContain(`INV-${o.reference.replace(/^DX-/, "")}`);
    expect(String(first.body)).toContain(`₹${o.total}`);
    const invs = await db.select().from(invoices).where(eq(invoices.orderId, o.id));
    expect(invs).toHaveLength(1);
    expect(invs[0].total).toBe(o.total);
    expect((await call(invoiceGet, { cookie: patient2, params: { id: o.id } })).status).toBe(404);
    expect((await call(invoiceGet, { cookie: staff, params: { id: o.id } })).status).toBe(403);

    await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, seeded.o1.id));
    expect((await call(invoiceGet, { cookie: patient, params: { id: seeded.o1.id } })).status).toBe(409);
  });
});

describe("concurrency and single-use guarantees", () => {
  it("claims a webhook event atomically under concurrent delivery", async () => {
    const [order] = await db.select().from(orders).where(eq(orders.id, seeded.o2.id));
    const [p] = await db.insert(payments).values({
      reference: "PAY-CONC-1", orderId: order.id, userId: seeded.patient.id,
      method: "online", provider: "razorpay", status: "initiated",
      amount: order.total, providerOrderId: "order_conc_1",
    }).returning();
    const raw = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_conc_1", order_id: "order_conc_1", amount: order.total * 100 } } } });
    const headers = { "x-razorpay-signature": hmacHex(WH_SECRET, raw), "x-razorpay-event-id": "evt_conc_1" };
    const req = () => webhook(new Request("http://localhost/api/v1/payments/webhook", { method: "POST", body: raw, headers }), { params: Promise.resolve({}) });
    const [a, b] = await Promise.all([req(), req()]);
    const bodies = await Promise.all([a.json(), b.json()]);
    expect(bodies.filter((x: { message: string }) => x.message === "Processed")).toHaveLength(1);
    expect(bodies.filter((x: { message: string }) => /Duplicate/.test(x.message))).toHaveLength(1);
    const [after] = await db.select().from(payments).where(eq(payments.id, p.id));
    expect(after.status).toBe("paid");
  });

  it("consumes a password reset token only once under concurrent submissions", async () => {
    const f = await call(forgot, { body: { email: "patient2@example.com" } });
    expect(f.status).toBe(200);
    const token = new URL(f.body.data.devLink).searchParams.get("token")!;
    const [a, b] = await Promise.all([
      call(reset, { body: { token, password: "C0ncurren!Pass1" } }),
      call(reset, { body: { token, password: "C0ncurren!Pass2" } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
    const winners = await Promise.all([
      call(login, { body: { email: "patient2@example.com", password: "C0ncurren!Pass1" } }),
      call(login, { body: { email: "patient2@example.com", password: "C0ncurren!Pass2" } }),
    ]);
    expect(winners.map((r) => r.status).sort()).toEqual([200, 401]);
  });
});

describe("administrative boundaries", () => {
  it("restricts security audit export to super admins and blocks invalid export types", async () => {
    expect((await call(exportCsv, { cookie: admin, query: "?type=audit" })).status).toBe(400);
    expect((await call(exportCsv, { cookie: superAdmin, query: "?type=audit" })).status).toBe(200);
    expect((await call(exportCsv, { cookie: admin, query: "?type=drop_table" })).status).toBe(400);
  });

  it("blocks demo logins and password resets when NODE_ENV=production", async () => {
    const env = process.env as Record<string, string | undefined>;
    const prev = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      const r = await call(login, { body: { email: "patient@example.com", password: "Demo@12345" } });
      expect(r.status).toBe(403);
      const before = (await db.select().from(authTokens)).length;
      const f = await call(forgot, { body: { email: "patient@example.com" } });
      expect(f.status).toBe(200);
      expect((await db.select().from(authTokens)).length).toBe(before);
    } finally {
      env.NODE_ENV = prev;
    }
  });

  it("refuses to seed demo accounts when NODE_ENV=production without explicit override", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "production" };
    delete env.ALLOW_DEMO_SEED;
    const r = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/server/seed/run.ts"], { env, encoding: "utf8", timeout: 30000 });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Refusing to seed demo accounts in production");
    const r2 = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/server/seed/run.ts", "--accounts-only"], { env, encoding: "utf8", timeout: 30000 });
    expect(r2.status).toBe(1);
    expect(r2.stderr).toContain("Refusing to seed demo accounts in production");
  });
});
