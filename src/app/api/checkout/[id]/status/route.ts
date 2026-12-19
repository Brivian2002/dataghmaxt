import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, withPublic } from "@/lib/api";
import { getPaymentAdapter, confirmPaymentSuccess } from "@/lib/payments";
import { orderStage } from "@/lib/state";
import { verifySinglePayment } from "@/lib/store-transactions";

/**
 * GET /api/checkout/:id/status - id is the public order reference.
 * For live gateways this re-verifies server-side on return from hosted checkout
 * (never trusting the browser redirect alone - section 6.6).
 */
export const GET = withPublic<{ params: Promise<{ id: string }> }>(async (_req: NextRequest, { params }) => {
  const { id } = await params;
  const order = await db.internalOrder.findUnique({
    where: { publicReference: id },
    include: { intents: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!order) return err("Order not found", 404);

  const intent = order.intents[0];
  if (intent && order.paymentStatus !== "payment_verified") {
    if (intent.provider === "datamart_store") {
      await verifySinglePayment(intent.providerReference).catch(() => null);
    } else {
      const verified = await getPaymentAdapter(intent.provider).verify(intent.providerReference).catch(() => null);
      if (verified?.status === "payment_verified") {
        await confirmPaymentSuccess(intent.id, { amountMinor: verified.amountMinor, currency: verified.currency, gatewayFeeMinor: verified.feeMinor });
      }
    }
    if (order.paymentStatus !== "payment_verified") {
      const fresh = await db.internalOrder.findUnique({ where: { id: order.id } });
      if (fresh) {
        return ok({ reference: fresh.publicReference, paymentStatus: fresh.paymentStatus, supplierStatus: fresh.supplierStatus, stage: orderStage(fresh.paymentStatus, fresh.supplierStatus) });
      }
    }
  }

  return ok({
    reference: order.publicReference,
    paymentStatus: order.paymentStatus,
    supplierStatus: order.supplierStatus,
    stage: orderStage(order.paymentStatus, order.supplierStatus),
  });
});
