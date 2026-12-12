import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { getPaymentAdapter } from "@/lib/payments";
import { confirmPaymentSuccess } from "@/lib/payments";
import { PAYMENT_STATUS } from "@/lib/state";

/**
 * POST /api/payments/initialize - (re)initialize hosted checkout for an unpaid order.
 * Returns an existing hosted URL when the gateway session is still alive.
 */
export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ reference?: string }>(req);
  const order = await db.internalOrder.findUnique({ where: { publicReference: body.reference ?? "" }, include: { intents: true } });
  if (!order) return err("Order not found", 404);

  const intent = order.intents[order.intents.length - 1];
  if (!intent) return err("No payment intent for this order", 404);
  if ([PAYMENT_STATUS.PAYMENT_VERIFIED, PAYMENT_STATUS.REFUNDED].includes(order.paymentStatus as never)) {
    return ok({ reference: order.publicReference, checkoutUrl: intent.checkoutUrl, paid: true });
  }

  const adapter = getPaymentAdapter(intent.provider);
  const session = await adapter.createCheckout({
    orderReference: order.publicReference,
    providerReference: intent.providerReference,
    email: `guest.${order.recipient.slice(-4)}@dataghmart.com`,
    amountMinor: intent.amountMinor,
    currency: "GHS",
  });
  await db.paymentIntent.update({ where: { id: intent.id }, data: { checkoutUrl: session.checkoutUrl } });
  return ok({ reference: order.publicReference, checkoutUrl: session.checkoutUrl, paid: false });
});
