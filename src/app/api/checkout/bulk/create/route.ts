import { NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { activeResellerByCode, effectiveResellerPriceMinor, resellerBasePriceMinor } from "@/lib/storefront-pricing";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { unavailableBundleMessage } from "@/lib/checkout-availability";
import { normalizeGhanaPhone } from "@/lib/phone";
import { confirmBulkPaymentSuccess, getPaymentAdapter } from "@/lib/payments";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { env } from "@/lib/env";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
type StoreScope = "main" | "reseller";
function reference(prefix: string) {
  const bytes = randomBytes(7);
  let value = "";
  for (const byte of bytes) value += REF_ALPHABET[byte % REF_ALPHABET.length];
  return `${prefix}-${value}`;
}
function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
function returnUrl(origin: string, storeScope: StoreScope, resellerUsername: string | null, publicReference: string) {
  const path = storeScope === "main"
    ? `/bulk/${encodeURIComponent(publicReference)}`
    : `/${encodeURIComponent(resellerUsername ?? "")}/bulk/${encodeURIComponent(publicReference)}`;
  return new URL(path, origin).toString();
}

async function resumeMainCheckout(
  existing: { id: string; publicReference: string; providerReference: string; email: string | null; amountMinor: number; currency: string; paymentStatus: string; checkoutUrl: string | null; payloadHash: string | null; _count: { items: number }; items: Array<{ internalOrder: { sku: string; network: string } }> },
  payloadHash: string,
  origin: string,
) {
  if (existing.payloadHash !== payloadHash) return err("This basket already has a different checkout request. Review the basket again before starting a new payment.", 409, "idempotency_conflict");
  const statusUrl = returnUrl(origin, "main", null, existing.publicReference);
  if (existing.paymentStatus !== "payment_pending" && existing.paymentStatus !== "created") {
    return ok({ checkoutUrl: statusUrl, reference: existing.publicReference, statusOnly: true });
  }
  if (existing.currency.toUpperCase() !== "GHS") return err("This checkout cannot be resumed with the current currency.", 409, "currency_mismatch");

  const adapter = getPaymentAdapter("paystack");
  try {
    const verification = await adapter.verify(existing.providerReference);
    if (verification.status === "payment_verified" && verification.reference === existing.providerReference) {
      await confirmBulkPaymentSuccess(existing.providerReference, {
        amountMinor: verification.amountMinor,
        currency: verification.currency,
        gatewayFeeMinor: verification.feeMinor,
      });
      return ok({ checkoutUrl: statusUrl, reference: existing.publicReference, statusOnly: true });
    }
    if (verification.status === "payment_failed" && verification.reference === existing.providerReference) {
      return ok({ checkoutUrl: statusUrl, reference: existing.publicReference, statusOnly: true });
    }
  } catch {
    // A verification/network error is not evidence that the payment failed.
    // Retry initialization with the same reference below; never create a second parent.
  }

  const skuCounts = new Map<string, number>();
  for (const item of existing.items) skuCounts.set(item.internalOrder.sku, (skuCounts.get(item.internalOrder.sku) ?? 0) + 1);
  for (const item of existing.items) {
    if (skuCounts.get(item.internalOrder.sku)! > 1) return err(unavailableBundleMessage(item.internalOrder.network), 409, "bundle_stock_unverified");
    const current = await getCurrentStoreProduct(item.internalOrder.sku, { requireFreshStock: true });
    if (!current) return err(unavailableBundleMessage(item.internalOrder.network), 409, "bundle_unavailable");
  }
  if (existing.checkoutUrl) return ok({ checkoutUrl: existing.checkoutUrl, reference: existing.publicReference, resumed: true });

  try {
    const checkout = await adapter.createCheckout({
      orderReference: existing.publicReference,
      providerReference: existing.providerReference,
      email: existing.email ?? `bulk_${existing.publicReference.toLowerCase()}@dataghmart.com`,
      amountMinor: existing.amountMinor,
      currency: "GHS",
      callbackUrl: statusUrl,
      metadata: { bulkScope: "main", bulkReference: existing.publicReference, itemCount: existing._count.items, aggregateAmountMinor: existing.amountMinor },
    });
    await db.bulkCheckout.update({ where: { id: existing.id }, data: { checkoutUrl: checkout.checkoutUrl } });
    return ok({ checkoutUrl: checkout.checkoutUrl, reference: existing.publicReference, resumed: true });
  } catch (error) {
    console.error("[checkout/bulk/create] main Paystack resume failed", error instanceof Error ? error.message : error);
    return err("The existing payment session is still being checked. Retry this same basket shortly.", 502, "payment_initialization_pending");
  }
}

export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{
    storeScope?: StoreScope;
    resellerCode?: string;
    email?: string;
    items?: Array<{ quoteId?: string; recipientName?: string }>;
  }>(req);
  const resellerCode = body.resellerCode?.trim() ?? "";
  const storeScope = body.storeScope ?? (resellerCode ? "reseller" : null);
  if (storeScope !== "main" && storeScope !== "reseller") return err("Choose a storefront for this bulk checkout", 422, "store_scope_required");
  if (storeScope === "main" && resellerCode) return err("Main-store bulk checkout cannot include reseller attribution", 422, "store_scope_mismatch");
  const reseller = storeScope === "reseller" ? await activeResellerByCode(resellerCode) : null;
  if (storeScope === "reseller" && !reseller) return err("This reseller storefront is unavailable", 404, "reseller_unavailable");

  const requested = Array.isArray(body.items) ? body.items : [];
  if (requested.length < 2 || requested.length > 10) return err("Choose between 2 and 10 bundles", 422);
  const quoteIds = requested.map((item) => item.quoteId?.trim() ?? "");
  if (quoteIds.some((id) => !id) || new Set(quoteIds).size !== quoteIds.length) return err("Refresh the basket and try again", 422, "quote_invalid");

  const checkoutEmail = body.email?.trim() || null;
  const normalizedEmail = checkoutEmail?.toLowerCase() ?? null;
  const recipientNames = requested.map((item) => item.recipientName?.trim().slice(0, 120) || null);
  const payloadHash = hash(JSON.stringify({ storeScope, resellerId: reseller?.id ?? null, email: normalizedEmail, items: quoteIds.map((quoteId, index) => ({ quoteId, recipientName: recipientNames[index] })) }));
  // Main-store retries reuse the same parent reference for this exact quote basket.
  // Reseller requests keep their existing checkout behavior unchanged.
  const idempotencyKey = storeScope === "main" ? hash(JSON.stringify({ storeScope, quoteIds })) : null;
  const retryReference = idempotencyKey ? `DGH-B-${idempotencyKey.slice(0, 24).toUpperCase()}` : null;
  if (retryReference) {
    const existing = await db.bulkCheckout.findUnique({
      where: { publicReference: retryReference },
      include: { _count: { select: { items: true } }, items: { select: { internalOrder: { select: { sku: true, network: true } } } } },
    });
    if (existing) return resumeMainCheckout(existing, payloadHash, env.baseUrl);
  }

  const quotes = await db.quote.findMany({ where: { id: { in: quoteIds } }, include: { product: true } });
  const byId = new Map(quotes.map((quote) => [quote.id, quote]));
  const ordered = quoteIds.map((id) => byId.get(id));
  if (ordered.some((quote) => !quote || quote.status !== "active" || quote.expiresAt < new Date())) return err("One or more quotes expired - please review prices again", 422, "quote_expired");
  const validQuotes = ordered as NonNullable<(typeof ordered)[number]>[];
  if (validQuotes.some((quote) => !["MTN", "TELECEL", "AIRTELTIGO"].includes(quote.product.network))) return err("Only standard bundles can use bulk checkout", 422);
  const skuCounts = new Map<string, number>();
  for (const quote of validQuotes) skuCounts.set(quote.sku, (skuCounts.get(quote.sku) ?? 0) + 1);
  const repeatedSku = validQuotes.find((quote) => skuCounts.get(quote.sku)! > 1);
  if (repeatedSku) return err(unavailableBundleMessage(repeatedSku.product.network), 409, "bundle_stock_unverified");
  const normalizedPhones = validQuotes.map((quote) => normalizeGhanaPhone(quote.customerPhone)).filter((phone): phone is string => Boolean(phone));
  if (normalizedPhones.length !== validQuotes.length) return err("One or more recipient numbers are invalid. Refresh the basket and try again.", 422, "phone_invalid");
  if (new Set(normalizedPhones).size !== normalizedPhones.length) return err("Each recipient number must be different", 422, "duplicate_recipient");

  const lines = [] as Array<{ quote: typeof validQuotes[number]; phone: string; recipientName: string | null; basePriceMinor: number; costMinor: number; supplierId: string }>;
  for (let i = 0; i < validQuotes.length; i++) {
    const quote = validQuotes[i];
    const phone = normalizeGhanaPhone(quote.customerPhone);
    if (!phone) return err("One or more recipient numbers are invalid. Refresh the basket and try again.", 422, "phone_invalid");
    const current = await getCurrentStoreProduct(quote.sku, { requireFreshStock: true, resellerId: reseller?.id });
    if (!current) return err(unavailableBundleMessage(quote.product.network), 409, "bundle_unavailable");
    const expected = storeScope === "reseller"
      ? (await effectiveResellerPriceMinor(reseller!.code, quote.sku, current?.priceMinor ?? 0)) ?? null
      : current?.priceMinor ?? null;
    if (!current.upstreamProductId || expected == null || expected !== quote.sellingPriceMinor) return err("A bundle price has changed. Refresh the basket and review the current total.", 409, "price_changed");
    const supplier = await db.supplier.findFirst({ where: { internalCode: "datamart_simple", enabled: true } });
    const mapping = supplier ? await db.supplierCatalogueProduct.findFirst({ where: {
      supplierId: supplier.id,
      canonicalSku: quote.sku,
      isActive: true,
      availability: "available",
    } }) : null;
    if (!supplier || !mapping) return err("A selected bundle is temporarily unavailable", 409, "supplier_unavailable");
    const basePriceMinor = storeScope === "reseller" ? await resellerBasePriceMinor(quote.sku, current.priceMinor) : current.priceMinor;
    lines.push({ quote, phone, recipientName: recipientNames[i], basePriceMinor, costMinor: current.costMinor, supplierId: supplier.id });
  }

  const publicReference = retryReference ?? reference("DGH-B");
  const email = checkoutEmail ?? `bulk_${publicReference.toLowerCase()}@dataghmart.com`;
  const totalMinor = lines.reduce((sum, line) => sum + line.quote.sellingPriceMinor, 0);
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) return err("The total could not be verified. Please review the basket again.", 422, "invalid_total");
  try {
    await db.$transaction(async (tx) => {
      const parent = await tx.bulkCheckout.create({ data: {
        publicReference,
        storeScope,
        resellerId: reseller?.id ?? null,
        email,
        amountMinor: totalMinor,
        providerReference: publicReference,
        ...(retryReference ? { payloadHash } : {}),
      } });
      for (const line of lines) {
        const customer = await tx.customer.upsert({
          where: { normalizedPhone: line.phone },
          create: { normalizedPhone: line.phone, resellerId: reseller?.id ?? null, name: line.recipientName },
          update: { ...(reseller ? { resellerId: reseller.id } : {}), ...(line.recipientName ? { name: line.recipientName } : {}) },
        });
        const child = await tx.internalOrder.create({ data: {
          publicReference: reference("DGH"),
          customerId: customer.id,
          resellerId: reseller?.id ?? null,
          sku: line.quote.sku,
          network: line.quote.product.network,
          capacityGb: line.quote.product.capacityGb,
          recipient: line.phone,
          sellingPriceMinor: line.quote.sellingPriceMinor,
          basePriceMinor: line.basePriceMinor,
          costPriceMinor: line.costMinor,
          paymentStatus: PAYMENT_STATUS.PAYMENT_PENDING,
          supplierStatus: SUPPLIER_STATUS.NONE,
          homeSupplierId: line.supplierId,
        } });
        await tx.bulkCheckoutItem.create({ data: { bulkCheckoutId: parent.id, internalOrderId: child.id, quoteId: line.quote.id, recipientName: line.recipientName } });
        const consumed = await tx.quote.updateMany({ where: { id: line.quote.id, status: "active", expiresAt: { gte: new Date() } }, data: { status: "consumed" } });
        if (consumed.count !== 1) throw new Error("A quote expired during checkout");
      }
    });
  } catch (error) {
    console.error("[checkout/bulk/create] database persistence failed", error instanceof Error ? error.message : error);
    if (retryReference) {
      const existing = await db.bulkCheckout.findUnique({ where: { publicReference: retryReference }, include: { _count: { select: { items: true } }, items: { select: { internalOrder: { select: { sku: true, network: true } } } } } });
      if (existing) return resumeMainCheckout(existing, payloadHash, env.baseUrl);
    }
    return err("Checkout could not be prepared. Please review prices and try again.", 409, "checkout_not_created");
  }

  const callbackUrl = storeScope === "main"
    ? returnUrl(env.baseUrl, "main", null, publicReference)
    : returnUrl(req.nextUrl.origin, "reseller", reseller?.username ?? null, publicReference);
  try {
    const checkout = await getPaymentAdapter("paystack").createCheckout({
      orderReference: publicReference,
      providerReference: publicReference,
      email,
      amountMinor: totalMinor,
      currency: "GHS",
      callbackUrl,
      metadata: {
        bulkReference: publicReference,
        bulkScope: storeScope,
        ...(reseller ? { resellerId: reseller.id } : {}),
        itemCount: lines.length,
        aggregateAmountMinor: totalMinor,
      },
    });
    await db.bulkCheckout.update({ where: { publicReference }, data: { checkoutUrl: checkout.checkoutUrl } }).catch((error) => console.error("[checkout/bulk/create] could not persist checkout URL", error instanceof Error ? error.message : error));
    return ok({ checkoutUrl: checkout.checkoutUrl, reference: publicReference }, 201);
  } catch (error) {
    console.error("[checkout/bulk/create] Paystack initialization failed", error instanceof Error ? error.message : error);
    if (storeScope === "reseller") {
      await db.$transaction(async (tx) => {
        const failed = await tx.bulkCheckout.updateMany({ where: { publicReference, paymentStatus: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED } });
        if (!failed.count) return;
        const batch = await tx.bulkCheckout.findUnique({ where: { publicReference }, select: { items: { select: { internalOrderId: true } } } });
        const orderIds = batch?.items.map((item) => item.internalOrderId) ?? [];
        if (orderIds.length) await tx.internalOrder.updateMany({ where: { id: { in: orderIds }, paymentStatus: { in: ["created", "awaiting_payment", PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED } });
      }).catch((failureError) => console.error("[checkout/bulk/create] failed to record initialization failure", failureError instanceof Error ? failureError.message : failureError));
      return err("Secure payment checkout is temporarily unavailable. Review the basket again before trying once more.", 502, "payment_unavailable");
    }
    // An initialization/network error cannot establish that Paystack did not
    // create a session; keep the same parent and allow retry with this same basket.
    return err("Secure payment checkout could not be confirmed yet. Retry this same basket shortly.", 502, "payment_initialization_pending");
  }
});
