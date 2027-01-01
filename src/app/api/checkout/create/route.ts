import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { normalizeGhanaPhone } from "@/lib/phone";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { activeResellerByCode, effectiveResellerPriceMinor, resellerBasePriceMinor } from "@/lib/storefront-pricing";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { getPaymentAdapter } from "@/lib/payments";
import { env } from "@/lib/env";
import { originCheckoutPath } from "@/lib/finance";
import { checkoutInitializationFailure, unavailableBundleMessage } from "@/lib/checkout-availability";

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
 * Main-store and reseller orders use Paystack through the platform adapter. The
 * main-store callback is pinned to APP_BASE_URL; the charge is the exact
 * reseller-published price, not the catalog item's admin-store price.
 *
 * Both paths persist a single order/payment intent. A paid reseller order is
 * fulfilled through the supplier adapter after server-side Paystack verification;
 * DataMat main-store orders are verified and fulfilled through DataMat's store
 * transaction flow.
 */
export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ quoteId?: string; phone?: string; email?: string; resellerCode?: string; recipientName?: string }>(req);
  const phone = normalizeGhanaPhone(body.phone ?? "");
  if (!phone) return err("A valid recipient phone number is required");

  const quote = await db.quote.findUnique({ where: { id: body.quoteId ?? "" }, include: { product: true } });
  if (!quote || quote.status !== "active" || quote.expiresAt < new Date()) {
    return err("Quote expired - please start again", 422, "quote_expired");
  }

  const requestedResellerCode = body.resellerCode?.trim() ?? "";
  const reseller = await activeResellerByCode(requestedResellerCode);
  if (requestedResellerCode && !reseller) {
    return err("This reseller storefront is unavailable. Please return to the store and try again.", 404, "reseller_unavailable");
  }

  const supplier = await db.supplier.findFirst({ where: { internalCode: "datamart_simple", enabled: true } });
  const mapping = supplier
    ? await db.supplierCatalogueProduct.findFirst({
        where: {
          supplierId: supplier.id,
          canonicalSku: quote.sku,
          isActive: true,
          availability: "available",
        },
      })
    : null;
  if (!supplier || !mapping) return err("This bundle is temporarily unavailable", 409, "supplier_unavailable");

  const currentProduct = await getCurrentStoreProduct(quote.sku, { requireFreshStock: true, resellerId: reseller?.id });
  if (!currentProduct || !currentProduct.upstreamProductId) {
    return err(unavailableBundleMessage(quote.product.network), 409, "bundle_unavailable");
  }

  // Re-resolve the amount from server-owned pricing at checkout. Never trust a
  // browser-supplied amount, and never let a reseller fall back to main-store
  // pricing if its attribution code is missing or inactive.
  const orderBasePriceMinor = reseller
    ? await resellerBasePriceMinor(quote.sku, currentProduct.priceMinor)
    : currentProduct.priceMinor;
  const expectedPriceMinor = reseller
    ? (await effectiveResellerPriceMinor(reseller.code, quote.sku, currentProduct.priceMinor)) ?? null
    : currentProduct.priceMinor;
  if (expectedPriceMinor == null || quote.sellingPriceMinor !== expectedPriceMinor) {
    return err("The bundle price has changed. Please refresh the page and review the current price.", 409, "price_changed");
  }

  const customer = await db.customer.upsert({
    where: { normalizedPhone: phone },
    create: { normalizedPhone: phone, resellerId: reseller?.id ?? null, name: body.recipientName?.trim() || null },
    update: {
      ...(reseller ? { resellerId: reseller.id } : {}),
      ...(body.recipientName?.trim() ? { name: body.recipientName.trim().slice(0, 120) } : {}),
    },
  });
  const publicReference = newOrderReference();

  let provider: "paystack" | "datamart_store";
  let providerReference = publicReference;
  let checkoutUrl: string;
  try {
    if (reseller) {
      // Paystack accepts pesewas. quote.sellingPriceMinor is the validated
      // reseller storefront amount in pesewas, not the upstream/admin price.
      const checkout = await getPaymentAdapter("paystack").createCheckout({
        orderReference: publicReference,
        providerReference,
        email: body.email?.trim() || `customer_${phone.replace(/\D/g, "")}@dataghmart.com`,
        amountMinor: quote.sellingPriceMinor,
        currency: "GHS",
        callbackUrl: `${req.nextUrl.origin}${originCheckoutPath(reseller.username, publicReference)}`,
        metadata: {
          product: quote.sku,
          network: quote.product.network,
          recipient: phone,
          resellerId: reseller.id,
          storefront: reseller.username,
          sellingPriceMinor: quote.sellingPriceMinor,
          basePriceMinor: orderBasePriceMinor,
        },
      });
      provider = "paystack";
      checkoutUrl = checkout.checkoutUrl;
    } else {
      // The admin/main storefront uses the configured DataMart agent-store
      // checkout, whose Paystack account belongs to the DataGHmart DataMart
      // store. DataMart remains both the payment owner and fulfilment source;
      // the callback asks it to return the customer to our confirmation page.
      const meta = supplier.meta
        ? (JSON.parse(supplier.meta) as { checkoutProvider?: string; publicApiBase?: string; storeSlug?: string })
        : {};
      if (meta.checkoutProvider !== "current_store") return err("DataMart storefront checkout is not configured", 503, "checkout_unavailable");

      const base = (meta.publicApiBase ?? env.datamartPublicBaseUrl).replace(/\/$/, "");
      const storeSlug = meta.storeSlug ?? env.datamartStoreSlug;
      const recipient = phone.startsWith("+233") ? `0${phone.slice(4)}` : phone;
      const returnUrl = `${env.baseUrl}/payment-confirmation/${encodeURIComponent(publicReference)}`;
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
      const result = (await response.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { authorizationUrl?: string; authorization_url?: string; checkoutUrl?: string; transactionId?: string; reference?: string };
      };
      const data = result.data;
      const dataMartCheckoutUrl = data?.authorizationUrl ?? data?.authorization_url ?? data?.checkoutUrl;
      if (!response.ok || result.status !== "success" || !dataMartCheckoutUrl) {
        console.error("[checkout/create] DataMart checkout initialization rejected:", response.status, result.message ?? "unknown error");
        const failure = checkoutInitializationFailure(result.message ?? "");
        return err(failure.error, failure.status, failure.code);
      }
      provider = "datamart_store";
      providerReference = data?.transactionId ?? data?.reference ?? publicReference;
      checkoutUrl = dataMartCheckoutUrl;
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
        // For reseller orders, base is the admin-assigned agent price. For
        // main-store orders, base is the customer price captured at checkout.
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
        provider,
        providerReference,
        amountMinor: quote.sellingPriceMinor,
        currency: "GHS",
        status: "payment_pending",
        checkoutUrl,
      },
    });
    await db.quote.update({ where: { id: quote.id }, data: { status: "consumed" } });
    return ok(
      {
        reference: publicReference,
        checkoutUrl,
        provider,
        amountMinor: quote.sellingPriceMinor,
      },
      201
    );
  } catch (e) {
    console.error("[checkout/create] checkout initialization failed:", e instanceof Error ? e.message : e);
    return err("Secure payment checkout is temporarily unavailable. Please try again shortly.", 502, "payment_unavailable");
  }
});
