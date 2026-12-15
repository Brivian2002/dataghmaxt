import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { parseGHS } from "@/lib/money";

/**
 * Reseller profit engine (Part 2): storefront price = base price + profit.
 * GET  -> every active bundle with its base price and this reseller's
 *         storefront override + profit.
 * PUT  -> set or reset per-SKU storefront prices. A storefront price below
 *         the base price is rejected - the reseller's margin funds their
 *         commission, so selling at a loss is not allowed.
 */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const [baseRows, overrides] = await Promise.all([
    db.product.findMany({ where: { isActive: true }, orderBy: [{ network: "asc" }, { capacityGb: "asc" }] }),
    db.resellerPrice.findMany({ where: { resellerId: reseller.id } }),
  ]);
  const bySku = new Map(overrides.map((o) => [o.sku, o.sellingPriceMinor]));
  return ok({
    commissionBp: reseller.commissionBp,
    rows: baseRows.map((p) => {
      const storeMinor = bySku.get(p.sku) ?? p.sellingPriceMinor;
      return {
        sku: p.sku,
        network: p.network,
        capacityGb: p.capacityGb,
        displayName: p.displayName,
        baseMinor: p.sellingPriceMinor,
        storeMinor,
        profitMinor: storeMinor - p.sellingPriceMinor,
        isCustom: bySku.has(p.sku),
      };
    }),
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
    if (!product || !product.isActive) return err(`Unknown bundle ${sku}`, 422, "unknown_sku");

    if (item.price === null || item.price === "") {
      await db.resellerPrice.deleteMany({ where: { resellerId: reseller.id, sku } });
      results.push({ sku, action: "reset" });
      continue;
    }

    // Accept whole-cedi strings ("15") or decimal ("15.50") or pesewas ints.
    const minor = typeof item.price === "number" ? Math.round(item.price) : parseGHS(String(item.price));
    if (minor === null || minor <= 0) return err(`Invalid price for ${sku}`, 422, "invalid_price");
    if (minor < product.sellingPriceMinor) {
      return err(`${sku}: storefront price cannot be below the GHC ${(product.sellingPriceMinor / 100).toFixed(2)} base price`, 422, "below_base");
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
