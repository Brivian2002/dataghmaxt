import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { getPaymentAdapter } from "@/lib/payments";
import { confirmPaymentSuccess } from "@/lib/payments";
import { PAYMENT_STATUS } from "@/lib/state";
import { originCheckoutPath } from "@/lib/finance";
import { env } from "@/lib/env";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { unavailableBundleMessage } from "@/lib/checkout-availability";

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

  const currentProduct = await getCurrentStoreProduct(order.sku, { requireFreshStock: true, resellerId: order.resellerId });
  if (!currentProduct) {
    return err(unavailableBundleMessage(order.network), 409, "bundle_out_of_stock");
  }

  // Legacy DataMart intents can still be resumed safely. New main-store orders
  // use the platform Paystack account and the canonical DataGHmart callback.
  if (intent.provider === "datamart_store") {
    if (!intent.checkoutUrl) return err("This DataMat checkout cannot be resumed safely. Please start a new order.", 409, "checkout_unavailable");
    return ok({ reference: order.publicReference, checkoutUrl: intent.checkoutUrl, paid: false, provider: "datamart_store" });
  }

  const adapter = getPaymentAdapter(intent.provider);
  const callbackUrl = reseller
    ? `${req.nextUrl.origin}${originCheckoutPath(reseller.username, order.publicReference)}`
    : `${env.baseUrl}/payment-confirmation/${encodeURIComponent(order.publicReference)}`;
  const session = await adapter.createCheckout({
    orderReference: order.publicReference,
    providerReference: intent.providerReference,
    email: `guest.${order.recipient.slice(-4)}@dataghmart.com`,
    amountMinor: intent.amountMinor,
    currency: "GHS",
    callbackUrl,
  });
  await db.paymentIntent.update({ where: { id: intent.id }, data: { checkoutUrl: session.checkoutUrl } });
  return ok({ reference: order.publicReference, checkoutUrl: session.checkoutUrl, paid: false });
});
