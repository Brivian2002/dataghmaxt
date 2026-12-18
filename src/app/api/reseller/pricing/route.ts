import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { parseGHS } from "@/lib/money";
import { fetchMashupPackages } from "@/lib/current-store";
import { mashupSku } from "@/lib/storefront-pricing";

/**
 * Reseller profit engine (Part 2): storefront price = base price + profit.
 * GET  -> every active bundle with its admin agent/base price and this reseller's
 *         storefront override + profit.
 * PUT  -> set or reset per-SKU storefront prices. A storefront price below
 *         the base price is rejected - the reseller's margin funds their
 *         commission, so selling at a loss is not allowed.
 */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const [baseRows, mashupRows, overrides] = await Promise.all([
    db.product.findMany({ where: { isActive: true }, orderBy: [{ network: "asc" }, { capacityGb: "asc" }] }),
    fetchMashupPackages(),
    db.resellerPrice.findMany({ where: { resellerId: reseller.id } }),
  ]);
  const bySku = new Map(overrides.map((o) => [o.sku, o.sellingPriceMinor]));
  const standardRows = baseRows.map((p) => {
    const baseMinor = p.agentPriceMinor != null && p.agentPriceMinor > 0 ? p.agentPriceMinor : p.sellingPriceMinor;
    const storeMinor = Math.max(bySku.get(p.sku) ?? baseMinor, baseMinor);
    return { sku: p.sku, network: p.network, capacityGb: p.capacityGb, displayName: p.displayName, baseMinor, storeMinor, profitMinor: storeMinor - baseMinor, isCustom: bySku.has(p.sku) };
  });
  const mashupPriceRows = mashupRows.map((offer) => {
    const sku = mashupSku(offer.dataMb);
    const baseMinor = offer.priceMinor;
    const storeMinor = Math.max(bySku.get(sku) ?? baseMinor, baseMinor);
    return { sku, network: "MASHUP", capacityGb: offer.dataMb / 1024, displayName: offer.title, baseMinor, storeMinor, profitMinor: storeMinor - baseMinor, isCustom: bySku.has(sku) };
  });
  return ok({
    commissionBp: reseller.commissionBp,
    rows: [...standardRows, ...mashupPriceRows],
  });
});

export const PUT = withAuth(async (req: NextRequest, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();
  if (reseller.status !== "active") return err("Account pending approval - pricing unlocks after activation", 403, "pending_approval");

  const body = await readJson<{ prices?: Array<{ sku?: string; price?: string | number | null }> }>(req);
  const prices = Array.isArray(body.prices) ? body.prices : [];
  if (prices.length === 0) return err("No price changes submitted");

  const results: Array<{ sku: string; action: string }> = [];
  for (const item of prices) {
    const sku = String(item.sku ?? "");
    if (!sku) continue;
    const product = await db.product.findUnique({ where: { sku } });
    const mashup = sku.startsWith("MTN-MASHUP-") ? (await fetchMashupPackages()).find((offer) => mashupSku(offer.dataMb) === sku) : null;
    if ((!product || !product.isActive) && !mashup) return err(`Unknown bundle ${sku}`, 422, "unknown_sku");

    if (item.price === null || item.price === "") {
      await db.resellerPrice.deleteMany({ where: { resellerId: reseller.id, sku } });
      results.push({ sku, action: "reset" });
      continue;
    }

    // Accept whole-cedi strings ("15") or decimal ("15.50") or pesewas ints.
    const minor = typeof item.price === "number" ? Math.round(item.price) : parseGHS(String(item.price));
    if (minor === null || minor <= 0) return err(`Invalid price for ${sku}`, 422, "invalid_price");
    const baseMinor = mashup ? mashup.priceMinor : (product!.agentPriceMinor != null && product!.agentPriceMinor > 0 ? product!.agentPriceMinor : product!.sellingPriceMinor);
    if (minor < baseMinor) {
      return err(`${sku}: storefront price cannot be below the GHC ${(baseMinor / 100).toFixed(2)} agent/base price`, 422, "below_base");
    }
    await db.resellerPrice.upsert({
      where: { resellerId_sku: { resellerId: reseller.id, sku } },
      update: { sellingPriceMinor: minor },
      create: { resellerId: reseller.id, sku, sellingPriceMinor: minor },
    });
    results.push({ sku, action: "set" });
  }
  return ok({ updated: results }, 200);
});
