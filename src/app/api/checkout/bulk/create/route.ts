import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { activeResellerByCode, effectiveResellerPriceMinor, resellerBasePriceMinor } from "@/lib/storefront-pricing";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { normalizeGhanaPhone } from "@/lib/phone";
import { getPaymentAdapter } from "@/lib/payments";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { randomBytes } from "node:crypto";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function reference(prefix: string) {
  const bytes = randomBytes(7);
  let value = "";
  for (const byte of bytes) value += REF_ALPHABET[byte % REF_ALPHABET.length];
  return `${prefix}-${value}`;
}

export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ resellerCode?: string; email?: string; items?: Array<{ quoteId?: string; recipientName?: string }> }>(req);
  const reseller = await activeResellerByCode(body.resellerCode?.trim() ?? "");
  if (!reseller) return err("This reseller storefront is unavailable", 404, "reseller_unavailable");
  const requested = Array.isArray(body.items) ? body.items : [];
  if (requested.length < 2 || requested.length > 10) return err("Choose between 2 and 10 bundles", 422);
  const quoteIds = requested.map((item) => item.quoteId?.trim() ?? "");
  if (quoteIds.some((id) => !id) || new Set(quoteIds).size !== quoteIds.length) return err("Refresh the basket and try again", 422, "quote_invalid");

  const quotes = await db.quote.findMany({ where: { id: { in: quoteIds } }, include: { product: true } });
  const byId = new Map(quotes.map((quote) => [quote.id, quote]));
  const ordered = quoteIds.map((id) => byId.get(id));
  if (ordered.some((quote) => !quote || quote.status !== "active" || quote.expiresAt < new Date())) return err("One or more quotes expired - please review prices again", 422, "quote_expired");
  const validQuotes = ordered as NonNullable<(typeof ordered)[number]>[];
  if (validQuotes.some((quote) => !["MTN", "TELECEL", "AIRTELTIGO"].includes(quote.product.network))) return err("Only standard bundles can use bulk checkout", 422);
  const normalizedPhones = validQuotes.map((quote) => normalizeGhanaPhone(quote.customerPhone)).filter((phone): phone is string => Boolean(phone));
  if (normalizedPhones.length !== validQuotes.length) return err("One or more recipient numbers are invalid. Refresh the basket and try again.", 422, "phone_invalid");
  if (new Set(normalizedPhones).size !== normalizedPhones.length) return err("Each recipient number must be different", 422, "duplicate_recipient");

  const lines = [] as Array<{ quote: typeof validQuotes[number]; phone: string; recipientName: string | null; basePriceMinor: number; costMinor: number; supplierId: string }>;
  for (let i = 0; i < validQuotes.length; i++) {
    const quote = validQuotes[i];
    const phone = normalizeGhanaPhone(quote.customerPhone);
    if (!phone) return err("One or more recipient numbers are invalid. Refresh the basket and try again.", 422, "phone_invalid");
    const current = await getCurrentStoreProduct(quote.sku);
    const expected = (await effectiveResellerPriceMinor(reseller.code, quote.sku, current?.priceMinor ?? 0)) ?? null;
    if (!current || !current.upstreamProductId || expected == null || expected !== quote.sellingPriceMinor) return err("A bundle price has changed. Refresh the basket and review the current total.", 409, "price_changed");
    const supplier = await db.supplier.findFirst({ where: { internalCode: "datamart_simple", enabled: true } });
    const mapping = supplier ? await db.supplierCatalogueProduct.findFirst({ where: { supplierId: supplier.id, canonicalSku: quote.sku, availability: "available" } }) : null;
    if (!supplier || !mapping) return err("A selected bundle is temporarily unavailable", 409, "supplier_unavailable");
    lines.push({ quote, phone, recipientName: requested[i].recipientName?.trim().slice(0, 120) || null, basePriceMinor: await resellerBasePriceMinor(quote.sku, current.priceMinor), costMinor: current.costMinor, supplierId: supplier.id });
  }

  const publicReference = reference("DGH-B");
  const email = body.email?.trim() || `bulk_${Date.now()}@dataghmart.com`;
  const totalMinor = lines.reduce((sum, line) => sum + line.quote.sellingPriceMinor, 0);
  try {
    await db.$transaction(async (tx) => {
      const parent = await tx.bulkCheckout.create({ data: { publicReference, resellerId: reseller.id, email, amountMinor: totalMinor, providerReference: publicReference } });
      for (const line of lines) {
        const customer = await tx.customer.upsert({ where: { normalizedPhone: line.phone }, create: { normalizedPhone: line.phone, resellerId: reseller.id, name: line.recipientName }, update: { resellerId: reseller.id, ...(line.recipientName ? { name: line.recipientName } : {}) } });
        const child = await tx.internalOrder.create({ data: { publicReference: reference("DGH"), customerId: customer.id, resellerId: reseller.id, sku: line.quote.sku, network: line.quote.product.network, capacityGb: line.quote.product.capacityGb, recipient: line.phone, sellingPriceMinor: line.quote.sellingPriceMinor, basePriceMinor: line.basePriceMinor, costPriceMinor: line.costMinor, paymentStatus: PAYMENT_STATUS.PAYMENT_PENDING, supplierStatus: SUPPLIER_STATUS.NONE, homeSupplierId: line.supplierId } });
        await tx.bulkCheckoutItem.create({ data: { bulkCheckoutId: parent.id, internalOrderId: child.id, quoteId: line.quote.id, recipientName: line.recipientName } });
        const consumed = await tx.quote.updateMany({ where: { id: line.quote.id, status: "active", expiresAt: { gte: new Date() } }, data: { status: "consumed" } });
        if (consumed.count !== 1) throw new Error("A quote expired during checkout");
      }
    });
  } catch (e) {
    console.error("[checkout/bulk/create] database persistence failed", e instanceof Error ? e.message : e);
    return err("Checkout could not be prepared. Please review prices and try again.", 409, "checkout_not_created");
  }

  let checkoutUrl: string;
  try {
    const checkout = await getPaymentAdapter("paystack").createCheckout({
      orderReference: publicReference,
      providerReference: publicReference,
      email,
      amountMinor: totalMinor,
      currency: "GHS",
      callbackUrl: `${req.nextUrl.origin}/${encodeURIComponent(reseller.username)}/bulk/${encodeURIComponent(publicReference)}`,
      metadata: { bulkReference: publicReference, resellerId: reseller.id, itemCount: lines.length, aggregateAmountMinor: totalMinor },
    });
    checkoutUrl = checkout.checkoutUrl;
  } catch (e) {
    console.error("[checkout/bulk/create] Paystack initialization failed", e instanceof Error ? e.message : e);
    await db.$transaction(async (tx) => {
      const failed = await tx.bulkCheckout.updateMany({ where: { publicReference, paymentStatus: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED } });
      if (!failed.count) return;
      const batch = await tx.bulkCheckout.findUnique({ where: { publicReference }, select: { items: { select: { internalOrderId: true } } } });
      const orderIds = batch?.items.map((item) => item.internalOrderId) ?? [];
      if (orderIds.length) await tx.internalOrder.updateMany({ where: { id: { in: orderIds }, paymentStatus: { in: ["created", "awaiting_payment", PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED } });
    }).catch((failureError) => console.error("[checkout/bulk/create] failed to record initialization failure", failureError instanceof Error ? failureError.message : failureError));
    return err("Secure payment checkout is temporarily unavailable. Review the basket again before trying once more.", 502, "payment_unavailable");
  }

  await db.bulkCheckout.update({ where: { publicReference }, data: { checkoutUrl } }).catch((e) => console.error("[checkout/bulk/create] could not persist checkout URL", e instanceof Error ? e.message : e));
  return ok({ checkoutUrl }, 201);
});
