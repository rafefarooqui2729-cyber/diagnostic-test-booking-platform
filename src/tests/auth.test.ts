import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { authTokens, users } from "@/db/schema";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { POST as forgot } from "@/app/api/v1/auth/forgot-password/route";
import { POST as reset } from "@/app/api/v1/auth/reset-password/route";
import { GET as adminStats } from "@/app/api/v1/admin/stats/route";
import { randomToken, sha256 } from "@/server/auth";
import { resetDatabase, seedDemo } from "@/server/seed";
import { call, loginAs } from "./helpers";

const good = { name: "New Person", email: "new.person@example.com", password: "Str0ng!Passw0rd", acceptTerms: true };

beforeAll(async () => {
  await resetDatabase();
  await seedDemo();
});

describe("authentication", () => {
  it("registers a patient and sets an HTTP-only cookie", async () => {
    const r = await call(register, { body: good });
    expect(r.status).toBe(201);
    expect(r.body.data.role).toBe("patient");
    expect(r.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|Str0ng/);
  });

  it("rejects duplicate email", async () => {
    const r = await call(register, { body: good });
    expect(r.status).toBe(409);
  });

  it("enforces the password policy and terms", async () => {
    const weak = await call(register, { body: { ...good, email: "weak@example.com", password: "password" } });
    expect(weak.status).toBe(422);
    const noTerms = await call(register, { body: { ...good, email: "t@example.com", acceptTerms: false } });
    expect(noTerms.status).toBe(422);
  });

  it("rejects invalid credentials without revealing which part is wrong", async () => {
    const a = await call(login, { body: { email: "patient@example.com", password: "Wrong@12345x" } });
    const b = await call(login, { body: { email: "nobody@example.com", password: "Wrong@12345x" } });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
  });

  it("logs in, returns the current user, and logout invalidates the session", async () => {
    const cookie = await loginAs("patient@example.com");
    const who = await call(me, { cookie });
    expect(who.status).toBe(200);
    expect(who.body.data.email).toBe("patient@example.com");
    const out = await call(logout, { cookie, method: "POST" });
    expect(out.status).toBe(200);
    expect((await call(me, { cookie })).status).toBe(401); // server-side session destroyed
  });

  it("blocks unauthenticated and tampered tokens", async () => {
    expect((await call(me)).status).toBe(401);
    expect((await call(me, { cookie: "dx_session=garbage.token.value" })).status).toBe(401);
  });

  it("blocks cross-origin writes (CSRF origin check)", async () => {
    const r = await call(login, { body: { email: "patient@example.com", password: "Demo@12345" }, headers: { origin: "https://evil.example", host: "localhost" } });
    expect(r.status).toBe(403);
  });

  it("locks the account after repeated failures", async () => {
    for (let i = 0; i < 5; i++) await call(login, { body: { email: "patient2@example.com", password: "Wrong@12345x" } });
    const r = await call(login, { body: { email: "patient2@example.com", password: "Demo@12345" } });
    expect(r.status).toBe(429);
  });

  it("resets a password with a valid token, once", async () => {
    const f = await call(forgot, { body: { email: "new.person@example.com" } });
    expect(f.status).toBe(200);
    const token = new URL(f.body.data.devLink).searchParams.get("token")!;
    const newPw = "An0ther!Passw0rd";
    expect((await call(reset, { body: { token, password: newPw } })).status).toBe(200);
    expect((await call(reset, { body: { token, password: newPw } })).status).toBe(400); // single use
    expect((await call(login, { body: { email: "new.person@example.com", password: newPw } })).status).toBe(200);
  });

  it("does not reveal whether an email exists on forgot-password", async () => {
    const f = await call(forgot, { body: { email: "ghost@example.com" } });
    expect(f.status).toBe(200);
  });

  it("rejects expired reset tokens", async () => {
    const [u] = await db.select().from(users).where(eq(users.email, "new.person@example.com"));
    const raw = randomToken();
    await db.insert(authTokens).values({ userId: u.id, type: "password_reset", tokenHash: sha256(raw), expiresAt: new Date(Date.now() - 1000) });
    const r = await call(reset, { body: { token: raw, password: "Valid!Passw0rd12" } });
    expect(r.status).toBe(400);
  });

  it("denies patients access to the admin dashboard API", async () => {
    const cookie = await loginAs("patient@example.com");
    expect((await call(adminStats, { cookie })).status).toBe(403);
    expect((await call(adminStats)).status).toBe(401);
    const admin = await loginAs("admin@example.com");
    const ok = await call(adminStats, { cookie: admin });
    expect(ok.status).toBe(200);
    expect(ok.body.data.counts.patients).toBeGreaterThan(0);
  });
});

import { afterAll } from "vitest";
afterAll(async () => {
  await pool.end();
});
