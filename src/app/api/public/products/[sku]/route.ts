import { db } from "@/lib/db";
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
  const product = await db.product.findUnique({
    where: { sku: decodeURIComponent(sku) },
    include: { supplierProducts: { where: { isActive: true, availability: "available", supplier: { enabled: true } } } },
  });
  if (!product || !product.isActive || product.supplierProducts.length === 0) return err("Product not found", 404);

  return ok({
    sku: product.sku,
    network: product.network,
    capacityGb: product.capacityGb,
    displayName: product.displayName,
    priceMinor: product.sellingPriceMinor,
    supplierOffers: product.supplierProducts.map((s) => ({
      storeType: s.network === "YELLO" ? "MTN" : s.network === "TELECEL" ? "Telecel" : "AirtelTigo",
      costMinor: s.supplierCostMinor,
      availability: s.availability,
    })),
  });
}
