import { eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { users } from "@/db/schema";
import { resetDatabase, seedDemo } from "./index";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error("Refusing to seed demo accounts in production (set ALLOW_DEMO_SEED=true to override).");
    process.exit(1);
  }
  if (process.argv.includes("--reset")) await resetDatabase();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, "admin@example.com"));
  if (existing) {
    console.log("Demo data already present. Use `npm run seed -- --reset` to rebuild it.");
  } else {
    await seedDemo();
    console.log("Demo data seeded. Demo accounts: patient@example.com, admin@example.com, staff@example.com, superadmin@example.com");
    console.log("Password: value of DEMO_SEED_PASSWORD (default documented in README).");
  }
  await pool.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
