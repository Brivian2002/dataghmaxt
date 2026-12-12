/**
 * Order lifecycle states (section 5.1 + 6.4) and display metadata.
 * Payment status and supplier delivery status are kept in SEPARATE columns -
 * a paid order is not automatically a delivered order.
 */

export const PAYMENT_STATUS = {
  CREATED: "created",
  AWAITING_PAYMENT: "awaiting_payment",
  PAYMENT_PENDING: "payment_pending",
  PAYMENT_VERIFIED: "payment_verified",
  PAYMENT_FAILED: "payment_failed",
  ABANDONED: "abandoned",
  REFUND_PENDING: "refund_pending",
  REFUNDED: "refunded",
  CHARGEBACK: "chargeback",
} as const;

export const SUPPLIER_STATUS = {
  NONE: "none",
  DISPATCH_PENDING: "dispatch_pending",
  SUPPLIER_PROCESSING: "supplier_processing",
  COMPLETED: "completed",
  SUPPLIER_FAILED: "supplier_failed",
  MANUAL_REVIEW: "manual_review",
  CANCELLED: "cancelled",
} as const;

export const ATTEMPT_STATUS = {
  SUBMITTED: "submitted",
  ACCEPTED: "accepted",
  FAILED: "failed",
  AMBIGUOUS: "ambiguous",
  DUPLICATE_PENDING: "duplicate_pending",
  RECONCILED: "reconciled",
} as const;

export type Tone = "gold" | "success" | "danger" | "info" | "muted" | "warn";

export const PAYMENT_LABELS: Record<string, { label: string; tone: Tone }> = {
  created: { label: "Created", tone: "muted" },
  awaiting_payment: { label: "Awaiting payment", tone: "warn" },
  payment_pending: { label: "Payment pending", tone: "warn" },
  payment_verified: { label: "Payment verified", tone: "success" },
  payment_failed: { label: "Payment failed", tone: "danger" },
  abandoned: { label: "Abandoned", tone: "muted" },
  refund_pending: { label: "Refund pending", tone: "info" },
  refunded: { label: "Refunded", tone: "info" },
  chargeback: { label: "Chargeback", tone: "danger" },
};

export const SUPPLIER_LABELS: Record<string, { label: string; tone: Tone }> = {
  none: { label: "Not dispatched", tone: "muted" },
  dispatch_pending: { label: "Dispatch pending", tone: "warn" },
  supplier_processing: { label: "Supplier processing", tone: "info" },
  completed: { label: "Delivered", tone: "success" },
  supplier_failed: { label: "Supplier failed", tone: "danger" },
  manual_review: { label: "Manual review", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "muted" },
};

/** Combined customer-facing stage for tracking timelines. */
export type OrderStage =
  | "created"
  | "awaiting_payment"
  | "payment_verified"
  | "dispatch_pending"
  | "supplier_processing"
  | "completed"
  | "supplier_failed"
  | "refund_pending"
  | "refunded"
  | "manual_review"
  | "cancelled";

export function orderStage(paymentStatus: string, supplierStatus: string): OrderStage {
  if (paymentStatus === "refunded") return "refunded";
  if (paymentStatus === "refund_pending") return "refund_pending";
  if (supplierStatus === "manual_review") return "manual_review";
  if (supplierStatus === "completed") return "completed";
  if (supplierStatus === "supplier_failed") return "supplier_failed";
  if (supplierStatus === "supplier_processing") return "supplier_processing";
  if (paymentStatus === "payment_verified") return supplierStatus === "none" ? "payment_verified" : "dispatch_pending";
  if (paymentStatus === "payment_failed" || paymentStatus === "abandoned") return "cancelled";
  return paymentStatus === "created" ? "created" : "awaiting_payment";
}

const STAGE_STEPS: OrderStage[] = [
  "created",
  "awaiting_payment",
  "payment_verified",
  "dispatch_pending",
  "supplier_processing",
  "completed",
];

export function stageProgress(stage: OrderStage): { step: number; total: number; label: string } {
  const labels: Record<OrderStage, string> = {
    created: "Order created",
    awaiting_payment: "Awaiting payment",
    payment_verified: "Payment verified",
    dispatch_pending: "Preparing dispatch",
    supplier_processing: "Supplier processing",
    completed: "Delivered",
    supplier_failed: "Supplier failed",
    refund_pending: "Refund in progress",
    refunded: "Refunded",
    manual_review: "Under manual review",
    cancelled: "Cancelled / expired",
  };
  if (STAGE_STEPS.includes(stage)) {
    return { step: STAGE_STEPS.indexOf(stage), total: STAGE_STEPS.length - 1, label: labels[stage] };
  }
  const idx = stage === "supplier_failed" ? 4 : 3;
  return { step: idx, total: STAGE_STEPS.length - 1, label: labels[stage] };
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Public order reference, e.g. DGH-7KQ2X1. */
export function newPublicReference(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += REF_ALPHABET[b % REF_ALPHABET.length];
  return `DGH-${s}`;
}

export function newIdempotencyKey(): string {
  return globalThis.crypto.randomUUID();
}
