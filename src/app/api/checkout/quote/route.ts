import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { createQuote } from "@/lib/catalogue";
import { detectNetwork, normalizeGhanaPhone } from "@/lib/phone";
import { isStockUnavailableMessage, unavailableBundleMessage } from "@/lib/checkout-availability";
import { activeResellerByCode } from "@/lib/storefront-pricing";

/** POST /api/checkout/quote - calculate and persist a price quote (section 3.4). */
export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ sku?: string; phone?: string; resellerCode?: string }>(req);
  const phone = normalizeGhanaPhone(body.phone ?? "");
  if (!phone) return err("Enter a valid Ghana phone number (e.g. 024 123 4567)");

  const product = await db.product.findUnique({ where: { sku: body.sku ?? "" } });
  if (!product) return err("Select a valid data bundle");
  if (!product.isActive) return err(unavailableBundleMessage(product.network), 409, "bundle_unavailable");

  const phoneNetwork = detectNetwork(phone);
  if (phoneNetwork && phoneNetwork !== product.network) {
    return err(`That number is an ${phoneNetwork} line - please choose a ${phoneNetwork} bundle for this recipient.`);
  }

  try {
    const requestedResellerCode = body.resellerCode?.trim() ?? "";
    const reseller = await activeResellerByCode(requestedResellerCode);
    if (requestedResellerCode && !reseller) return err("This reseller storefront is unavailable. Please return to the store and try again.", 404, "reseller_unavailable");
    // resellerCode prices the quote at the agent storefront's published price.
    const quote = await createQuote(product.sku, phone, { resellerCode: body.resellerCode, resellerId: reseller?.id });
    return ok(quote, 201);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Quote failed";
    if (isStockUnavailableMessage(message)) {
      return err(unavailableBundleMessage(product.network), 409, "bundle_unavailable");
    }
    return err(message, 422);
  }
});
