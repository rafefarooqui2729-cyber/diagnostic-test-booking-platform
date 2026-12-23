import nodemailer from "nodemailer";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, notifications, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import { config } from "./config";

type Tx = Pick<typeof db, "insert" | "select">;

export async function audit(
  actor: { id: string; role: Role } | null,
  action: string,
  entity: string,
  entityId?: string | null,
  meta?: Record<string, unknown>,
  ip?: string,
  tx: Tx = db,
) {
  await tx.insert(auditLogs).values({
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
    action,
    entity,
    entityId: entityId ?? null,
    meta: meta ?? null,
    ip: ip ?? null,
  });
}

/** Sends an email. Without SMTP credentials nothing is sent: a dev preview line (no PHI) is logged. */
export async function sendEmail(to: string, subject: string, text: string, opts: { previewLink?: string } = {}) {
  const smtp = config.smtp;
  if (!smtp.enabled) {
    const showLink = opts.previewLink && (!config.isProd || process.env.DEV_EMAIL_PREVIEW === "true");
    console.info(`[email:preview] SMTP not configured – not sent. subject="${subject}"${showLink ? ` link=${opts.previewLink}` : ""}`);
    return;
  }
  try {
    const transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    });
    await transport.sendMail({ from: smtp.from, to, subject, text });
  } catch (e) {
    console.error("[email:error]", e instanceof Error ? e.message : "send failed");
  }
}

export interface NotifyInput {
  type: string;
  title: string;
  message: string;
  link?: string;
}

/** In-app notification (always) + email (when the user allows it). Keep messages free of clinical detail. */
export async function notify(userId: string, n: NotifyInput) {
  await db.insert(notifications).values({ userId, ...n });
  const [u] = await db.select({ email: users.email, notifyEmail: users.notifyEmail }).from(users).where(eq(users.id, userId));
  if (u?.notifyEmail && process.env.NODE_ENV !== "test") {
    void sendEmail(u.email, n.title, `${n.message}${n.link ? `\n\n${config.appUrl}${n.link}` : ""}`);
  }
}

export async function notifyAdmins(n: NotifyInput) {
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.role, ["admin", "super_admin"]), eq(users.status, "active"), isNull(users.deletedAt)));
  if (!admins.length) return;
  await db.insert(notifications).values(admins.map((a) => ({ userId: a.id, ...n })));
}
