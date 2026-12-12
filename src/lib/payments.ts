/**
 * Provider-agnostic payment adapter (section 6).
 * - "paystack": hosted checkout via Paystack Ghana (leading candidate; enable with
 *   PAYMENT_PROVIDER=paystack + secret keys). Amounts travel as GHS pesewas.
 * - "mock": sandbox hosted page at /pay/<reference> for demos without credentials.
 *
 * Raw card data NEVER touches this platform - hosted checkout only (security rule 6.6).
 */
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { fulfilPaidOrder } from "@/lib/routing";
import { writeAudit } from "@/lib/audit";

export interface CheckoutSessionResult {
  checkoutUrl: string;
}

export interface VerifyResult {
  status: "payment_verified" | "payment_pending" | "payment_failed";
  amountMinor: number | null;
  currency: string | null;
}

export interface PaymentAdapter {
  provider: "paystack" | "mock";
  createCheckout(input: {
    orderReference: string;
    providerReference: string;
    email: string;
    amountMinor: number;
    currency: "GHS";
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
        callback_url: `${env.baseUrl}/orders/${input.orderReference}`,
        channels: ["card"], // card-only launch; Visa accepted (section 6.2)
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as { status?: boolean; data?: { authorization_url?: string } };
    if (!res.ok || !body.status || !body.data?.authorization_url) {
      throw new Error(`Paystack initialize failed (${res.status})`);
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
      data?: { status?: string; amount?: number; currency?: string };
    };
    const d = body.data ?? {};
    if (d.status === "success") return { status: "payment_verified", amountMinor: d.amount ?? null, currency: d.currency ?? null };
    if (d.status === "failed" || d.status === "abandoned") return { status: "payment_failed", amountMinor: d.amount ?? null, currency: d.currency ?? null };
    return { status: "payment_pending", amountMinor: d.amount ?? null, currency: d.currency ?? null };
  },
};

const mockAdapter: PaymentAdapter = {
  provider: "mock",
  async createCheckout(input) {
    return { checkoutUrl: `/pay/${input.orderReference}` };
  },
  async verify(providerReference) {
    const intent = await db.paymentIntent.findUnique({ where: { providerReference } });
    if (!intent) return { status: "payment_failed", amountMinor: null, currency: null };
    if (intent.status === PAYMENT_STATUS.PAYMENT_VERIFIED) {
      return { status: "payment_verified", amountMinor: intent.amountMinor, currency: intent.currency };
    }
    if (intent.status === PAYMENT_STATUS.PAYMENT_FAILED || intent.status === PAYMENT_STATUS.ABANDONED) {
      return { status: "payment_failed", amountMinor: intent.amountMinor, currency: intent.currency };
    }
    return { status: "payment_pending", amountMinor: intent.amountMinor, currency: intent.currency };
  },
};

export function getPaymentAdapter(provider?: string): PaymentAdapter {
  const p = provider ?? env.paymentProvider;
  if (p === "paystack") return paystackAdapter;
  if (p === "mock" && process.env.NODE_ENV !== "production") return mockAdapter;
  throw new Error(`Payment provider '${p}' is not enabled for this environment`);
}

/**
 * Server-side payment confirmation - the ONLY path that marks a payment verified
 * (section 12.4). Amount and currency are re-checked; mismatch goes to manual review.
 * Idempotent: a second call with the same intent is a no-op.
 */
export async function confirmPaymentSuccess(
  intentId: string,
  verified: { amountMinor: number | null; currency: string | null }
): Promise<{ alreadyVerified: boolean; mismatch: boolean }> {
  const intent = await db.paymentIntent.findUnique({ where: { id: intentId }, include: { order: true } });
  if (!intent) throw new Error("Payment intent not found");
  if (intent.status === PAYMENT_STATUS.PAYMENT_VERIFIED) return { alreadyVerified: true, mismatch: false };

  const amountMismatch = verified.amountMinor !== null && verified.amountMinor !== intent.amountMinor;
  const currencyMismatch = verified.currency !== null && verified.currency !== intent.currency;
  if (amountMismatch || currencyMismatch) {
    await db.paymentIntent.update({ where: { id: intentId }, data: { status: PAYMENT_STATUS.PAYMENT_PENDING } });
    await db.internalOrder.update({ where: { id: intent.internalOrderId }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_PENDING } });
    await writeAudit({
      action: "payment.mismatch",
      entityType: "payment_intent",
      entityId: intentId,
      newValue: { expected: intent.amountMinor, received: verified.amountMinor, currency: verified.currency },
    });
    return { alreadyVerified: false, mismatch: true };
  }

  // Atomic guard: only the first transition writes the ledger entry.
  const updated = await db.paymentIntent.updateMany({
    where: { id: intentId, status: { not: PAYMENT_STATUS.PAYMENT_VERIFIED } },
    data: { status: PAYMENT_STATUS.PAYMENT_VERIFIED, verifiedAt: new Date() },
  });
  if (updated.count === 0) return { alreadyVerified: true, mismatch: false };

  await db.internalOrder.update({
    where: { id: intent.internalOrderId },
    data: { paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED },
  });
  await db.platformLedgerEntry.create({
    data: { orderId: intent.internalOrderId, entryType: "sale", amountMinor: intent.amountMinor, currency: intent.currency, reference: intent.providerReference },
  });

  // Exactly one fulfilment workflow per paid order (fulfilment claim + state machine).
  const fulfil = await fulfilPaidOrder(intent.internalOrderId);
  if (fulfil.outcome === "failed_refund_pending") {
    await db.paymentIntent.update({ where: { id: intentId }, data: { status: PAYMENT_STATUS.REFUND_PENDING } });
  }
  return { alreadyVerified: false, mismatch: false };
}

/** Mark an order abandoned when checkout expired without confirmed payment. */
export async function markOrderExpiredIfUnpaid(orderId: string): Promise<void> {
  const order = await db.internalOrder.findUnique({ where: { id: orderId } });
  if (!order) return;
  if (![PAYMENT_STATUS.CREATED, PAYMENT_STATUS.AWAITING_PAYMENT].includes(order.paymentStatus as never)) return;
  await db.internalOrder.update({ where: { id: orderId }, data: { paymentStatus: PAYMENT_STATUS.ABANDONED, supplierStatus: SUPPLIER_STATUS.CANCELLED } });
}
