/**
 * Paystack payment adapter (section 6) - the platform's own merchant account.
 * Hosted checkout via Paystack Ghana; amounts travel as GHS pesewas.
 * Raw card data NEVER touches this platform - hosted checkout only (security rule 6.6).
 */
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { fulfilPaidOrder } from "@/lib/routing";
import { creditResellerForSale } from "@/lib/profit";
import { writeAudit } from "@/lib/audit";

export interface CheckoutSessionResult {
  checkoutUrl: string;
}

export interface VerifyResult {
  status: "payment_verified" | "payment_pending" | "payment_failed";
  amountMinor: number | null;
  currency: string | null;
  reference: string | null;
  feeMinor: number | null;
}

export interface PaymentAdapter {
  provider: "paystack";
  createCheckout(input: {
    orderReference: string;
    providerReference: string;
    email: string;
    amountMinor: number;
    currency: "GHS";
    callbackUrl?: string;
    metadata?: Record<string, string | number | null>;
  }): Promise<CheckoutSessionResult>;
  verify(providerReference: string): Promise<VerifyResult>;
}

function paystackKeys() {
  return {
    secret: process.env.PAYSTACK_SECRET_KEY ?? "",
    public: process.env.PAYSTACK_PUBLIC_KEY ?? "",
    webhook: process.env.PAYSTACK_WEBHOOK_SECRET ?? "",
  };
}

const paystackAdapter: PaymentAdapter = {
  provider: "paystack",

  async createCheckout(input) {
    const { secret } = paystackKeys();
    if (!secret) throw new Error("PAYSTACK_SECRET_KEY not configured");
    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: input.email,
        amount: input.amountMinor, // subunits: GHS pesewas
        currency: input.currency,
        reference: input.providerReference,
        metadata: input.metadata,
        callback_url: input.callbackUrl ?? `${env.baseUrl}/orders/${input.orderReference}`,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string };
    };
    if (!res.ok || !body.status || !body.data?.authorization_url) {
      const detail = typeof body.message === "string" && body.message.trim() ? `: ${body.message.trim()}` : "";
      throw new Error(`Paystack initialize failed (${res.status})${detail}`);
    }
    return { checkoutUrl: body.data.authorization_url };
  },

  async verify(providerReference) {
    const { secret } = paystackKeys();
    if (!secret) throw new Error("PAYSTACK_SECRET_KEY not configured");
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(providerReference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      status?: boolean;
      data?: { status?: string; amount?: number; currency?: string; reference?: string; fees?: number | null };
    };
    const d = body.data ?? {};
    const reference = typeof d.reference === "string" ? d.reference : null;
    const exactReference = reference === providerReference;
    const feeMinor = typeof d.fees === "number" && Number.isSafeInteger(d.fees) && d.fees >= 0 ? d.fees : null;
    if (res.ok && body.status === true && exactReference && d.status === "success") return { status: "payment_verified", amountMinor: d.amount ?? null, currency: d.currency ?? null, reference, feeMinor };
    if (res.ok && body.status === true && exactReference && (d.status === "failed" || d.status === "abandoned")) return { status: "payment_failed", amountMinor: d.amount ?? null, currency: d.currency ?? null, reference, feeMinor };
    return { status: "payment_pending", amountMinor: d.amount ?? null, currency: d.currency ?? null, reference, feeMinor };
  },
};

/**
 * The platform's payment gateway. Paystack only - no sandbox or fallback gateway.
 */
export function getPaymentAdapter(_provider?: string): PaymentAdapter {
  return paystackAdapter;
}

/**
 * Server-side payment confirmation - the ONLY path that marks a payment verified
 * (section 12.4). Amount and currency are re-checked; mismatch goes to manual review.
 * Idempotent: a second call with the same intent is a no-op.
 */
export async function confirmPaymentSuccess(
  intentId: string,
  verified: { amountMinor: number | null; currency: string | null; gatewayFeeMinor?: number | null }
): Promise<{ alreadyVerified: boolean; mismatch: boolean }> {
  const intent = await db.paymentIntent.findUnique({ where: { id: intentId }, include: { order: true } });
  if (!intent) throw new Error("Payment intent not found");
  const exactFee = verified.gatewayFeeMinor != null && Number.isSafeInteger(verified.gatewayFeeMinor) && verified.gatewayFeeMinor >= 0 ? verified.gatewayFeeMinor : null;
  if ([PAYMENT_STATUS.PAYMENT_VERIFIED, PAYMENT_STATUS.REFUND_PENDING].includes(intent.status as never)) {
    if (intent.provider === "paystack" && intent.gatewayFeeMinor == null && exactFee != null) {
      await db.$transaction(async (tx) => {
        const feeClaim = await tx.paymentIntent.updateMany({
          where: { id: intentId, status: PAYMENT_STATUS.PAYMENT_VERIFIED, gatewayFeeMinor: null },
          data: { gatewayFeeMinor: exactFee },
        });
        if (feeClaim.count > 0) await tx.platformLedgerEntry.create({
          data: { orderId: intent.internalOrderId, entryType: "gateway_fee", amountMinor: -exactFee, currency: intent.currency, reference: `paystack-fee:${intent.providerReference}` },
        });
      });
    }
    if (intent.status === PAYMENT_STATUS.PAYMENT_VERIFIED) {
      if (intent.order.resellerId) {
        await creditResellerForSale({
          resellerId: intent.order.resellerId,
          reference: intent.order.publicReference,
          sellingPriceMinor: intent.order.sellingPriceMinor,
          basePriceMinor: intent.order.basePriceMinor,
          orderId: intent.order.id,
        });
      }
      // A verified replay may be the first process to resume after an interrupted
      // webhook. Try dispatch after the earnings post; the fulfilment claim keeps
      // a concurrent or previously-started supplier request from being duplicated.
      const fulfil = await fulfilPaidOrder(intent.internalOrderId);
      if (fulfil.outcome === "failed_refund_pending") {
        await db.paymentIntent.update({ where: { id: intentId }, data: { status: PAYMENT_STATUS.REFUND_PENDING } });
      }
    }
    return { alreadyVerified: true, mismatch: false };
  }

  // Missing provider fields are not evidence of payment. Fail closed instead
  // of accepting an incomplete or malformed verification response.
  const amountMismatch = verified.amountMinor === null || verified.amountMinor !== intent.amountMinor;
  const currencyMismatch = verified.currency === null || verified.currency.toUpperCase() !== intent.currency.toUpperCase();
  if (amountMismatch || currencyMismatch) {
    await db.paymentIntent.updateMany({ where: { id: intentId, status: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { status: PAYMENT_STATUS.PAYMENT_PENDING } });
    await db.internalOrder.updateMany({ where: { id: intent.internalOrderId, paymentStatus: { in: ["created", PAYMENT_STATUS.AWAITING_PAYMENT, PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_PENDING } });
    await writeAudit({
      action: "payment.mismatch",
      entityType: "payment_intent",
      entityId: intentId,
      newValue: { expected: intent.amountMinor, received: verified.amountMinor, currency: verified.currency },
    });
    return { alreadyVerified: false, mismatch: true };
  }

  // Atomic guard: only the first transition writes the ledger entry.
  const claimed = await db.$transaction(async (tx) => {
    const updated = await tx.paymentIntent.updateMany({
      where: { id: intentId, status: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING, PAYMENT_STATUS.PAYMENT_FAILED] } },
      data: { status: PAYMENT_STATUS.PAYMENT_VERIFIED, verifiedAt: new Date(), ...(intent.provider === "paystack" && exactFee != null ? { gatewayFeeMinor: exactFee } : {}) },
    });
    if (updated.count === 0) return false;
    const orderUpdated = await tx.internalOrder.updateMany({
      where: { id: intent.internalOrderId, paymentStatus: { in: ["created", PAYMENT_STATUS.AWAITING_PAYMENT, PAYMENT_STATUS.PAYMENT_PENDING, PAYMENT_STATUS.PAYMENT_FAILED] } },
      data: { paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED },
    });
    if (orderUpdated.count === 0) throw new Error("Order is no longer awaiting payment");
    await tx.platformLedgerEntry.create({
      data: { orderId: intent.internalOrderId, entryType: "sale", amountMinor: intent.amountMinor, currency: intent.currency, reference: intent.providerReference },
    });
    if (intent.provider === "paystack" && exactFee != null) await tx.platformLedgerEntry.create({
      data: { orderId: intent.internalOrderId, entryType: "gateway_fee", amountMinor: -exactFee, currency: intent.currency, reference: `paystack-fee:${intent.providerReference}` },
    });
    return true;
  });
  if (!claimed) return { alreadyVerified: true, mismatch: false };

  // Make reseller and parent earnings available as soon as payment is verified,
  // before contacting the supplier. Supplier completion remains an independent
  // delivery state; a later refund reverses the ledger through markOrderRefunded.
  if (intent.order.resellerId) {
    await creditResellerForSale({
      resellerId: intent.order.resellerId,
      reference: intent.order.publicReference,
      sellingPriceMinor: intent.order.sellingPriceMinor,
      basePriceMinor: intent.order.basePriceMinor,
      orderId: intent.order.id,
    });
  }

  // Exactly one fulfilment workflow per paid order (fulfilment claim + state machine).
  const fulfil = await fulfilPaidOrder(intent.internalOrderId);
  if (fulfil.outcome === "failed_refund_pending") {
    await db.paymentIntent.update({ where: { id: intentId }, data: { status: PAYMENT_STATUS.REFUND_PENDING } });
  }
  return { alreadyVerified: false, mismatch: false };
}

/** Mark a provider-confirmed failure without overwriting a concurrently verified payment. */
export async function markPaymentFailed(intentId: string): Promise<boolean> {
  const intent = await db.paymentIntent.findUnique({ where: { id: intentId }, select: { internalOrderId: true } });
  if (!intent) return false;
  const changed = await db.$transaction(async (tx) => {
    const updated = await tx.paymentIntent.updateMany({
      where: { id: intentId, status: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] } },
      data: { status: PAYMENT_STATUS.PAYMENT_FAILED },
    });
    if (updated.count === 0) return false;
    await tx.internalOrder.updateMany({
      where: { id: intent.internalOrderId, paymentStatus: { in: ["created", "awaiting_payment", PAYMENT_STATUS.PAYMENT_PENDING] } },
      data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED },
    });
    return true;
  });
  if (changed) await writeAudit({ action: "payment.provider_failed", entityType: "payment_intent", entityId: intentId, newValue: { status: PAYMENT_STATUS.PAYMENT_FAILED } });
  return changed;
}

/** Mark an order abandoned when checkout expired without confirmed payment. */
export async function markOrderExpiredIfUnpaid(orderId: string): Promise<void> {
  const order = await db.internalOrder.findUnique({ where: { id: orderId } });
  if (!order) return;
  if (![PAYMENT_STATUS.CREATED, PAYMENT_STATUS.AWAITING_PAYMENT].includes(order.paymentStatus as never)) return;
  await db.internalOrder.update({ where: { id: orderId }, data: { paymentStatus: PAYMENT_STATUS.ABANDONED, supplierStatus: SUPPLIER_STATUS.CANCELLED } });
}
