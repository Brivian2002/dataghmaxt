import { NextRequest } from "next/server";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { createQuote } from "@/lib/catalogue";
import { activeResellerByCode } from "@/lib/storefront-pricing";
import { detectNetwork, normalizeGhanaPhone } from "@/lib/phone";
import { db } from "@/lib/db";
import { unavailableBundleMessage } from "@/lib/checkout-availability";

const STANDARD_NETWORKS = new Set(["MTN", "TELECEL", "AIRTELTIGO"]);
const MAX_ITEMS = 10;

export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ storeScope?: "main" | "reseller"; resellerCode?: string; items?: Array<{ sku?: string; phone?: string }> }>(req);
  const resellerCode = body.resellerCode?.trim() ?? "";
  const storeScope = body.storeScope ?? (resellerCode ? "reseller" : null);
  if (storeScope !== "main" && storeScope !== "reseller") return err("Choose a storefront for this bulk checkout", 422, "store_scope_required");
  if (storeScope === "main" && resellerCode) return err("Main-store bulk checkout cannot include reseller attribution", 422, "store_scope_mismatch");
  const reseller = storeScope === "reseller" ? await activeResellerByCode(resellerCode) : null;
  if (storeScope === "reseller" && !reseller) return err("This reseller storefront is unavailable", 404, "reseller_unavailable");
  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length < 2 || items.length > MAX_ITEMS) return err(`Choose between 2 and ${MAX_ITEMS} bundles`, 422);

  try {
    const quotes = [];
    const recipients = new Set<string>();
    for (const item of items) {
      const sku = item.sku?.trim() ?? "";
      const phone = normalizeGhanaPhone(item.phone ?? "");
      if (!sku || !phone) throw new Error("Enter a valid bundle and Ghana recipient number for every line");
      if (recipients.has(phone)) throw new Error("Each recipient number must be different");
      recipients.add(phone);
      const product = await db.product.findUnique({ where: { sku }, select: { network: true, isActive: true } });
      if (!product || !STANDARD_NETWORKS.has(product.network)) throw new Error("Bulk checkout supports standard MTN, Telecel and AirtelTigo bundles only");
      if (!product.isActive) throw new Error(unavailableBundleMessage(product.network));
      const phoneNetwork = detectNetwork(phone);
      if (phoneNetwork && phoneNetwork !== product.network) throw new Error(`That number is an ${phoneNetwork} line - choose a ${phoneNetwork} bundle for this recipient`);
      quotes.push(await createQuote(sku, phone, reseller ? { resellerCode: reseller.code } : undefined));
    }
    const totalMinor = quotes.reduce((sum, quote) => sum + quote.sellingPriceMinor, 0);
    return ok({ items: quotes.map(({ quoteId, sku, displayName, network, capacityGb, sellingPriceMinor, expiresAt }) => ({ quoteId, sku, displayName, network, capacityGb, sellingPriceMinor, expiresAt })), totalMinor, expiresAt: quotes.reduce((latest, quote) => quote.expiresAt > latest ? quote.expiresAt : latest, quotes[0].expiresAt) }, 201);
  } catch (e) {
    return err(e instanceof Error ? e.message : "Could not price this basket", 422);
  }
});
