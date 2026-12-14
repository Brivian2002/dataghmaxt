import { ok } from "@/lib/api";
import { getStorefrontCatalogue } from "@/lib/current-store";

/** GET /api/public/products - currently sellable normalized products (section 8). */
export async function GET() {
  const products = await getStorefrontCatalogue();

  return ok(
    products.map((p) => ({
      sku: p.sku,
      network: p.network,
      capacityGb: p.capacityGb,
      displayName: p.displayName,
      priceMinor: p.priceMinor,
      storesAvailable: 1,
      lastSyncedAt: new Date().toISOString(),
    }))
  );
}
