import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { orders, prescriptions, tests } from "@/db/schema";
import { GET as rxGet } from "@/app/api/v1/prescriptions/[id]/route";
import { GET as rxFile } from "@/app/api/v1/prescriptions/[id]/file/route";
import { POST as rxCancel } from "@/app/api/v1/prescriptions/[id]/cancel/route";
import { GET as orderGet } from "@/app/api/v1/orders/[id]/route";
import { POST as orderCancel } from "@/app/api/v1/orders/[id]/cancel/route";
import { GET as invoice } from "@/app/api/v1/orders/[id]/invoice/route";
import { GET as staffBooking } from "@/app/api/v1/staff/bookings/[id]/route";
import { POST as staffStatus } from "@/app/api/v1/staff/bookings/[id]/status/route";
import { PATCH as testPatch } from "@/app/api/v1/admin/tests/[id]/route";
import { POST as adminTests } from "@/app/api/v1/admin/tests/route";
import { POST as createUser } from "@/app/api/v1/admin/users/route";
import { PATCH as patchUser } from "@/app/api/v1/admin/users/[id]/route";
import { GET as adminOrder } from "@/app/api/v1/admin/orders/[id]/route";
import { GET as listAdminUsers } from "@/app/api/v1/admin/users/route";
import { resetDatabase, seedDemo } from "@/server/seed";
import { call, loginAs, userId } from "./helpers";

let seeded: Awaited<ReturnType<typeof seedDemo>>;
beforeAll(async () => {
  await resetDatabase();
  seeded = await seedDemo();
});
afterAll(async () => {
  await pool.end();
});

describe("IDOR / ownership", () => {
  it("patient cannot read, download or cancel another patient's prescription", async () => {
    const other = await loginAs("patient2@example.com");
    const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.userId, seeded.patient.id));
    expect((await call(rxGet, { cookie: other, params: { id: rx.id } })).status).toBe(404);
    expect((await call(rxFile, { cookie: other, params: { id: rx.id } })).status).toBe(404);
    expect((await call(rxCancel, { cookie: other, params: { id: rx.id }, method: "POST" })).status).toBe(404);
  });

  it("owner can fetch the file (private, no-store) and unauthenticated users cannot", async () => {
    const owner = await loginAs("patient@example.com");
    const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.userId, seeded.patient.id));
    const ok = await call(rxFile, { cookie: owner, params: { id: rx.id } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect((await call(rxFile, { params: { id: rx.id } })).status).toBe(401);
  });

  it("staff cannot open prescription files", async () => {
    const staff = await loginAs("staff@example.com");
    const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.userId, seeded.patient.id));
    expect((await call(rxFile, { cookie: staff, params: { id: rx.id } })).status).toBe(403);
  });

  it("patient cannot access another patient's order or invoice", async () => {
    const other = await loginAs("patient2@example.com");
    expect((await call(orderGet, { cookie: other, params: { id: seeded.o1.id } })).status).toBe(404);
    expect((await call(invoice, { cookie: other, params: { id: seeded.o2.id } })).status).toBe(404);
    expect((await call(orderCancel, { cookie: other, params: { id: seeded.o1.id }, body: { reason: "just because" } })).status).toBe(404);
  });

  it("patient order view never exposes admin notes or internal fields", async () => {
    await db.update(orders).set({ adminNotes: "INTERNAL-SECRET" }).where(eq(orders.id, seeded.o1.id));
    const owner = await loginAs("patient@example.com");
    const r = await call(orderGet, { cookie: owner, params: { id: seeded.o1.id } });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain("INTERNAL-SECRET");
  });

  it("malformed ids are rejected, not executed", async () => {
    const owner = await loginAs("patient@example.com");
    const r = await call(orderGet, { cookie: owner, params: { id: "1' OR '1'='1" } });
    expect(r.status).toBe(422);
  });
});

describe("role-based access", () => {
  it("staff can see only their assigned bookings", async () => {
    const staff2 = await loginAs("staff2@example.com");
    expect((await call(staffBooking, { cookie: staff2, params: { id: seeded.o1.id } })).status).toBe(404);
    expect((await call(staffStatus, { cookie: staff2, params: { id: seeded.o1.id }, body: { action: "on_the_way" } })).status).toBe(404);
    const staff = await loginAs("staff@example.com");
    const mine = await call(staffBooking, { cookie: staff, params: { id: seeded.o1.id } });
    expect(mine.status).toBe(200);
    expect(JSON.stringify(mine.body)).not.toMatch(/"total"|"subtotal"|unitPrice|email/); // no financial / unrelated PII
  });

  it("staff cannot use admin APIs or change catalog pricing", async () => {
    const staff = await loginAs("staff@example.com");
    const [t] = await db.select().from(tests).limit(1);
    expect((await call(testPatch, { cookie: staff, method: "PATCH", params: { id: t.id }, body: { price: 1 } })).status).toBe(403);
    expect((await call(adminOrder, { cookie: staff, params: { id: seeded.o1.id } })).status).toBe(403);
    const patient = await loginAs("patient@example.com");
    expect((await call(adminTests, { cookie: patient, body: {} })).status).toBe(403);
  });

  it("admin can change prices and the change is audited", async () => {
    const admin = await loginAs("admin@example.com");
    const [t] = await db.select().from(tests).limit(1);
    const r = await call(testPatch, { cookie: admin, method: "PATCH", params: { id: t.id }, body: { price: t.price + 10 } });
    expect(r.status).toBe(200);
    const rows = await db.execute(`select action from audit_logs where action = 'catalog.price_change'`);
    expect(rows.rows.length).toBeGreaterThan(0);
  });

  it("lab admin cannot create admins or promote anyone to super admin", async () => {
    const admin = await loginAs("admin@example.com");
    const body = { name: "Evil Admin", email: "evil@example.com", password: "Str0ng!Passw0rd", role: "super_admin" };
    expect((await call(createUser, { cookie: admin, body })).status).toBe(403);
    expect((await call(createUser, { cookie: admin, body: { ...body, role: "admin" } })).status).toBe(403);
    expect((await call(createUser, { cookie: admin, body: { ...body, role: "staff" } })).status).toBe(201);
    const pid = await userId("patient@example.com");
    expect((await call(patchUser, { cookie: admin, method: "PATCH", params: { id: pid }, body: { role: "super_admin" } })).status).toBe(403);
    expect((await call(patchUser, { cookie: admin, method: "PATCH", params: { id: seeded.superAdmin.id }, body: { status: "disabled" } })).status).toBe(403);
    const list = await call(listAdminUsers, { cookie: admin });
    expect(JSON.stringify(list.body)).not.toContain("superadmin@example.com");
  });

  it("users cannot promote themselves; super admin can manage roles", async () => {
    const patient = await loginAs("patient@example.com");
    const pid = await userId("patient@example.com");
    expect((await call(patchUser, { cookie: patient, method: "PATCH", params: { id: pid }, body: { role: "super_admin" } })).status).toBe(403);
    const sa = await loginAs("superadmin@example.com");
    expect((await call(patchUser, { cookie: sa, method: "PATCH", params: { id: seeded.superAdmin.id }, body: { role: "patient" } })).status).toBe(403); // not self
    const r = await call(patchUser, { cookie: sa, method: "PATCH", params: { id: seeded.staff.id }, body: { role: "admin" } });
    expect(r.status).toBe(200);
  });
});
