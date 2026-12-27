// Centralised, validated environment configuration (read lazily so builds don't need secrets).

function num(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

export const config = {
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
  get appUrl() {
    return process.env.APP_URL || "http://localhost:3000";
  },
  get jwtSecret(): Uint8Array {
    const s = process.env.JWT_SECRET;
    if (!s || s.length < 32) throw new Error("JWT_SECRET (min 32 characters) must be set in the environment");
    return new TextEncoder().encode(s);
  },
  get fileKey(): string {
    // In production, require a dedicated FILE_ENCRYPTION_KEY so rotating JWT_SECRET never breaks stored documents.
    const s = this.isProd ? process.env.FILE_ENCRYPTION_KEY : process.env.FILE_ENCRYPTION_KEY || process.env.JWT_SECRET;
    if (!s || s.length < 32) throw new Error("FILE_ENCRYPTION_KEY (min 32 characters) must be set in the environment");
    return s;
  },
  get storageDir() {
    return process.env.STORAGE_DIR || "./storage";
  },
  /** "local" (default, preserves existing local encrypted-disk deployments) or "supabase". */
  get storageDriver(): "local" | "supabase" {
    return (process.env.STORAGE_DRIVER || "").trim().toLowerCase() === "supabase" ? "supabase" : "local";
  },
  get supabaseStorage() {
    return {
      url: (process.env.SUPABASE_URL || "").trim().replace(/\/$/, ""),
      serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim(),
      bucket: (process.env.SUPABASE_STORAGE_BUCKET || "diagnostic-private-files").trim(),
    };
  },
  get maxUploadBytes() {
    return Math.floor(num("MAX_UPLOAD_MB", 5) * 1024 * 1024);
  },
  get cookieSecure() {
    return process.env.COOKIE_SECURE === "true";
  },
  get sessionHours() {
    return num("SESSION_HOURS", 8);
  },
  get timezone() {
    return process.env.LAB_TIMEZONE || "Asia/Kolkata";
  },
  get razorpay() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    return {
      enabled: Boolean(keyId && keySecret),
      keyId: keyId || "",
      keySecret: keySecret || "",
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
    };
  },
  get smtp() {
    const host = process.env.SMTP_HOST?.trim();
    return {
      enabled: Boolean(host),
      host: host || "",
      port: num("SMTP_PORT", 587),
      user: process.env.SMTP_USER || "",
      pass: process.env.SMTP_PASS || "",
      from: process.env.SMTP_FROM || "no-reply@example.com",
    };
  },
  /** Explicit opt-in self-verification for portfolio demo mode when SMTP is not configured.
   *  ALWAYS false unless ALLOW_DEMO_EMAIL_VERIFICATION=true is explicitly set. */
  get allowDemoEmailVerification() {
    return process.env.ALLOW_DEMO_EMAIL_VERIFICATION === "true";
  },
  /** True only in non-production development OR when ALLOW_DEMO_LOGIN=true is explicitly set. */
  get demoLoginEnabled() {
    return !this.isProd || process.env.ALLOW_DEMO_LOGIN === "true";
  },
  /** Fictional demo account password used strictly by the explicit demo seed script and gated demo card. */
  get demoSeedPassword() {
    return process.env.DEMO_SEED_PASSWORD || "Demo@12345";
  },
  rate(name: "LOGIN" | "REGISTER" | "RESET" | "UPLOAD" | "PUBLIC"): number {
    const defaults = { LOGIN: 10, REGISTER: 10, RESET: 5, UPLOAD: 20, PUBLIC: 10 } as const;
    return num(`RATE_LIMIT_${name}_MAX`, defaults[name]);
  },
  get bookingLeadHours() {
    return num("BOOKING_LEAD_HOURS", 2);
  },
  get bookingMaxAdvanceDays() {
    return num("BOOKING_MAX_ADVANCE_DAYS", 30);
  },
  get cancellationCutoffHours() {
    return num("CANCELLATION_CUTOFF_HOURS", 4);
  },
};
