import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { getPaymentAdapter } from "@/lib/payments";
import { confirmPaymentSuccess } from "@/lib/payments";
import { PAYMENT_STATUS } from "@/lib/state";
import { originCheckoutPath } from "@/lib/finance";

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
  const reseller = order.resellerId
    ? await db.reseller.findUnique({ where: { id: order.resellerId }, select: { username: true } })
    : null;
  if ([PAYMENT_STATUS.PAYMENT_VERIFIED, PAYMENT_STATUS.REFUNDED].includes(order.paymentStatus as never)) {
    return ok({ reference: order.publicReference, checkoutUrl: intent.checkoutUrl, paid: true });
  }

  // Main-store checkout belongs to DataMat. Reuse its existing hosted session;
  // never send that order through the platform Paystack account on a retry.
  if (intent.provider === "datamart_store") {
    if (!intent.checkoutUrl) return err("This DataMat checkout cannot be resumed safely. Please start a new order.", 409, "checkout_unavailable");
    return ok({ reference: order.publicReference, checkoutUrl: intent.checkoutUrl, paid: false, provider: "datamart_store" });
  }

  const adapter = getPaymentAdapter(intent.provider);
  const session = await adapter.createCheckout({
    orderReference: order.publicReference,
    providerReference: intent.providerReference,
    email: `guest.${order.recipient.slice(-4)}@dataghmart.com`,
    amountMinor: intent.amountMinor,
    currency: "GHS",
    callbackUrl: `${req.nextUrl.origin}${originCheckoutPath(reseller?.username ?? null, order.publicReference)}`,
  });
  await db.paymentIntent.update({ where: { id: intent.id }, data: { checkoutUrl: session.checkoutUrl } });
  return ok({ reference: order.publicReference, checkoutUrl: session.checkoutUrl, paid: false });
});
