import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { normalizeGhanaPhone } from "@/lib/phone";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { env } from "@/lib/env";

/**
 * POST /api/checkout/create
 * Hands the guest to the existing DataGHmart shop checkout. The payment is
 * initialized by the current store's Paystack account; this app never uses its
 * own Paystack credentials or creates a second payment intent.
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
  if (currentProduct.priceMinor !== quote.sellingPriceMinor) {
    return err("The bundle price has changed. Please refresh the page and review the current price.", 409, "price_changed");
  }

  const meta = supplier.meta ? (JSON.parse(supplier.meta) as { checkoutProvider?: string; publicApiBase?: string; storeSlug?: string }) : {};
  if (meta.checkoutProvider !== "current_store") return err("Checkout is not configured", 503, "checkout_unavailable");
  // Store-configured overrides win; otherwise the two shared pull env variables
  // (DATAMART_PUBLIC_API_BASE_URL / DATAMART_PUBLIC_STORE_SLUG) drive the handoff.
  const base = (meta.publicApiBase ?? env.datamartPublicBaseUrl).replace(/\/$/, "");
  const storeSlug = meta.storeSlug ?? env.datamartStoreSlug;
  const recipient = phone.startsWith("+233") ? `0${phone.slice(4)}` : phone;
  try {
    const response = await fetch(`${base}/agent-stores/stores/${encodeURIComponent(storeSlug)}/purchase/initialize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)" },
      body: JSON.stringify({
        productId: currentProduct.upstreamProductId,
        phoneNumber: recipient,
        customerEmail: body.email ?? `customer_${recipient.replace(/\D/g, "")}@datamartgh.shop`,
        customerName: body.recipientName ?? "DataGHmart customer",
        quantity: 1,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const result = (await response.json().catch(() => ({}))) as { status?: string; message?: string; data?: { authorizationUrl?: string; transactionId?: string } };
    if (!response.ok || result.status !== "success" || !result.data?.authorizationUrl) {
      return err(result.message ?? "Could not reach the existing DataGHmart checkout", 502, "checkout_unavailable");
    }
    await db.quote.update({ where: { id: quote.id }, data: { status: "consumed" } });
    return ok({ reference: result.data.transactionId ?? quote.id, checkoutUrl: result.data.authorizationUrl, provider: "datamart_store_paystack", amountMinor: quote.sellingPriceMinor }, 201);
  } catch (e) {
    console.error("[checkout/create] current store handoff failed:", e instanceof Error ? e.message : e);
    return err("Could not reach the existing DataGHmart checkout - please try again", 502, "checkout_unavailable");
  }
});
