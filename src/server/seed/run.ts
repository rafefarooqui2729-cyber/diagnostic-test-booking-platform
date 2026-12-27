import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "../auth";
import { resetDatabase, seedDemo } from "./index";

const DEMO_ACCOUNTS = [
  { email: "patient@example.com", name: "Demo Patient", role: "patient" as const, dateOfBirth: "1990-05-14", gender: "female" },
  { email: "staff@example.com", name: "Demo Collection Staff", role: "staff" as const, designation: "Phlebotomist" },
  { email: "admin@example.com", name: "Demo Lab Admin", role: "admin" as const },
];

async function seedAccountsOnly() {
  const pw = await hashPassword(process.env.DEMO_SEED_PASSWORD || "Demo@12345");
  let created = 0;
  for (const a of DEMO_ACCOUNTS) {
    const inserted = await db
      .insert(users)
      .values({
        email: a.email,
        name: a.name,
        role: a.role,
        passwordHash: pw,
        emailVerified: true,
        isDemo: true,
        status: "active",
        phone: "9000000000",
        ...(a.dateOfBirth ? { dateOfBirth: a.dateOfBirth } : {}),
        ...(a.gender ? { gender: a.gender } : {}),
        ...(a.designation ? { designation: a.designation } : {}),
      })
      .onConflictDoNothing({ target: users.email })
      .returning({ email: users.email });
    if (inserted.length) {
      created++;
      console.log(`Created demo account: ${a.email} (${a.role})`);
    } else {
      console.log(`Skipped existing account: ${a.email}`);
    }
  }
  console.log(`Done (${created} created, ${DEMO_ACCOUNTS.length - created} already existed). Password: value of DEMO_SEED_PASSWORD.`);
}

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error("Refusing to seed demo accounts in production (set ALLOW_DEMO_SEED=true to override).");
    process.exit(1);
  }
  if (process.argv.includes("--accounts-only")) {
    await seedAccountsOnly();
    await pool.end();
    return;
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
