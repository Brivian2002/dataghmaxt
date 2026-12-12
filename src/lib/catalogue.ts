/**
 * Catalogue sync and price quoting (sections 3.3, 3.4).
 */
import { db } from "@/lib/db";
import { getAdapterFor, type SupplierRow } from "@/lib/suppliers";
import { marginMinor } from "@/lib/money";

export async function syncSupplierCatalogue(supplierId: string): Promise<{ synced: number; changes: string[] }> {
  const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) throw new Error("Supplier not found");
  const adapter = getAdapterFor(supplier as SupplierRow);
  const products = await adapter.getCatalogue();

  const changes: string[] = [];
  for (const p of products) {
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
          availability: p.availability,
          syncedAt: new Date(),
        },
      });
      changes.push(`+${p.canonicalSku}`);
    } else {
      if (existing.supplierCostMinor !== p.costMinor || existing.availability !== p.availability) {
        changes.push(`~${p.canonicalSku} cost ${existing.supplierCostMinor}->${p.costMinor} ${existing.availability}->${p.availability}`);
      }
      await db.supplierCatalogueProduct.update({
        where: { id: existing.id },
        data: { supplierCostMinor: p.costMinor, availability: p.availability, syncedAt: new Date(), upstreamProductId: p.upstreamProductId },
      });
    }
  }
  await db.supplier.update({ where: { id: supplierId }, data: { lastHealthyAt: new Date() } });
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
 * because the router picked a different store (section 3.4).
 */
export async function createQuote(sku: string, customerPhone: string): Promise<QuoteResult> {
  const product = await db.product.findUnique({ where: { sku } });
  if (!product || !product.isActive) throw new Error("Product not available");

  const mapping = await db.supplierCatalogueProduct.findFirst({
    where: { canonicalSku: sku, availability: "available" },
    orderBy: { supplierCostMinor: "asc" },
  });
  const estimatedCostMinor = mapping?.supplierCostMinor ?? product.sellingPriceMinor;
  const config = await db.routingConfig.findFirst({ orderBy: { updatedAt: "desc" } });
  const minMarginMinor = config?.minMarginMinor ?? 100;

  if (marginMinor(product.sellingPriceMinor, estimatedCostMinor) < minMarginMinor) {
    throw new Error("Product temporarily unavailable at configured margin");
  }

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const quote = await db.quote.create({
    data: {
      sku,
      customerPhone,
      sellingPriceMinor: product.sellingPriceMinor,
      estimatedCostMinor,
      minMarginMinor,
      cardFeeMinor: 0, // platform absorbs fee by default (section 6.5)
      expiresAt,
    },
  });

  return {
    quoteId: quote.id,
    sku,
    displayName: product.displayName,
    network: product.network,
    capacityGb: product.capacityGb,
    sellingPriceMinor: product.sellingPriceMinor,
    estimatedCostMinor,
    estimatedMarginMinor: marginMinor(product.sellingPriceMinor, estimatedCostMinor),
    cardFeeMinor: 0,
    currency: "GHS",
    expiresAt: expiresAt.toISOString(),
  };
}
