/**
 * Reseller storefront pricing. Standard bundle prices cannot fall below the
 * higher of the admin agent/base price and the cheapest enabled, available
 * supplier cost. MashUp continues to use its live package price as its floor.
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

/** Cheapest enabled supplier offer per standard SKU, considering available offers only. */
export async function loadEnabledSupplierCostFloors(skus: string[]): Promise<Map<string, number>> {
  const uniqueSkus = [...new Set(skus.filter(Boolean))];
  if (uniqueSkus.length === 0) return new Map();

  const rows = await db.supplierCatalogueProduct.findMany({
    where: {
      canonicalSku: { in: uniqueSkus },
      isActive: true,
      availability: "available",
      supplier: { enabled: true },
    },
    select: { canonicalSku: true, supplierCostMinor: true },
    orderBy: [{ supplierCostMinor: "asc" }, { canonicalSku: "asc" }],
  });
  const floors = new Map<string, number>();
  for (const row of rows) {
    if (!floors.has(row.canonicalSku)) floors.set(row.canonicalSku, row.supplierCostMinor);
  }
  return floors;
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

/** sku -> reseller minimum, with the agent/base price falling back to retail. */
export async function loadResellerBasePrices(): Promise<Map<string, number>> {
  const rows = await db.product.findMany({
    where: { isActive: true },
    select: { sku: true, sellingPriceMinor: true, agentPriceMinor: true },
  });
  const supplierFloors = await loadEnabledSupplierCostFloors(rows.map((product) => product.sku));
  return new Map(rows.map((product) => {
    const adminBase = product.agentPriceMinor != null && product.agentPriceMinor > 0
      ? product.agentPriceMinor
      : product.sellingPriceMinor;
    return [product.sku, Math.max(adminBase, supplierFloors.get(product.sku) ?? 0)];
  }));
}

/** Apply the reseller's customer price over the server-provided minimum. */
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

/** Resolve the reseller minimum used for a standard-bundle order snapshot. */
export async function resellerBasePriceMinor(sku: string, fallbackMinor: number): Promise<number> {
  const product = await db.product.findUnique({ where: { sku }, select: { sellingPriceMinor: true, agentPriceMinor: true } });
  const adminBase = product?.agentPriceMinor != null && product.agentPriceMinor > 0
    ? Math.round(product.agentPriceMinor)
    : Math.round(product?.sellingPriceMinor ?? fallbackMinor);
  const supplierFloors = await loadEnabledSupplierCostFloors([sku]);
  return Math.max(adminBase, supplierFloors.get(sku) ?? 0);
}

/** The reseller storefront checkout price, never below the standard-bundle floor. */
export async function effectiveResellerPriceMinor(resellerCode: string, sku: string, fallbackRetailPriceMinor: number): Promise<number | null> {
  const reseller = await db.reseller.findUnique({ where: { code: resellerCode.trim().toUpperCase() } });
  if (!reseller || reseller.status !== "active") return null;
  const baseMinor = await resellerBasePriceMinor(sku, fallbackRetailPriceMinor);
  const row = await db.resellerPrice.findUnique({ where: { resellerId_sku: { resellerId: reseller.id, sku } } });
  return row ? Math.max(Math.round(row.sellingPriceMinor), baseMinor) : baseMinor;
}

/** Resolve an active reseller row from an attribution code (or null). */
export async function activeResellerByCode(resellerCode: string | null | undefined) {
  if (!resellerCode?.trim()) return null;
  const reseller = await db.reseller.findUnique({ where: { code: resellerCode.trim().toUpperCase() } });
  return reseller && reseller.status === "active" ? reseller : null;
}
