import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { verifySinglePayment } from "@/lib/store-transactions";
import { confirmBulkPaymentSuccess, confirmPaymentSuccess, getPaymentAdapter } from "@/lib/payments";

/**
 * POST /api/admin/payments/verify - Verify Transaction button.
 * Direct platform Paystack intents use the Paystack adapter; legacy DataMart
 * Store references retain their existing exact payment/order reconciliation.
 */
export const POST = withAuth(async (req: NextRequest) => {
  const body = await readJson<{ providerReference?: string }>(req);
  const ref = typeof body.providerReference === "string" ? body.providerReference.trim() : "";
  if (!ref) return err("A provider reference is required", 422, "reference_required");
  const bulk = await db.bulkCheckout.findUnique({ where: { providerReference: ref } });
  if (bulk) {
    const verified = await getPaymentAdapter("paystack").verify(ref);
    if (verified.status !== "payment_verified" || verified.reference !== ref) return err("Paystack has not confirmed this exact payment reference", 422, "payment_not_verified");
    const confirmation = await confirmBulkPaymentSuccess(ref, { amountMinor: verified.amountMinor, currency: verified.currency, gatewayFeeMinor: verified.feeMinor });
    return ok({ ok: !confirmation.mismatch, verified: !confirmation.mismatch, mismatch: confirmation.mismatch, provider: "paystack", bulk: true }, confirmation.mismatch ? 422 : 200);
  }
  const intent = await db.paymentIntent.findUnique({ where: { providerReference: ref } });
  if (intent?.provider === "paystack") {
    const verified = await getPaymentAdapter("paystack").verify(ref);
    if (verified.status !== "payment_verified" || verified.reference !== ref) return err("Paystack has not confirmed this exact payment reference", 422, "payment_not_verified");
    const confirmation = await confirmPaymentSuccess(intent.id, { amountMinor: verified.amountMinor, currency: verified.currency, gatewayFeeMinor: verified.feeMinor });
    return ok({ ok: !confirmation.mismatch, verified: !confirmation.mismatch, mismatch: confirmation.mismatch, provider: "paystack" }, confirmation.mismatch ? 422 : 200);
  }
  const result = await verifySinglePayment(ref);
  return ok(result, result.ok ? 200 : 422);
}, ["super_admin", "admin"]);
