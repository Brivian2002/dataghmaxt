/**
 * Reseller storefront pricing: applies each agent's ResellerPrice overrides
 * on top of the live catalogue. A custom price can only RAISE the base price
 * (the margin the agent earns); lower values fall back to the base so a stale
 * row can never sell below platform cost.
 */
import { db } from "@/lib/db";
import type { StorefrontProduct } from "@/lib/current-store";

/** sku -> sellingPriceMinor for one reseller. */
export async function loadResellerPrices(resellerId: string): Promise<Map<string, number>> {
  try {
    const rows = await db.resellerPrice.findMany({ where: { resellerId } });
    return new Map(rows.map((r) => [r.sku, r.sellingPriceMinor]));
  } catch {
    return new Map();
  }
}

/** Apply the agent's price to one catalogue row (only raises the price). */
export function applyResellerPrice<T extends { sku: string; priceMinor: number }>(product: T, prices: Map<string, number>): T & { originalPriceMinor: number | null } {
  const custom = prices.get(product.sku);
  if (custom == null || custom <= product.priceMinor) {
    return { ...product, originalPriceMinor: (product as { originalPriceMinor?: number | null }).originalPriceMinor ?? null };
  }
  return {
    ...product,
    priceMinor: custom,
    originalPriceMinor: product.priceMinor,
  };
}

/**
 * The price a checkout must charge for `sku` bought via `resellerCode`:
 * the agent's storefront price when set, otherwise the base price.
 * Returns null when the code is unknown/inactive (caller falls back to base).
 */
export async function effectiveResellerPriceMinor(resellerCode: string, sku: string, basePriceMinor: number): Promise<number | null> {
  const reseller = await db.reseller.findUnique({ where: { code: resellerCode.trim().toUpperCase() } });
  if (!reseller || reseller.status !== "active") return null;
  const row = await db.resellerPrice.findUnique({
    where: { resellerId_sku: { resellerId: reseller.id, sku } },
  });
  if (!row) return null;
  return Math.max(Math.round(row.sellingPriceMinor), basePriceMinor);
}

/** Resolve an active reseller row from an attribution code (or null). */
export async function activeResellerByCode(resellerCode: string | null | undefined) {
  if (!resellerCode?.trim()) return null;
  const reseller = await db.reseller.findUnique({ where: { code: resellerCode.trim().toUpperCase() } });
  return reseller && reseller.status === "active" ? reseller : null;
}
