import { db } from "@/lib/db";
import { confirmBulkPaymentSuccess, confirmPaymentSuccess, getPaymentAdapter, markPaymentFailed } from "@/lib/payments";

export interface PaystackReconciliationResult {
  checked: number;
  verified: number;
  failed: number;
  pending: number;
  mismatched: number;
  errors: number;
}

/** Verify a bounded oldest-first batch; unknown and network-error results stay pending. */
export async function verifyPendingPaystackIntents(maxIntents = 9): Promise<PaystackReconciliationResult> {
  const take = Number.isFinite(maxIntents) ? Math.max(1, Math.min(25, Math.floor(maxIntents))) : 9;
  const intents = await db.paymentIntent.findMany({
    where: {
      provider: "paystack",
      status: { in: ["created", "payment_pending"] },
      order: { paymentStatus: { in: ["created", "awaiting_payment", "payment_pending"] }, adminDeletedAt: null },
    },
    select: { id: true, providerReference: true },
    orderBy: { createdAt: "asc" },
    take,
  });
  const result: PaystackReconciliationResult = { checked: intents.length, verified: 0, failed: 0, pending: 0, mismatched: 0, errors: 0 };
  let cursor = 0;
  const worker = async () => {
    while (cursor < intents.length) {
      const intent = intents[cursor++];
      try {
        const verified = await getPaymentAdapter("paystack").verify(intent.providerReference);
        if (verified.status === "payment_verified") {
          const confirmation = await confirmPaymentSuccess(intent.id, {
            amountMinor: verified.amountMinor,
            currency: verified.currency,
            gatewayFeeMinor: verified.feeMinor,
          });
          if (confirmation.mismatch) result.mismatched += 1;
          else result.verified += 1;
        } else if (verified.status === "payment_failed") {
          if (await markPaymentFailed(intent.id)) result.failed += 1;
          else result.pending += 1;
        } else {
          result.pending += 1;
        }
      } catch {
        // A provider, network or configuration error is not evidence of failure.
        result.errors += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, intents.length) }, () => worker()));
  return result;
}

/** Verify a bounded batch of pending Paystack bulk checkouts across main and reseller stores. */
export async function verifyPendingPaystackBulkCheckouts(maxCheckouts = 5): Promise<PaystackReconciliationResult> {
  const take = Number.isFinite(maxCheckouts) ? Math.max(1, Math.min(10, Math.floor(maxCheckouts))) : 5;
  const batches = await db.bulkCheckout.findMany({
    where: { provider: "paystack", paymentStatus: { in: ["created", "payment_pending"] } },
    select: { id: true, providerReference: true },
    orderBy: { updatedAt: "asc" },
    take,
  });
  const result: PaystackReconciliationResult = { checked: batches.length, verified: 0, failed: 0, pending: 0, mismatched: 0, errors: 0 };
  let cursor = 0;
  const worker = async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor++];
      try {
        // Rotate unresolved references so older pending batches cannot starve newer ones.
        await db.bulkCheckout.updateMany({ where: { id: batch.id, paymentStatus: { in: ["created", "payment_pending"] } }, data: { updatedAt: new Date() } });
        const verified = await getPaymentAdapter("paystack").verify(batch.providerReference);
        if (verified.reference !== batch.providerReference) {
          result.pending += 1;
        } else if (verified.status === "payment_verified") {
          const confirmation = await confirmBulkPaymentSuccess(batch.providerReference, {
            amountMinor: verified.amountMinor, currency: verified.currency, gatewayFeeMinor: verified.feeMinor,
          });
          if (confirmation.mismatch) result.mismatched += 1;
          else result.verified += 1;
        } else if (verified.status === "payment_failed") {
          const marked = await db.$transaction(async (tx) => {
            const parent = await tx.bulkCheckout.updateMany({ where: { id: batch.id, paymentStatus: { in: ["created", "payment_pending"] } }, data: { paymentStatus: "payment_failed" } });
            if (!parent.count) return false;
            const items = await tx.bulkCheckoutItem.findMany({ where: { bulkCheckoutId: batch.id }, select: { internalOrderId: true } });
            await tx.internalOrder.updateMany({ where: { id: { in: items.map((item) => item.internalOrderId) }, paymentStatus: { in: ["created", "awaiting_payment", "payment_pending"] } }, data: { paymentStatus: "payment_failed" } });
            return true;
          });
          if (marked) result.failed += 1;
          else result.pending += 1;
        } else {
          result.pending += 1;
        }
      } catch {
        // A provider, network or configuration error is not evidence of failure.
        result.errors += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, batches.length) }, () => worker()));
  return result;
}

/** Recover main-store aggregate payments when a callback or webhook was missed. */
export async function verifyPendingMainBulkCheckouts(maxCheckouts = 3): Promise<PaystackReconciliationResult> {
  const take = Number.isFinite(maxCheckouts) ? Math.max(1, Math.min(10, Math.floor(maxCheckouts))) : 3;
  const batches = await db.bulkCheckout.findMany({
    where: { provider: "paystack", storeScope: "main", resellerId: null, paymentStatus: { in: ["created", "payment_pending"] } },
    select: { id: true, providerReference: true },
    orderBy: { updatedAt: "asc" },
    take,
  });
  const result: PaystackReconciliationResult = { checked: batches.length, verified: 0, failed: 0, pending: 0, mismatched: 0, errors: 0 };
  for (const batch of batches) {
    try {
      // Rotate unknown checkouts so an old unresolved reference cannot starve newer ones.
      await db.bulkCheckout.updateMany({ where: { id: batch.id, paymentStatus: { in: ["created", "payment_pending"] } }, data: { updatedAt: new Date() } });
      const verified = await getPaymentAdapter("paystack").verify(batch.providerReference);
      if (verified.reference !== batch.providerReference) {
        result.pending += 1;
      } else if (verified.status === "payment_verified") {
        const confirmation = await confirmBulkPaymentSuccess(batch.providerReference, {
          amountMinor: verified.amountMinor, currency: verified.currency, gatewayFeeMinor: verified.feeMinor,
        });
        if (confirmation.mismatch) result.mismatched += 1;
        else result.verified += 1;
      } else if (verified.status === "payment_failed") {
        const marked = await db.$transaction(async (tx) => {
          const parent = await tx.bulkCheckout.updateMany({ where: { id: batch.id, paymentStatus: { in: ["created", "payment_pending"] } }, data: { paymentStatus: "payment_failed" } });
          if (!parent.count) return false;
          const items = await tx.bulkCheckoutItem.findMany({ where: { bulkCheckoutId: batch.id }, select: { internalOrderId: true } });
          await tx.internalOrder.updateMany({ where: { id: { in: items.map((item) => item.internalOrderId) }, paymentStatus: { in: ["created", "awaiting_payment", "payment_pending"] } }, data: { paymentStatus: "payment_failed" } });
          return true;
        });
        if (marked) result.failed += 1;
        else result.pending += 1;
      } else {
        result.pending += 1;
      }
    } catch {
      // A provider, network or configuration error is not evidence of failure.
      result.errors += 1;
    }
  }
  return result;
}
