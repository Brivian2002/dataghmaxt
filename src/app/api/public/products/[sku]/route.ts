import { db } from "@/lib/db";
import { err, ok } from "@/lib/api";
import { NextRequest } from "next/server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const product = await db.product.findUnique({
    where: { sku: decodeURIComponent(sku) },
    include: { supplierProducts: { where: { availability: "available", supplier: { enabled: true } } } },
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
