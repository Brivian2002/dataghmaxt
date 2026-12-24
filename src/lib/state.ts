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
  // Payment is authoritative: supplier state cannot advance an unpaid order.
  if (paymentStatus === "refunded" || paymentStatus === "chargeback") return "refunded";
  if (paymentStatus === "refund_pending") return "refund_pending";
  if (paymentStatus === "payment_failed" || paymentStatus === "abandoned") return "cancelled";
  if (paymentStatus !== "payment_verified") return paymentStatus === "created" ? "created" : "awaiting_payment";
  if (supplierStatus === "manual_review") return "manual_review";
  if (supplierStatus === "cancelled") return "cancelled";
  if (supplierStatus === "completed") return "completed";
  if (supplierStatus === "supplier_failed") return "supplier_failed";
  if (supplierStatus === "supplier_processing") return "supplier_processing";
  if (supplierStatus === "dispatch_pending") return "dispatch_pending";
  return supplierStatus === "none" ? "payment_verified" : "dispatch_pending";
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

// ---------------------------------------------------------------- 4-stage tracker (Part 1.3)

/** Fixed customer-facing tracking stages (Part 1 requirement 3). */
export const FOUR_STAGE_LABELS = [
  "Payment Confirmed",
  "Order Processing",
  "Sending Data",
  "Successfully Delivered",
] as const;

export type FourStageKey = "payment_confirmed" | "order_processing" | "sending_data" | "delivered";
export type StageState = "done" | "active" | "todo" | "error" | "refunded";

export interface FourStageTrackerView {
  stages: Array<{ key: FourStageKey | "failed" | "refunded"; label: string; state: StageState }>;
  /** Index of the active stage (0-3); -1 while awaiting payment. */
  step: number;
  terminal: boolean;
  awaitingPayment: boolean;
  failed: boolean;
  refunded: boolean;
}

/**
 * Map a real order state onto the 4-stage customer tracker. Every input is a
 * real status from the database - no simulated progression. dispatchStatus
 * uses the standard supplier vocabulary; MashUp orders normalize upstream
 * statuses before calling (none | dispatch_pending | supplier_processing |
 * completed | manual_review).
 */
export function fourStageTracker(paymentStatus: string, dispatchStatus: string): FourStageTrackerView {
  const failed = ["payment_failed", "abandoned"].includes(paymentStatus) || ["manual_review", "supplier_failed", "cancelled"].includes(dispatchStatus);
  const refunded = ["refunded", "refund_pending", "chargeback"].includes(paymentStatus);
  const paid = paymentStatus === "payment_verified";

  let step = -1;
  if (paid && !failed && !refunded) {
    if (dispatchStatus === "completed") step = 3;
    else if (dispatchStatus === "supplier_processing") step = 2;
    else if (dispatchStatus === "dispatch_pending") step = 1;
    else step = 0; // none - payment confirmed, dispatch not started
  }

  const keys: FourStageKey[] = ["payment_confirmed", "order_processing", "sending_data", "delivered"];
  const stages = FOUR_STAGE_LABELS.map((label, i) => {
    let state: StageState;
    if (refunded) state = i === 0 ? "done" : "refunded";
    else if (failed) state = i === 0 ? "done" : i >= 1 ? "error" : "todo";
    else if (step < 0) state = "todo";
    else state = i < step ? "done" : i === step ? (i === 3 ? "done" : "active") : "todo";
    return { key: keys[i], label, state };
  });

  return {
    stages,
    step,
    terminal: step === 3 || refunded || failed,
    awaitingPayment: step < 0 && !refunded && !failed,
    failed,
    refunded,
  };
}
