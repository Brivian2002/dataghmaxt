import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { parseGHS } from "@/lib/money";
import { fetchMashupPackages } from "@/lib/current-store";
import { loadEnabledSupplierCostFloors, mashupSku } from "@/lib/storefront-pricing";

/**
 * GET  -> every active bundle with the server-computed minimum, storefront
 *         override and margin.
 * PUT  -> set/reset per-SKU prices; standard bundles are blocked below both
 *         the admin/base price and cheapest enabled available supplier cost.
 * MashUp remains floored only by its current package price.
 */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const [baseRows, mashupRows, overrides] = await Promise.all([
    db.product.findMany({ where: { isActive: true }, orderBy: [{ network: "asc" }, { capacityGb: "asc" }] }),
    fetchMashupPackages({ resellerId: reseller.id }),
    db.resellerPrice.findMany({ where: { resellerId: reseller.id } }),
  ]);
  const supplierFloors = await loadEnabledSupplierCostFloors(baseRows.map((product) => product.sku));
  const bySku = new Map(overrides.map((override) => [override.sku, override.sellingPriceMinor]));
  const standardRows = baseRows.map((product) => {
    const adminBase = product.agentPriceMinor != null && product.agentPriceMinor > 0 ? product.agentPriceMinor : product.sellingPriceMinor;
    const baseMinor = Math.max(adminBase, supplierFloors.get(product.sku) ?? 0);
    const storeMinor = Math.max(bySku.get(product.sku) ?? baseMinor, baseMinor);
    return { sku: product.sku, network: product.network, capacityGb: product.capacityGb, displayName: product.displayName, baseMinor, storeMinor, profitMinor: storeMinor - baseMinor, isCustom: bySku.has(product.sku) };
  });
  const mashupPriceRows = mashupRows.map((offer) => {
    const sku = mashupSku(offer.dataMb);
    const baseMinor = offer.priceMinor;
    const storeMinor = Math.max(bySku.get(sku) ?? baseMinor, baseMinor);
    return { sku, network: "MASHUP", capacityGb: offer.dataMb / 1024, displayName: offer.title, baseMinor, storeMinor, profitMinor: storeMinor - baseMinor, isCustom: bySku.has(sku) };
  });
  return ok({ commissionBp: reseller.commissionBp, rows: [...standardRows, ...mashupPriceRows] });
});

export const PUT = withAuth(async (req: NextRequest, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();
  if (reseller.status !== "active") return err("Account pending approval - pricing unlocks after activation", 403, "pending_approval");

  const body = await readJson<{ prices?: Array<{ sku?: string; price?: string | number | null }> }>(req);
  const prices = Array.isArray(body.prices) ? body.prices : [];
  if (prices.length === 0) return err("No price changes submitted");
  const standardSkus = prices.map((item) => String(item.sku ?? "").trim()).filter((sku) => sku && !sku.startsWith("MTN-MASHUP-"));
  const supplierFloors = await loadEnabledSupplierCostFloors(standardSkus);
  const results: Array<{ sku: string; action: string }> = [];

  for (const item of prices) {
    const sku = String(item.sku ?? "").trim();
    if (!sku) continue;
    const product = await db.product.findUnique({ where: { sku } });
    const mashup = sku.startsWith("MTN-MASHUP-") ? (await fetchMashupPackages({ resellerId: reseller.id })).find((offer) => mashupSku(offer.dataMb) === sku) : null;
    if ((!product || !product.isActive) && !mashup) return err(`Unknown bundle ${sku}`, 422, "unknown_sku");

    if (item.price === null || item.price === "") {
      await db.resellerPrice.deleteMany({ where: { resellerId: reseller.id, sku } });
      results.push({ sku, action: "reset" });
      continue;
    }

    // Accept whole-cedi strings ("15") or decimal ("15.50") or pesewas ints.
    const minor = typeof item.price === "number" ? Math.round(item.price) : parseGHS(String(item.price));
    if (minor === null || minor <= 0) return err(`Invalid price for ${sku}`, 422, "invalid_price");
    const adminBase = product?.agentPriceMinor != null && product.agentPriceMinor > 0
      ? product.agentPriceMinor
      : product?.sellingPriceMinor ?? 0;
    const baseMinor = mashup ? mashup.priceMinor : Math.max(adminBase, supplierFloors.get(sku) ?? 0);
    if (minor < baseMinor) {
      return err(`${sku}: storefront price cannot be below the GHC ${(baseMinor / 100).toFixed(2)} minimum price`, 422, "below_base");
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
