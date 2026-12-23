// Shared (client + server) constants. No server-only imports here.

export const ROLES = ["patient", "admin", "staff", "super_admin"] as const;
export type Role = (typeof ROLES)[number];
export const ADMIN_ROLES: Role[] = ["admin", "super_admin"];

export const USER_STATUSES = ["active", "disabled"] as const;

export const PRESCRIPTION_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "requires_clarification",
  "rejected",
  "quote_ready",
  "patient_accepted",
  "patient_declined",
  "converted_to_order",
  "cancelled",
] as const;
export type PrescriptionStatus = (typeof PRESCRIPTION_STATUSES)[number];

export const QUOTE_STATUSES = ["draft", "sent", "accepted", "rejected", "superseded"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const ORDER_STATUSES = [
  "pending_confirmation",
  "confirmed",
  "staff_assigned",
  "collection_scheduled",
  "staff_on_the_way",
  "sample_collected",
  "processing",
  "report_ready",
  "completed",
  "cancelled",
  "collection_failed",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Allowed order status transitions (enforced in the service layer). */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_confirmation: ["confirmed", "cancelled"],
  confirmed: ["staff_assigned", "collection_scheduled", "sample_collected", "cancelled"],
  staff_assigned: ["collection_scheduled", "staff_on_the_way", "collection_failed", "cancelled"],
  collection_scheduled: ["staff_assigned", "staff_on_the_way", "sample_collected", "collection_failed", "cancelled"],
  staff_on_the_way: ["sample_collected", "collection_failed", "cancelled"],
  sample_collected: ["processing"],
  processing: ["report_ready"],
  report_ready: ["completed"],
  completed: [],
  cancelled: [],
  collection_failed: ["collection_scheduled", "staff_assigned", "cancelled"],
};

export const PATIENT_CANCELLABLE: OrderStatus[] = [
  "pending_confirmation",
  "confirmed",
  "staff_assigned",
  "collection_scheduled",
];
export const RESCHEDULABLE: OrderStatus[] = [...PATIENT_CANCELLABLE, "collection_failed"];

export const PAYMENT_STATUSES = [
  "pending",
  "initiated",
  "paid",
  "failed",
  "cancelled",
  "refund_initiated",
  "refunded",
  "partially_refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ["cash_on_collection", "pay_at_lab", "online"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash_on_collection: "Cash on collection",
  pay_at_lab: "Pay at laboratory",
  online: "Online payment",
};

export const COLLECTION_METHODS = ["home", "lab"] as const;
export type CollectionMethod = (typeof COLLECTION_METHODS)[number];

export const TICKET_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;

export const labelOf = (s: string) =>
  s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const rupees = (n: number | string | null | undefined) =>
  "₹" + Number(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
