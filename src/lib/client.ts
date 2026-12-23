"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export interface Meta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  unread?: number;
  [k: string]: unknown;
}
export class ApiClientError extends Error {
  constructor(
    message: string,
    public status: number,
    public errors: { field?: string; message: string }[] = [],
  ) {
    super(message);
  }
  fieldError(name: string) {
    return this.errors.find((e) => e.field === name)?.message;
  }
}

interface Opts {
  method?: string;
  body?: unknown;
  form?: FormData;
  timeoutMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Typed fetch wrapper: timeout, retry for safe requests, consistent error shape. */
export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<{ data: T; meta?: Meta; message: string }> {
  const method = opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET");
  const attempts = method === "GET" ? 2 : 1;
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20000);
    try {
      const res = await fetch(`/api/v1${path}`, {
        method,
        credentials: "same-origin",
        headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
        signal: ctrl.signal,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status >= 502 && method === "GET" && i < attempts - 1) {
          await sleep(400);
          continue;
        }
        if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/") && !window.location.pathname.startsWith("/login")) {
          // This helper is used outside React components, so router hooks are unavailable.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        }
        throw new ApiClientError(json?.message ?? "Something went wrong", res.status, json?.errors ?? []);
      }
      return { data: json?.data as T, meta: json?.meta, message: json?.message ?? "" };
    } catch (e) {
      lastErr = e;
      if (e instanceof ApiClientError) throw e;
      if (i < attempts - 1) {
        await sleep(400);
        continue;
      }
      const aborted = e instanceof DOMException && e.name === "AbortError";
      throw new ApiClientError(aborted ? "The request timed out. Please try again." : "Network error. Check your connection and try again.", 0);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/** Multipart upload with progress (fetch has no upload progress events). */
export function uploadForm<T = unknown>(path: string, form: FormData, onProgress?: (pct: number) => void): Promise<{ data: T; message: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/v1${path}`);
    xhr.timeout = 120000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let json: { data?: T; message?: string; errors?: { field?: string; message: string }[] } = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve({ data: json.data as T, message: json.message ?? "" });
      else reject(new ApiClientError(json.message ?? "Upload failed", xhr.status, json.errors ?? []));
    };
    xhr.onerror = () => reject(new ApiClientError("Network error during upload. Please try again.", 0));
    xhr.ontimeout = () => reject(new ApiClientError("Upload timed out. Please try again.", 0));
    xhr.send(form);
  });
}

export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; meta?: Meta; error: ApiClientError | null; loading: boolean }>({ data: null, error: null, loading: !!path });
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await api<T>(path);
      if (id === seq.current) setState({ data: r.data, meta: r.meta, error: null, loading: false });
    } catch (e) {
      if (id === seq.current) setState((s) => ({ ...s, error: e instanceof ApiClientError ? e : new ApiClientError("Unexpected error", 0), loading: false }));
    }
  }, [path]);
  useEffect(() => {
    void load();
  }, [load]);
  return { ...state, reload: load };
}

export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
};

export const fmtDate = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
export const fmtDateTime = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const fmtBytes = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
