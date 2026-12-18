import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { normalizeGhanaPhone } from "@/lib/phone";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { activeResellerByCode, effectiveResellerPriceMinor, resellerBasePriceMinor } from "@/lib/storefront-pricing";
import { originCheckoutPath } from "@/lib/finance";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { env } from "@/lib/env";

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

  const meta = supplier.meta ? (JSON.parse(supplier.meta) as { checkoutProvider?: string; publicApiBase?: string; storeSlug?: string }) : {};
  if (meta.checkoutProvider !== "current_store") return err("Checkout is not configured", 503, "checkout_unavailable");
  // Store-configured overrides win; otherwise the two shared pull env variables
  // (DATAMART_PUBLIC_API_BASE_URL / DATAMART_PUBLIC_STORE_SLUG) drive the handoff.
  const base = (meta.publicApiBase ?? env.datamartPublicBaseUrl).replace(/\/$/, "");
  const storeSlug = meta.storeSlug ?? env.datamartStoreSlug;
  const recipient = phone.startsWith("+233") ? `0${phone.slice(4)}` : phone;

  // Customer + platform order record (tracking, dashboards, profit sharing).
  const customer = await db.customer.upsert({
    where: { normalizedPhone: phone },
    create: { normalizedPhone: phone, resellerId: reseller?.id ?? null },
    update: reseller ? { resellerId: reseller.id } : {},
  });
  const publicReference = newOrderReference();

  try {
    // Return the customer to the store where the purchase started: a reseller
    // storefront purchase goes back to that storefront's own order-status page,
    // a main-store purchase to the platform tracker (user requirement 1).
    const returnPath = originCheckoutPath(reseller?.username ?? null, publicReference);
    // Use the host that received this checkout request. This prevents a stale
    // APP_BASE_URL from returning customers to the migrated/previous website.
    const returnUrl = `${req.nextUrl.origin}${returnPath}`;
    const response = await fetch(`${base}/agent-stores/stores/${encodeURIComponent(storeSlug)}/purchase/initialize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)" },
      body: JSON.stringify({
        productId: currentProduct.upstreamProductId,
        phoneNumber: recipient,
        customerEmail: body.email ?? `customer_${recipient.replace(/\D/g, "")}@datamartgh.shop`,
        customerName: body.recipientName ?? "DataGHmart customer",
        quantity: 1,
        callback_url: returnUrl,
        return_url: returnUrl,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const result = (await response.json().catch(() => ({}))) as { status?: string; message?: string; data?: { authorizationUrl?: string; authorization_url?: string; checkoutUrl?: string; transactionId?: string; reference?: string } };
    const checkoutUrl = result.data?.authorizationUrl ?? result.data?.authorization_url ?? result.data?.checkoutUrl;
    const storeReference = result.data?.transactionId ?? result.data?.reference ?? publicReference;
    if (!response.ok || result.status !== "success" || !checkoutUrl) {
      return err(result.message ?? "Could not reach the existing DataGHmart checkout", 502, "checkout_unavailable");
    }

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
        provider: "datamart_store",
        providerReference: storeReference,
        amountMinor: quote.sellingPriceMinor,
        currency: "GHS",
        status: "payment_pending",
        checkoutUrl,
      },
    });
    await db.quote.update({ where: { id: quote.id }, data: { status: "consumed" } });
    return ok(
      { reference: publicReference, storeReference, checkoutUrl, provider: "datamart_store_paystack", amountMinor: quote.sellingPriceMinor },
      201
    );
  } catch (e) {
    console.error("[checkout/create] current store handoff failed:", e instanceof Error ? e.message : e);
    return err("Could not reach the existing DataGHmart checkout - please try again", 502, "checkout_unavailable");
  }
});
