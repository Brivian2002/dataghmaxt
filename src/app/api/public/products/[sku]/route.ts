import { err, ok } from "@/lib/api";
import { getCurrentStoreProduct } from "@/lib/current-store";
import { NextRequest } from "next/server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const live = await getCurrentStoreProduct(decodeURIComponent(sku));
  if (live) {
    return ok({
      sku: live.sku,
      network: live.network,
      capacityGb: live.capacityGb,
      displayName: live.displayName,
      priceMinor: live.priceMinor,
      originalPriceMinor: live.originalPriceMinor,
      isOnSale: live.isOnSale,
      supplierOffers: [{ storeType: "current_store", costMinor: live.costMinor, availability: "available" }],
    });
  }
  // getCurrentStoreProduct already handles the safe synced fallback and the
  // global network switch; a second DB fallback could bypass both decisions.
  return err("Product not found", 404);
}
