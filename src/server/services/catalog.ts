import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { categories, packages, packageTests, tests } from "@/db/schema";
import { notFound, pageMeta } from "../http";
import { escapeLike } from "../util";

export interface TestFilters {
  q?: string;
  category?: string; // slug or id
  minPrice?: number;
  maxPrice?: number;
  availableOnly?: boolean;
  homeOnly?: boolean;
  sort?: string;
  includeInactive?: boolean;
}

const testCols = {
  id: tests.id, code: tests.code, name: tests.name, categoryId: tests.categoryId, categoryName: categories.name, categorySlug: categories.slug,
  description: tests.description, preparation: tests.preparation, sampleType: tests.sampleType, turnaround: tests.turnaround, price: tests.price,
  available: tests.available, homeCollection: tests.homeCollection, fastingRequired: tests.fastingRequired, fastingHours: tests.fastingHours,
  active: tests.active, createdAt: tests.createdAt, updatedAt: tests.updatedAt,
};

export async function listTests(f: TestFilters, page: number, limit: number, offset: number) {
  const conds: SQL[] = [isNull(tests.deletedAt)];
  if (!f.includeInactive) conds.push(eq(tests.active, true), eq(categories.active, true));
  if (f.q) {
    const like = `%${escapeLike(f.q)}%`;
    conds.push(or(ilike(tests.name, like), ilike(tests.code, like))!);
  }
  if (f.category) conds.push(or(eq(categories.slug, f.category), sql`${categories.id}::text = ${f.category}`)!);
  if (f.minPrice !== undefined) conds.push(gte(tests.price, f.minPrice));
  if (f.maxPrice !== undefined) conds.push(lte(tests.price, f.maxPrice));
  if (f.availableOnly) conds.push(eq(tests.available, true));
  if (f.homeOnly) conds.push(eq(tests.homeCollection, true));
  const where = and(...conds);
  const order = { price_asc: [asc(tests.price)], price_desc: [desc(tests.price)], name_desc: [desc(tests.name)], newest: [desc(tests.createdAt)] }[f.sort ?? ""] ?? [asc(tests.name)];
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(tests).innerJoin(categories, eq(categories.id, tests.categoryId)).where(where);
  const rows = await db.select(testCols).from(tests).innerJoin(categories, eq(categories.id, tests.categoryId)).where(where).orderBy(...order, asc(tests.code)).limit(limit).offset(offset);
  return { rows, meta: pageMeta(page, limit, n) };
}

export async function getTestByCode(code: string, includeInactive = false) {
  const [t] = await db
    .select(testCols)
    .from(tests)
    .innerJoin(categories, eq(categories.id, tests.categoryId))
    .where(and(eq(tests.code, code.toUpperCase()), isNull(tests.deletedAt), includeInactive ? undefined : eq(tests.active, true)));
  if (!t) throw notFound("Test");
  const related = await db
    .select(testCols)
    .from(tests)
    .innerJoin(categories, eq(categories.id, tests.categoryId))
    .where(and(eq(tests.categoryId, t.categoryId), ne(tests.id, t.id), eq(tests.active, true), isNull(tests.deletedAt)))
    .orderBy(asc(tests.name))
    .limit(4);
  return { test: t, related };
}

export async function listCategories(includeInactive = false) {
  return db
    .select({ id: categories.id, name: categories.name, slug: categories.slug, description: categories.description, sortOrder: categories.sortOrder, active: categories.active, testCount: sql<number>`(select count(*)::int from tests t where t.category_id = ${categories.id} and t.active and t.deleted_at is null)` })
    .from(categories)
    .where(includeInactive ? undefined : eq(categories.active, true))
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

export async function listPackages(includeInactive = false) {
  const pk = await db
    .select()
    .from(packages)
    .where(and(isNull(packages.deletedAt), includeInactive ? undefined : eq(packages.active, true)))
    .orderBy(asc(packages.price));
  if (!pk.length) return [];
  const links = await db
    .select({ packageId: packageTests.packageId, testId: tests.id, name: tests.name, code: tests.code, price: tests.price })
    .from(packageTests)
    .innerJoin(tests, eq(tests.id, packageTests.testId))
    .where(inArray(packageTests.packageId, pk.map((p) => p.id)));
  return pk.map((p) => {
    const ts = links.filter((l) => l.packageId === p.id);
    return { ...p, tests: ts, individualTotal: ts.reduce((s, t) => s + t.price, 0) };
  });
}
