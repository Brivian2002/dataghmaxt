import { db } from "@/lib/db";
import { ok } from "@/lib/api";

/** GET /api/public/products - currently sellable normalized products (section 8). */
export async function GET() {
  const products = await db.product.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }],
    include: { supplierProducts: { where: { availability: "available" } } },
  });

  return ok(
    products.map((p) => ({
      sku: p.sku,
      network: p.network,
      capacityGb: p.capacityGb,
      displayName: p.displayName,
      priceMinor: p.sellingPriceMinor,
      storesAvailable: p.supplierProducts.length,
      lastSyncedAt: p.lastSyncedAt,
    }))
  );
}
