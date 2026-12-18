import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { normalizeGhanaPhone } from "@/lib/phone";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { activeResellerByCode, effectiveResellerPriceMinor, resellerBasePriceMinor } from "@/lib/storefront-pricing";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { getPaymentAdapter } from "@/lib/payments";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Public platform order reference, e.g. DGH-7KQ2X1. */
function newOrderReference(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += REF_ALPHABET[b % REF_ALPHABET.length];
  return `DGH-${s}`;
}

/**
 * POST /api/checkout/create
 * Hands the guest to the existing DataGHmart shop checkout. The payment is
 * initialized by the current store's Paystack account; this app never uses its
 * own Paystack credentials or creates a second payment intent.
 *
 * Platform order record: every handoff sale now creates a real InternalOrder +
 * PaymentIntent (DGH- reference) so tracking, admin dashboards and agent
 * profit sharing work end-to-end. Agent storefronts charge the agent's
 * published price (ResellerPrice) - validated against the quote snapshot.
 */
export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ quoteId?: string; phone?: string; email?: string; resellerCode?: string; recipientName?: string }>(req);
  const phone = normalizeGhanaPhone(body.phone ?? "");
  if (!phone) return err("A valid recipient phone number is required");

  const quote = await db.quote.findUnique({ where: { id: body.quoteId ?? "" }, include: { product: true } });
  if (!quote || quote.status !== "active" || quote.expiresAt < new Date()) {
    return err("Quote expired - please start again", 422, "quote_expired");
  }

  const supplier = await db.supplier.findFirst({ where: { internalCode: "datamart_simple", enabled: true } });
  const mapping = supplier
    ? await db.supplierCatalogueProduct.findFirst({
        where: { supplierId: supplier.id, canonicalSku: quote.sku, availability: "available" },
      })
    : null;
  if (!supplier || !mapping) return err("This bundle is temporarily unavailable", 409, "supplier_unavailable");

  const currentProduct = await getCurrentStoreProduct(quote.sku);
  if (!currentProduct || !currentProduct.upstreamProductId) {
    return err("The current customer-store price is temporarily unavailable. Please try again shortly.", 503, "price_unavailable");
  }

  // Attribution + agent pricing: the agent's storefront price (when set for
  // this SKU) replaces the base store price and must match the quote exactly.
  const reseller = await activeResellerByCode(body.resellerCode);
  const orderBasePriceMinor = reseller ? await resellerBasePriceMinor(quote.sku, currentProduct.priceMinor) : currentProduct.priceMinor;
  const expectedPriceMinor =
    reseller
      ? (await effectiveResellerPriceMinor(reseller.code, quote.sku, currentProduct.priceMinor)) ?? currentProduct.priceMinor
      : currentProduct.priceMinor;
  if (quote.sellingPriceMinor !== expectedPriceMinor) {
    return err("The bundle price has changed. Please refresh the page and review the current price.", 409, "price_changed");
  }

  // Customer + platform order record (tracking, dashboards, profit sharing).
  const customer = await db.customer.upsert({
    where: { normalizedPhone: phone },
    create: { normalizedPhone: phone, resellerId: reseller?.id ?? null },
    update: reseller ? { resellerId: reseller.id } : {},
  });
  const publicReference = newOrderReference();

  try {
    const checkout = await getPaymentAdapter("paystack").createCheckout({
      orderReference: publicReference,
      providerReference: publicReference,
      email: body.email ?? `customer_${phone.replace(/\D/g, "")}@dataghmart.customer`,
      amountMinor: quote.sellingPriceMinor,
      currency: "GHS",
      metadata: {
        product: quote.sku,
        network: quote.product.network,
        recipient: phone,
        resellerId: reseller?.id ?? null,
        storefront: reseller?.username ?? "main",
      },
    });
    const order = await db.internalOrder.create({
      data: {
        publicReference,
        customerId: customer.id,
        resellerId: reseller?.id ?? null,
        sku: quote.sku,
        network: quote.product.network,
        capacityGb: quote.product.capacityGb,
        recipient: phone,
        sellingPriceMinor: quote.sellingPriceMinor,
        // Price snapshots at sale time: the admin's (main-store) price and the
        // upstream cost. Reseller profit = selling - base; admin margin = base - cost.
        basePriceMinor: orderBasePriceMinor,
        costPriceMinor: currentProduct.costMinor,
        paymentStatus: PAYMENT_STATUS.PAYMENT_PENDING,
        supplierStatus: SUPPLIER_STATUS.SUPPLIER_PROCESSING,
        homeSupplierId: supplier.id,
      },
    });
    await db.paymentIntent.create({
      data: {
        internalOrderId: order.id,
        provider: "paystack",
        providerReference: publicReference,
        amountMinor: quote.sellingPriceMinor,
        currency: "GHS",
        status: "payment_pending",
        checkoutUrl: checkout.checkoutUrl,
      },
    });
    await db.quote.update({ where: { id: quote.id }, data: { status: "consumed" } });
    return ok(
      { reference: publicReference, checkoutUrl: checkout.checkoutUrl, provider: "paystack", amountMinor: quote.sellingPriceMinor },
      201
    );
  } catch (e) {
    console.error("[checkout/create] current store handoff failed:", e instanceof Error ? e.message : e);
    return err("Secure payment checkout is temporarily unavailable. Please try again shortly.", 502, "payment_unavailable");
  }
});
