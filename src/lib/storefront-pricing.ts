/**
 * Reseller storefront pricing: the admin-assigned agent rate is the reseller's
 * base cost. A reseller may publish a higher customer-facing price and keeps
 * the difference as margin; the public retail price remains the main store's
 * price and is never used as the reseller floor when an agent rate exists.
 */
import { db } from "@/lib/db";
import type { StorefrontProduct } from "@/lib/current-store";

/** Stable synthetic SKU used for reseller pricing of a MashUp data-size offer. */
export function mashupSku(dataMb: number): string {
  return `MTN-MASHUP-${Math.round(dataMb)}MB`;
}

/** sku -> reseller storefront price for one reseller. */
export async function loadResellerPrices(resellerId: string): Promise<Map<string, number>> {
  try {
    const rows = await db.resellerPrice.findMany({ where: { resellerId } });
    return new Map(rows.map((r) => [r.sku, r.sellingPriceMinor]));
  } catch {
    return new Map();
  }
}

/** Apply reseller prices to MashUp offers using the same base + markup rule. */
export function applyResellerMashupPrice<T extends { dataMb: number; priceMinor: number }>(offer: T, prices: Map<string, number>): T {
  const custom = prices.get(mashupSku(offer.dataMb));
  return custom != null && custom >= offer.priceMinor ? { ...offer, priceMinor: custom } : offer;
}

/** Resolve a reseller's effective MashUp price on the server. */
export async function effectiveResellerMashupPriceMinor(resellerCode: string, dataMb: number, fallbackMinor: number): Promise<number | null> {
  const reseller = await db.reseller.findUnique({ where: { code: resellerCode.trim().toUpperCase() }, select: { id: true, status: true } });
  if (!reseller || reseller.status !== "active") return null;
  const row = await db.resellerPrice.findUnique({ where: { resellerId_sku: { resellerId: reseller.id, sku: mashupSku(dataMb) } } });
  return row ? Math.max(Math.round(row.sellingPriceMinor), Math.round(fallbackMinor)) : Math.round(fallbackMinor);
}

/** sku -> admin agent/base price, falling back to canonical retail price. */
export async function loadResellerBasePrices(): Promise<Map<string, number>> {
  try {
    const rows = await db.product.findMany({ where: { isActive: true }, select: { sku: true, sellingPriceMinor: true, agentPriceMinor: true } });
    return new Map(rows.map((p) => [p.sku, p.agentPriceMinor != null && p.agentPriceMinor > 0 ? p.agentPriceMinor : p.sellingPriceMinor]));
  } catch {
    return new Map();
  }
}

/** Apply the reseller's customer price over the admin agent/base price. */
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
 * Resolve the admin agent/base price used for a reseller order snapshot.
 */
export async function resellerBasePriceMinor(sku: string, fallbackMinor: number): Promise<number> {
  const product = await db.product.findUnique({ where: { sku }, select: { sellingPriceMinor: true, agentPriceMinor: true } });
  return product?.agentPriceMinor != null && product.agentPriceMinor > 0
    ? Math.round(product.agentPriceMinor)
    : Math.round(product?.sellingPriceMinor ?? fallbackMinor);
}

/** The reseller storefront price for checkout, never below the admin agent/base price. */
export async function effectiveResellerPriceMinor(resellerCode: string, sku: string, fallbackRetailPriceMinor: number): Promise<number | null> {
  const reseller = await db.reseller.findUnique({ where: { code: resellerCode.trim().toUpperCase() } });
  if (!reseller || reseller.status !== "active") return null;
  const baseMinor = await resellerBasePriceMinor(sku, fallbackRetailPriceMinor);
  const row = await db.resellerPrice.findUnique({
    where: { resellerId_sku: { resellerId: reseller.id, sku } },
  });
  return row ? Math.max(Math.round(row.sellingPriceMinor), baseMinor) : baseMinor;
}

/** Resolve an active reseller row from an attribution code (or null). */
export async function activeResellerByCode(resellerCode: string | null | undefined) {
  if (!resellerCode?.trim()) return null;
  const reseller = await db.reseller.findUnique({ where: { code: resellerCode.trim().toUpperCase() } });
  return reseller && reseller.status === "active" ? reseller : null;
}
