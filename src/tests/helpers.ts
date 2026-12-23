import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tests, users } from "@/db/schema";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as upload } from "@/app/api/v1/prescriptions/route";
import { POST as sendQuote } from "@/app/api/v1/admin/prescriptions/[id]/quote/route";
import { POST as acceptQuote } from "@/app/api/v1/quotes/[id]/accept/route";

export const PASSWORD = "Demo@12345";
type Handler<P> = (req: Request, ctx: { params: Promise<P> }) => Promise<Response>;

export async function call<P = Record<string, never>>(
  handler: Handler<P>,
  opts: { method?: string; query?: string; body?: unknown; form?: FormData; cookie?: string; params?: P; headers?: Record<string, string> } = {},
) {
  const headers = new Headers(opts.headers);
  if (opts.cookie) headers.set("cookie", opts.cookie);
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers.set("content-type", "application/json");
  }
  const res = await handler(new Request(`http://localhost/api/v1/test${opts.query ?? ""}`, { method: opts.method ?? (body ? "POST" : "GET"), headers, body }), {
    params: Promise.resolve((opts.params ?? {}) as P),
  });
  const ct = res.headers.get("content-type") || "";
  const parsed: unknown = ct.includes("json") ? await res.json() : ct.includes("text") ? await res.text() : null;
  return { status: res.status, body: parsed as Record<string, unknown> & { data?: any; message?: string }, headers: res.headers };
}

export async function loginAs(email: string, password = PASSWORD): Promise<string> {
  const r = await call(login, { body: { email, password } });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status}`);
  return (r.headers.get("set-cookie") ?? "").split(";")[0];
}

export const userId = async (email: string) => (await db.select({ id: users.id }).from(users).where(eq(users.email, email)))[0].id;

export function pdfBuffer(tag = randomBytes(8).toString("hex")) {
  return Buffer.from(`%PDF-1.4\n% synthetic test prescription ${tag}\n%%EOF`, "latin1");
}

export function rxForm(opts: { buf?: Buffer; name?: string; type?: string; addressId?: string; consent?: boolean; tests?: unknown } = {}) {
  const f = new FormData();
  f.set("file", new File([new Uint8Array(opts.buf ?? pdfBuffer())], opts.name ?? "rx.pdf", { type: opts.type ?? "application/pdf" }));
  if (opts.addressId) f.set("addressId", opts.addressId);
  f.set("notes", "test");
  if (opts.consent !== false) {
    f.set("consent", "true");
    f.set("privacy", "true");
  }
  if (opts.tests) f.set("tests", JSON.stringify(opts.tests));
  return f;
}

export async function uploadRx(cookie: string, addressId?: string) {
  const r = await call(upload, { cookie, form: rxForm({ addressId }) });
  if (r.status !== 201) throw new Error("upload failed " + JSON.stringify(r.body));
  return r.body.data as { id: string; reference: string };
}

export async function acceptedQuote(patientCookie: string, adminCookie: string, addressId?: string) {
  const rx = await uploadRx(patientCookie, addressId);
  const [t] = await db.select().from(tests).where(eq(tests.code, "CBC01"));
  const q = await call(sendQuote, {
    cookie: adminCookie, params: { id: rx.id },
    body: { items: [{ testId: t.id, name: t.name, code: t.code, quantity: 1, unitPrice: t.price }], collectionCharge: 100, discount: 0, send: true },
  });
  if (q.status !== 201) throw new Error("quote failed " + JSON.stringify(q.body));
  const a = await call(acceptQuote, { cookie: patientCookie, params: { id: q.body.data.id as string } });
  if (a.status !== 200) throw new Error("accept failed " + JSON.stringify(a.body));
  return { rx, quoteId: q.body.data.id as string };
}
