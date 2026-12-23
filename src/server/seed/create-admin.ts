/** One-off provisioning of the first super admin (no demo accounts in production).
 * Usage: ADMIN_NAME="..." ADMIN_EMAIL="..." ADMIN_PASSWORD="..." CONFIRM_ADMIN_CREATE=true npm run admin:create
 * Nothing is printed except the created email address; the password is never echoed. */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/server/auth";
import { audit } from "@/server/notify";
import { emailSchema, nameSchema, passwordSchema } from "@/server/validators";

async function main() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, CONFIRM_ADMIN_CREATE } = process.env;
  if (CONFIRM_ADMIN_CREATE !== "true") {
    throw new Error("Set CONFIRM_ADMIN_CREATE=true to confirm creating a super admin.");
  }
  const name = nameSchema.parse(ADMIN_NAME);
  const email = emailSchema.parse(ADMIN_EMAIL);
  const password = passwordSchema.parse(ADMIN_PASSWORD);
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) throw new Error("An account with this email already exists.");
  const [admin] = await db
    .insert(users)
    .values({ name, email, passwordHash: await hashPassword(password), role: "super_admin", emailVerified: true, status: "active", isDemo: false })
    .returning({ id: users.id, email: users.email, role: users.role });
  await audit(null, "user.provision_super_admin", "user", admin.id, { role: "super_admin" });
  console.log(`Created super admin: ${admin.email}`);
  await pool.end();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "Provisioning failed");
  process.exit(1);
});
