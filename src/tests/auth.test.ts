import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { authTokens, users } from "@/db/schema";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { POST as demoVerify } from "@/app/api/v1/auth/demo-verify-email/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { GET as profileGet } from "@/app/api/v1/profile/route";
import { PATCH as adminPatchUser } from "@/app/api/v1/admin/users/[id]/route";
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

  it("reports honestly when SMTP is unset and keeps demo verification strictly opt-in", async () => {
    const env = process.env as Record<string, string | undefined>;
    const prevSmtp = env.SMTP_HOST;
    const prevDemo = env.ALLOW_DEMO_EMAIL_VERIFICATION;
    try {
      delete env.SMTP_HOST;
      delete env.ALLOW_DEMO_EMAIL_VERIFICATION;
      const r = await call(register, { body: { name: "No Smtp", email: "nosmtp@example.com", password: "Str0ng!Passw0rd", acceptTerms: true } });
      expect(r.status).toBe(201);
      expect(r.body.data.verificationEmailSent).toBe(false);
      expect(r.body.data.demoVerificationAvailable).toBe(false);
      expect(r.body.message).not.toMatch(/check your email|sent you/i);
      expect(JSON.stringify(r.body)).not.toMatch(/token|passwordHash/i);
      const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];

      // Profile flags reflect disabled demo verification
      const p1 = await call(profileGet, { cookie });
      expect(p1.body.data.emailDeliveryConfigured).toBe(false);
      expect(p1.body.data.demoVerificationAvailable).toBe(false);
      expect(p1.body.data.emailVerified).toBe(false);

      // Blocked when unauthenticated or when ALLOW_DEMO_EMAIL_VERIFICATION is not true
      expect((await call(demoVerify, { method: "POST" })).status).toBe(401);
      expect((await call(demoVerify, { cookie, method: "POST" })).status).toBe(403);

      // Blocked when SMTP is configured even if flag is enabled
      env.ALLOW_DEMO_EMAIL_VERIFICATION = "true";
      env.SMTP_HOST = "smtp.example.invalid";
      expect((await call(demoVerify, { cookie, method: "POST" })).status).toBe(409);

      // Allowed ONLY when flag is explicitly true AND SMTP is unset
      delete env.SMTP_HOST;
      const ok = await call(demoVerify, { cookie, method: "POST" });
      expect(ok.status).toBe(200);
      expect(ok.body.data.emailVerified).toBe(true);
      const [u] = await db.select().from(users).where(eq(users.email, "nosmtp@example.com"));
      expect(u.emailVerified).toBe(true);
      const [tok] = await db.select().from(authTokens).where(eq(authTokens.userId, u.id));
      expect(tok.usedAt).not.toBeNull();
      const auditRows = await db.execute(`select count(*)::int c from audit_logs where action = 'auth.demo_email_verified'`);
      expect((auditRows.rows[0] as { c: number }).c).toBeGreaterThan(0);
    } finally {
      if (prevSmtp === undefined) delete env.SMTP_HOST; else env.SMTP_HOST = prevSmtp;
      if (prevDemo === undefined) delete env.ALLOW_DEMO_EMAIL_VERIFICATION; else env.ALLOW_DEMO_EMAIL_VERIFICATION = prevDemo;
    }
  });

  it("allows admins to manually verify managed accounts but blocks self-verification", async () => {
    const r = await call(register, { body: { name: "Manual Verify", email: "manual@example.com", password: "Str0ng!Passw0rd", acceptTerms: true } });
    expect(r.status).toBe(201);
    const uid = r.body.data.id as string;
    const admin = await loginAs("admin@example.com");
    const [adminRow] = await db.select().from(users).where(eq(users.email, "admin@example.com"));
    expect((await call(adminPatchUser, { cookie: admin, method: "PATCH", params: { id: adminRow.id }, body: { emailVerified: true } })).status).toBe(403);
    const ok = await call(adminPatchUser, { cookie: admin, method: "PATCH", params: { id: uid }, body: { emailVerified: true } });
    expect(ok.status).toBe(200);
    expect(ok.body.data.emailVerified).toBe(true);
    const auditRows = await db.execute(`select count(*)::int c from audit_logs where action = 'user.email_verified_manual'`);
    expect((auditRows.rows[0] as { c: number }).c).toBeGreaterThan(0);
  });

  it("enforces staff_admin portal role restrictions without issuing a patient session or changing roles", async () => {
    // Patients are denied on the Admin/Staff portal with NO session cookie and NO role change
    const denied = await call(login, { body: { email: "patient@example.com", password: "Demo@12345", portal: "staff_admin" } });
    expect(denied.status).toBe(403);
    expect(denied.headers.get("set-cookie")).toBeNull();
    expect(denied.body.message).toMatch(/access denied/i);
    const [pRow] = await db.select({ role: users.role }).from(users).where(eq(users.email, "patient@example.com"));
    expect(pRow.role).toBe("patient");
    const deniedAudit = await db.execute(`select count(*)::int c from audit_logs where action = 'auth.admin_login_denied'`);
    expect((deniedAudit.rows[0] as { c: number }).c).toBeGreaterThan(0);

    // Wrong password on staff_admin portal still returns generic 401 (no role enumeration)
    const bad = await call(login, { body: { email: "patient@example.com", password: "Wrong@12345x", portal: "staff_admin" } });
    expect(bad.status).toBe(401);
    expect(bad.body.message).toBe("Invalid email or password");

    // Authorized roles succeed with HttpOnly session cookies
    for (const [email, expectedRole] of [
      ["superadmin@example.com", "super_admin"],
      ["admin@example.com", "admin"],
      ["staff@example.com", "staff"],
    ] as const) {
      const ok = await call(login, { body: { email, password: "Demo@12345", portal: "staff_admin" } });
      expect(ok.status).toBe(200);
      expect(ok.body.data.role).toBe(expectedRole);
      expect(ok.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    }

    // Normal patient login remains completely unchanged
    const pat = await call(login, { body: { email: "patient@example.com", password: "Demo@12345" } });
    expect(pat.status).toBe(200);
    expect(pat.body.data.role).toBe("patient");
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
