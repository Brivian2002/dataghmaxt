import { db } from "@/lib/db";
import { confirmPaymentSuccess, getPaymentAdapter, markPaymentFailed } from "@/lib/payments";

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
