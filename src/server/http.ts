import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { ADMIN_ROLES, type Role } from "@/lib/constants";
import { config } from "./config";
import { getSessionUserFromCookieHeader, type SessionUser } from "./auth";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors?: unknown[],
  ) {
    super(message);
  }
}

export const notFound = (what = "Resource") => new ApiError(404, `${what} not found`);

type Ok = { data?: unknown; message?: string; status?: number; meta?: unknown; headers?: Record<string, string> };

export function json(body: Ok): Response {
  return NextResponse.json(
    { success: true, message: body.message ?? "OK", data: body.data ?? null, meta: body.meta ?? undefined },
    { status: body.status ?? 200, headers: body.headers },
  );
}

// ---- simple in-memory fixed-window rate limiter (per process)
const buckets = new Map<string, { count: number; reset: number }>();
const MAX_RATE_BUCKETS = 5000;
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (buckets.size > MAX_RATE_BUCKETS) {
    for (const [k, v] of buckets) {
      if (v.reset < now) buckets.delete(k);
    }
  }
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  b.count += 1;
  if (b.count > max) throw new ApiError(429, "Too many requests. Please try again later.");
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Reject oversized multipart bodies before buffering them into memory; storage.ts still validates the exact file size. */
export function assertUploadSize(req: Request) {
  const len = Number(req.headers.get("content-length"));
  if (Number.isFinite(len) && len > config.maxUploadBytes + 256 * 1024) {
    throw new ApiError(413, `File is too large. Maximum size is ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB`);
  }
}

export interface Ctx<P, U> {
  req: Request;
  user: U;
  params: P;
  ip: string;
  url: URL;
}
type Handler<P, U> = (ctx: Ctx<P, U>) => Promise<Response | Ok>;
type RouteContext<P> = { params: Promise<P> };

interface Options {
  roles?: Role[];
  limit?: { name: "LOGIN" | "REGISTER" | "RESET" | "UPLOAD" | "PUBLIC"; windowMs?: number };
}

function csrfCheck(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients; browsers always send Origin on cross-site writes
  const host = (req.headers.get("x-forwarded-host")?.split(",")[0]?.trim()) || req.headers.get("host");
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError(403, "Invalid origin");
  }
  if (host && originHost !== host) throw new ApiError(403, "Cross-site request blocked");
}

function handleError(err: unknown): Response {
  if (err instanceof ApiError) {
    return NextResponse.json({ success: false, message: err.message, errors: err.errors ?? [] }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const errors = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return NextResponse.json({ success: false, message: "Validation failed", errors }, { status: 422 });
  }
  const code = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
  if (code === "23505") {
    return NextResponse.json({ success: false, message: "A record with these details already exists", errors: [] }, { status: 409 });
  }
  if (code === "22P02") {
    return NextResponse.json({ success: false, message: "Invalid identifier", errors: [] }, { status: 400 });
  }
  // Never log request bodies or PHI – only the error message.
  console.error("[api:error]", err instanceof Error ? err.message : "unknown error");
  return NextResponse.json({ success: false, message: "Internal server error", errors: [] }, { status: 500 });
}

function build<P, U extends SessionUser | null>(authRequired: boolean, opts: Options, fn: Handler<P, U>) {
  return async (req: Request, context: RouteContext<P>): Promise<Response> => {
    try {
      csrfCheck(req);
      const ip = clientIp(req);
      if (opts.limit) rateLimit(`${opts.limit.name}:${ip}`, config.rate(opts.limit.name), opts.limit.windowMs ?? 15 * 60 * 1000);
      const user = await getSessionUserFromCookieHeader(req.headers.get("cookie"));
      if (authRequired) {
        if (!user) throw new ApiError(401, "Authentication required");
        if (opts.roles && !opts.roles.includes(user.role)) throw new ApiError(403, "You do not have permission to perform this action");
      }
      const params = (context?.params ? await context.params : {}) as P;
      const res = await fn({ req, user: user as U, params, ip, url: new URL(req.url) });
      return res instanceof Response ? res : json(res);
    } catch (err) {
      return handleError(err);
    }
  };
}

/** Authenticated route. */
export const route = <P = Record<string, string>>(opts: Options, fn: Handler<P, SessionUser>) => build<P, SessionUser>(true, opts, fn);
/** Public route (user may be null). */
export const publicRoute = <P = Record<string, string>>(opts: Options, fn: Handler<P, SessionUser | null>) =>
  build<P, SessionUser | null>(false, opts, fn);

export const adminRoute = <P = Record<string, string>>(fn: Handler<P, SessionUser>, opts: Options = {}) =>
  route<P>({ ...opts, roles: ADMIN_ROLES }, fn);

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON");
  }
  return schema.parse(raw);
}

export function pageParams(url: URL, defaultLimit = 10) {
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}
export const pageMeta = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});
