import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { normalizeGhanaPhone, detectNetwork } from "@/lib/phone";
import { assignHomeSupplier } from "@/lib/routing";
import { getPaymentAdapter } from "@/lib/payments";
import { PAYMENT_STATUS, SUPPLIER_STATUS, newPublicReference } from "@/lib/state";

/**
 * POST /api/checkout/create
 * Creates the internal order + payment intent and initializes hosted checkout.
 * New customers get their weighted home-supplier assignment persisted here (4.4).
 */
export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ quoteId?: string; phone?: string; email?: string; resellerCode?: string; recipientName?: string }>(req);
  const phone = normalizeGhanaPhone(body.phone ?? "");
  if (!phone) return err("A valid recipient phone number is required");

  const quote = await db.quote.findUnique({ where: { id: body.quoteId ?? "" }, include: { product: true } });
  if (!quote || quote.status !== "active" || quote.expiresAt < new Date()) {
    return err("Quote expired - please start again", 422, "quote_expired");
  }

  // resolve customer (guests identified by normalized phone, section 4.1)
  let customer = await db.customer.findUnique({ where: { normalizedPhone: phone } });
  let isNewCustomer = false;
  if (!customer) {
    let resellerId: string | null = null;
    if (body.resellerCode) {
      const r = await db.reseller.findUnique({ where: { code: body.resellerCode.trim().toUpperCase() } });
      if (r?.status === "active") resellerId = r.id;
    }
    customer = await db.customer.create({ data: { normalizedPhone: phone, email: body.email ?? null, resellerId } });
    isNewCustomer = true;
  }

  // home-supplier assignment for new customers (provisional until first order accepted)
  let homeSupplierId: string | null = null;
  if (isNewCustomer) {
    const assignment = await assignHomeSupplier(customer.id);
    homeSupplierId = assignment.supplierId;
  } else {
    homeSupplierId = (await db.customerSupplierAssignment.findUnique({ where: { customerId: customer.id } }))?.supplierId ?? null;
  }

  const publicReference = newPublicReference();
  const order = await db.internalOrder.create({
    data: {
      publicReference,
      customerId: customer.id,
      resellerId: customer.resellerId,
      sku: quote.sku,
      network: quote.product.network,
      capacityGb: quote.product.capacityGb,
      recipient: phone,
      sellingPriceMinor: quote.sellingPriceMinor,
      paymentStatus: PAYMENT_STATUS.AWAITING_PAYMENT,
      supplierStatus: SUPPLIER_STATUS.NONE,
      homeSupplierId,
    },
  });

  await db.quote.update({ where: { id: quote.id }, data: { status: "consumed" } });

  const provider = "paystack"; // the platform's own Paystack merchant account (section 5)
  const providerReference = `PS-${publicReference}`;
  const intent = await db.paymentIntent.create({
    data: {
      internalOrderId: order.id,
      provider,
      providerReference,
      amountMinor: quote.sellingPriceMinor,
      currency: "GHS",
    },
  });

  try {
    const session = await getPaymentAdapter(provider).createCheckout({
      orderReference: publicReference,
      providerReference,
      email: body.email ?? customer.email ?? `guest.${phone.slice(-4)}@dataghmart.com`,
      amountMinor: quote.sellingPriceMinor,
      currency: "GHS",
    });
    await db.paymentIntent.update({ where: { id: intent.id }, data: { checkoutUrl: session.checkoutUrl, status: PAYMENT_STATUS.PAYMENT_PENDING } });
    return ok({ reference: publicReference, checkoutUrl: session.checkoutUrl, provider, amountMinor: quote.sellingPriceMinor }, 201);
  } catch (e) {
    console.error("[checkout/create] gateway init failed:", e instanceof Error ? e.message : e);
    await db.paymentIntent.update({ where: { id: intent.id }, data: { status: PAYMENT_STATUS.CREATED } });
    return err("Could not reach the payment gateway - please try again", 502, "gateway_unavailable");
  }
});
