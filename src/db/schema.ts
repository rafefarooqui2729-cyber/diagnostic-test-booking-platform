import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  COLLECTION_METHODS,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRESCRIPTION_STATUSES,
  QUOTE_STATUSES,
  ROLES,
  TICKET_STATUSES,
  USER_STATUSES,
} from "@/lib/constants";

export const roleEnum = pgEnum("role", ROLES);
export const userStatusEnum = pgEnum("user_status", USER_STATUSES);
export const prescriptionStatusEnum = pgEnum("prescription_status", PRESCRIPTION_STATUSES);
export const quoteStatusEnum = pgEnum("quote_status", QUOTE_STATUSES);
export const orderStatusEnum = pgEnum("order_status", ORDER_STATUSES);
export const paymentStatusEnum = pgEnum("payment_status", PAYMENT_STATUSES);
export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);
export const collectionMethodEnum = pgEnum("collection_method", COLLECTION_METHODS);
export const ticketStatusEnum = pgEnum("ticket_status", TICKET_STATUSES);
export const authTokenTypeEnum = pgEnum("auth_token_type", ["password_reset", "email_verification"]);

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------- users
// Patient profile + staff profile fields live on the user row (single identity table).
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    role: roleEnum("role").notNull().default("patient"),
    status: userStatusEnum("status").notNull().default("active"),
    emailVerified: boolean("email_verified").notNull().default(false),
    dateOfBirth: date("date_of_birth"),
    gender: text("gender"),
    designation: text("designation"), // staff profile
    notifyEmail: boolean("notify_email").notNull().default(true),
    isDemo: boolean("is_demo").notNull().default(false),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: ts("locked_until"),
    lastLoginAt: ts("last_login_at"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email), index("users_role_idx").on(t.role)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: authTokenTypeEnum("type").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("auth_tokens_hash_uq").on(t.tokenHash)],
);

export const addresses = pgTable(
  "addresses",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id),
    label: text("label").notNull().default("Home"),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    state: text("state").notNull(),
    pincode: text("pincode").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("addresses_user_idx").on(t.userId)],
);

// ---------------------------------------------------------------- catalog
export const categories = pgTable(
  "categories",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("categories_slug_uq").on(t.slug), uniqueIndex("categories_name_uq").on(t.name)],
);

export const tests = pgTable(
  "tests",
  {
    id: id(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    categoryId: uuid("category_id").notNull().references(() => categories.id),
    description: text("description"),
    preparation: text("preparation"),
    sampleType: text("sample_type").notNull().default("Blood"),
    turnaround: text("turnaround").notNull().default("24 hours"),
    price: integer("price").notNull(), // whole rupees
    available: boolean("available").notNull().default(true),
    homeCollection: boolean("home_collection").notNull().default(true),
    fastingRequired: boolean("fasting_required").notNull().default(false),
    fastingHours: integer("fasting_hours"),
    active: boolean("active").notNull().default(true),
    isDemo: boolean("is_demo").notNull().default(false),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("tests_code_uq").on(t.code),
    index("tests_category_idx").on(t.categoryId),
    index("tests_name_idx").on(t.name),
  ],
);

export const packages = pgTable(
  "packages",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    price: integer("price").notNull(),
    active: boolean("active").notNull().default(true),
    isDemo: boolean("is_demo").notNull().default(false),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("packages_slug_uq").on(t.slug)],
);

export const packageTests = pgTable(
  "package_tests",
  {
    id: id(),
    packageId: uuid("package_id").notNull().references(() => packages.id, { onDelete: "cascade" }),
    testId: uuid("test_id").notNull().references(() => tests.id),
  },
  (t) => [uniqueIndex("package_tests_uq").on(t.packageId, t.testId)],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    testId: uuid("test_id").notNull().references(() => tests.id),
    quantity: integer("quantity").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("cart_user_test_uq").on(t.userId, t.testId)],
);

// ---------------------------------------------------------------- prescriptions & quotes
export const prescriptions = pgTable(
  "prescriptions",
  {
    id: id(),
    reference: text("reference").notNull(),
    userId: uuid("user_id").notNull().references(() => users.id),
    addressId: uuid("address_id").references(() => addresses.id),
    status: prescriptionStatusEnum("status").notNull().default("submitted"),
    notes: text("notes"),
    requestedTests: jsonb("requested_tests").$type<{ testId: string; name: string; code: string; quantity: number }[]>().notNull().default([]),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    fileMime: text("file_mime").notNull(),
    fileSize: integer("file_size").notNull(),
    fileSha256: text("file_sha256").notNull(),
    isDemoFile: boolean("is_demo_file").notNull().default(false),
    consentAt: ts("consent_at").notNull(),
    reviewerId: uuid("reviewer_id").references(() => users.id),
    reviewedAt: ts("reviewed_at"),
    rejectionReason: text("rejection_reason"),
    clarificationNote: text("clarification_note"),
    patientResponse: text("patient_response"),
    internalNotes: text("internal_notes"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("prescriptions_ref_uq").on(t.reference),
    index("prescriptions_user_idx").on(t.userId),
    index("prescriptions_status_idx").on(t.status),
    // database-level duplicate-submission guard for open requests
    uniqueIndex("prescriptions_open_dup_uq")
      .on(t.userId, t.fileSha256)
      .where(sql`status in ('submitted','under_review','requires_clarification','quote_ready')`),
  ],
);

export const quotes = pgTable(
  "quotes",
  {
    id: id(),
    reference: text("reference").notNull(),
    prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
    version: integer("version").notNull().default(1),
    status: quoteStatusEnum("status").notNull().default("draft"),
    subtotal: integer("subtotal").notNull().default(0),
    collectionCharge: integer("collection_charge").notNull().default(0),
    discount: integer("discount").notNull().default(0),
    total: integer("total").notNull().default(0),
    labComments: text("lab_comments"), // visible to patient
    internalNotes: text("internal_notes"), // admin only
    createdBy: uuid("created_by").notNull().references(() => users.id),
    sentAt: ts("sent_at"),
    respondedAt: ts("responded_at"),
    declineReason: text("decline_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("quotes_ref_uq").on(t.reference), index("quotes_rx_idx").on(t.prescriptionId)],
);

export const quoteItems = pgTable(
  "quote_items",
  {
    id: id(),
    quoteId: uuid("quote_id").notNull().references(() => quotes.id, { onDelete: "cascade" }),
    testId: uuid("test_id").references(() => tests.id), // null => custom item
    name: text("name").notNull(),
    code: text("code"),
    quantity: integer("quantity").notNull().default(1),
    unitPrice: integer("unit_price").notNull(),
    notes: text("notes"),
    preparation: text("preparation"),
  },
  (t) => [index("quote_items_quote_idx").on(t.quoteId)],
);

// ---------------------------------------------------------------- scheduling
export const slots = pgTable("slots", {
  id: id(),
  startTime: text("start_time").notNull(), // HH:MM (lab timezone)
  endTime: text("end_time").notNull(),
  capacity: integer("capacity").notNull().default(5),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const serviceAreas = pgTable(
  "service_areas",
  {
    id: id(),
    pincode: text("pincode").notNull(),
    area: text("area").notNull(),
    city: text("city").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("service_areas_pin_uq").on(t.pincode)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------- orders
export const orders = pgTable(
  "orders",
  {
    id: id(),
    reference: text("reference").notNull(),
    userId: uuid("user_id").notNull().references(() => users.id),
    prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
    quoteId: uuid("quote_id").notNull().references(() => quotes.id),
    method: collectionMethodEnum("method").notNull(),
    slotId: uuid("slot_id").notNull().references(() => slots.id),
    collectionDate: date("collection_date").notNull(),
    addressId: uuid("address_id").references(() => addresses.id),
    addressSnapshot: jsonb("address_snapshot").$type<Record<string, string> | null>(),
    contactPhone: text("contact_phone").notNull(),
    instructions: text("instructions"),
    status: orderStatusEnum("status").notNull().default("pending_confirmation"),
    subtotal: integer("subtotal").notNull(),
    collectionCharge: integer("collection_charge").notNull().default(0),
    discount: integer("discount").notNull().default(0),
    total: integer("total").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("pending"),
    staffId: uuid("staff_id").references(() => users.id),
    adminNotes: text("admin_notes"),
    cancelReason: text("cancel_reason"),
    reportKey: text("report_key"),
    reportName: text("report_name"),
    reportMime: text("report_mime"),
    reportUploadedAt: ts("report_uploaded_at"),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("orders_ref_uq").on(t.reference),
    uniqueIndex("orders_quote_uq").on(t.quoteId), // one order per accepted quote => no duplicates
    index("orders_user_idx").on(t.userId),
    index("orders_status_idx").on(t.status),
    index("orders_slot_date_idx").on(t.collectionDate, t.slotId),
    index("orders_staff_idx").on(t.staffId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    testId: uuid("test_id").references(() => tests.id),
    name: text("name").notNull(),
    code: text("code"),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    preparation: text("preparation"),
  },
  (t) => [index("order_items_order_idx").on(t.orderId)],
);

export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    fromStatus: orderStatusEnum("from_status"),
    toStatus: orderStatusEnum("to_status").notNull(),
    changedBy: uuid("changed_by").references(() => users.id),
    remarks: text("remarks"),
    visibleToPatient: boolean("visible_to_patient").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("osh_order_idx").on(t.orderId)],
);

// ---------------------------------------------------------------- payments
export const payments = pgTable(
  "payments",
  {
    id: id(),
    reference: text("reference").notNull(),
    orderId: uuid("order_id").notNull().references(() => orders.id),
    userId: uuid("user_id").notNull().references(() => users.id),
    method: paymentMethodEnum("method").notNull(),
    provider: text("provider"), // 'razorpay' for online
    status: paymentStatusEnum("status").notNull().default("pending"),
    amount: integer("amount").notNull(),
    refundedAmount: integer("refunded_amount").notNull().default(0),
    providerOrderId: text("provider_order_id"),
    providerPaymentId: text("provider_payment_id"),
    failureReason: text("failure_reason"),
    refundReason: text("refund_reason"),
    paidAt: ts("paid_at"),
    recordedBy: uuid("recorded_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("payments_ref_uq").on(t.reference),
    index("payments_order_idx").on(t.orderId),
    uniqueIndex("payments_provider_order_uq").on(t.providerOrderId),
  ],
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: id(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("webhook_event_uq").on(t.provider, t.eventId)],
);

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    number: text("number").notNull(),
    orderId: uuid("order_id").notNull().references(() => orders.id),
    userId: uuid("user_id").notNull().references(() => users.id),
    total: integer("total").notNull(),
    issuedAt: ts("issued_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("invoices_number_uq").on(t.number), uniqueIndex("invoices_order_uq").on(t.orderId)],
);

// ---------------------------------------------------------------- misc
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    link: text("link"),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: id(),
    reference: text("reference").notNull(),
    userId: uuid("user_id").references(() => users.id), // null => public contact form
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    orderId: uuid("order_id").references(() => orders.id),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    status: ticketStatusEnum("status").notNull().default("open"),
    response: text("response"),
    respondedBy: uuid("responded_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("tickets_ref_uq").on(t.reference), index("tickets_user_idx").on(t.userId)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    actorId: uuid("actor_id").references(() => users.id),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt), index("audit_entity_idx").on(t.entity, t.entityId)],
);
