/**
 * Catalogue sync and price quoting (sections 3.3, 3.4).
 */
import { db } from "@/lib/db";
import { getAdapterFor, type SupplierRow } from "@/lib/suppliers";
import { marginMinor } from "@/lib/money";
import { NETWORK_LABELS } from "@/lib/phone";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { unavailableBundleMessage } from "@/lib/checkout-availability";

const DEFAULT_MARKUP_PERCENT = 10;

function initialRetailPriceMinor(costMinor: number, minMarginMinor: number): number {
  const markupPercent = Number(process.env.PRODUCT_MARKUP_PERCENT ?? DEFAULT_MARKUP_PERCENT);
  const markupMinor = Number.isFinite(markupPercent) && markupPercent >= 0 ? Math.round((costMinor * markupPercent) / 100) : 0;
  return costMinor + Math.max(minMarginMinor, markupMinor);
}

function canonicalNetworkFromSku(sku: string): string {
  return sku.slice(0, sku.lastIndexOf("-"));
}

export async function syncSupplierCatalogue(supplierId: string): Promise<{ synced: number; changes: string[] }> {
  const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) throw new Error("Supplier not found");
  const adapter = getAdapterFor(supplier as SupplierRow);
  const fetchedProducts = await adapter.getCatalogue();

  // A store can expose more than one upstream offer for the same customer-facing
  // network/capacity. Keep the cheapest offer for the canonical mapping.
  const products = [...fetchedProducts.reduce((bySku, product) => {
    const current = bySku.get(product.canonicalSku);
    if (!current || product.costMinor < current.costMinor) bySku.set(product.canonicalSku, product);
    return bySku;
  }, new Map<string, (typeof fetchedProducts)[number]>()).values()];

  const changes: string[] = [];
  const syncedAt = new Date();
  const routingConfig = await db.routingConfig.findFirst({ orderBy: { updatedAt: "desc" } });
  const minMarginMinor = routingConfig?.minMarginMinor ?? 100;
  for (const [index, p] of products.entries()) {
    if (!p.canonicalSku || !Number.isFinite(p.capacityGb) || p.capacityGb <= 0 || !Number.isFinite(p.costMinor) || p.costMinor < 0) {
      continue;
    }

    // SupplierCatalogueProduct requires a canonical Product relation. Create the
    // customer-facing row first for new live offers; preserve existing retail
    // prices on subsequent syncs. The default follows the migrated store's 10%
    // markup policy with the configured minimum gross margin. When the supplier
    // is the existing DataGHmart shop, retailPriceMinor is its live selling price.
    const network = canonicalNetworkFromSku(p.canonicalSku);
    await db.product.upsert({
      where: { sku: p.canonicalSku },
      update: { lastSyncedAt: syncedAt },
      create: {
        sku: p.canonicalSku,
        network,
        capacityGb: p.capacityGb,
        displayName: `${NETWORK_LABELS[network] ?? network} ${p.capacityGb}GB Data Bundle`,
        sellingPriceMinor: p.retailPriceMinor && p.retailPriceMinor > 0 ? p.retailPriceMinor : initialRetailPriceMinor(p.costMinor, minMarginMinor),
        isActive: p.availability === "available",
        sortOrder: index,
        lastSyncedAt: syncedAt,
      },
    });

    const existing = await db.supplierCatalogueProduct.findUnique({
      where: { supplierId_canonicalSku: { supplierId, canonicalSku: p.canonicalSku } },
    });
    if (!existing) {
      await db.supplierCatalogueProduct.create({
        data: {
          supplierId,
          upstreamProductId: p.upstreamProductId,
          canonicalSku: p.canonicalSku,
          network: p.network,
          capacityGb: p.capacityGb,
          supplierCostMinor: p.costMinor,
          isActive: p.isActive !== false,
          availability: p.availability,
          syncedAt,
        },
      });
      changes.push(`+${p.canonicalSku}`);
    } else {
      if (existing.supplierCostMinor !== p.costMinor || existing.isActive !== (p.isActive !== false) || existing.availability !== p.availability) {
        changes.push(`~${p.canonicalSku} cost ${existing.supplierCostMinor}->${p.costMinor} active ${existing.isActive}->${p.isActive !== false} ${existing.availability}->${p.availability}`);
      }
      await db.supplierCatalogueProduct.update({
        where: { id: existing.id },
        data: { supplierCostMinor: p.costMinor, isActive: p.isActive !== false, availability: p.availability, syncedAt, upstreamProductId: p.upstreamProductId },
      });
    }
  }

  // If an upstream offer disappeared, do not keep selling it from a stale row.
  const incomingSkus = products.map((p) => p.canonicalSku).filter(Boolean);
  if (incomingSkus.length > 0) {
    await db.supplierCatalogueProduct.updateMany({
      where: { supplierId, canonicalSku: { notIn: incomingSkus } },
      data: { isActive: false, availability: "unavailable", syncedAt },
    });
  }

  await db.supplier.update({ where: { id: supplierId }, data: { healthStatus: "healthy", lastHealthyAt: syncedAt } });
  return { synced: products.length, changes };
}

export interface QuoteResult {
  quoteId: string;
  sku: string;
  displayName: string;
  network: string;
  capacityGb: number;
  sellingPriceMinor: number;
  estimatedCostMinor: number;
  estimatedMarginMinor: number;
  cardFeeMinor: number;
  currency: "GHS";
  expiresAt: string;
}

/**
 * Create a persisted price-quote snapshot. The customer's price never changes
 * because the router picked a different store (section 3.4). When the quote
 * belongs to an agent storefront (resellerCode), the agent's published price
 * for the SKU replaces the base price - it can only raise the base price.
 */
export async function createQuote(sku: string, customerPhone: string, opts?: { resellerCode?: string; resellerId?: string }): Promise<QuoteResult> {
  const product = await db.product.findUnique({ where: { sku } });
  if (!product) throw new Error("Product not available");
  // Live customer-store price when reachable; otherwise the synced catalogue
  // price captured from the same feed at build/sync time (priceSource
  // "synced-catalogue"). Both keep the customer price aligned with the store.
  const liveProduct = await getCurrentStoreProduct(sku, { requireFreshStock: true, resellerId: opts?.resellerId });
  if (!liveProduct) {
    throw new Error(unavailableBundleMessage(product.network));
  }

  const mapping = await db.supplierCatalogueProduct.findFirst({
    where: {
      canonicalSku: sku,
      isActive: true,
      availability: "available",
      supplier: { enabled: true },
    },
    orderBy: { supplierCostMinor: "asc" },
  });
  const estimatedCostMinor = liveProduct?.costMinor ?? mapping?.supplierCostMinor ?? product.sellingPriceMinor;
  let sellingPriceMinor = liveProduct.priceMinor;
  if (opts?.resellerCode?.trim()) {
    const { effectiveResellerPriceMinor } = await import("@/lib/storefront-pricing");
    const effective = await effectiveResellerPriceMinor(opts.resellerCode, sku, sellingPriceMinor);
    if (effective != null) sellingPriceMinor = effective;
  }
  const config = await db.routingConfig.findFirst({ orderBy: { updatedAt: "desc" } });
  const minMarginMinor = config?.minMarginMinor ?? 100;

  // This is the published customer-store price (including current promotions);
  // preserve it exactly rather than applying the local markup calculation.

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const quote = await db.quote.create({
    data: {
      sku,
      customerPhone,
      sellingPriceMinor,
      estimatedCostMinor,
      minMarginMinor,
      cardFeeMinor: 0, // platform absorbs fee by default (section 6.5)
      expiresAt,
    },
  });

  return {
    quoteId: quote.id,
    sku,
    displayName: liveProduct.displayName,
    network: liveProduct.network,
    capacityGb: liveProduct.capacityGb,
    sellingPriceMinor,
    estimatedCostMinor,
    estimatedMarginMinor: marginMinor(sellingPriceMinor, estimatedCostMinor),
    cardFeeMinor: 0,
    currency: "GHS",
    expiresAt: expiresAt.toISOString(),
  };
}
