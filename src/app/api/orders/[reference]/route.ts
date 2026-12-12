import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, withPublic } from "@/lib/api";
import { maskPhone } from "@/lib/phone";
import { orderStage, stageProgress } from "@/lib/state";

/** GET /api/orders/:reference - public order tracking with masked recipient. */
export const GET = withPublic<{ params: Promise<{ reference: string }> }>(async (_req: NextRequest, { params }) => {
  const { reference } = await params;
  const order = await db.internalOrder.findUnique({
    where: { publicReference: decodeURIComponent(reference) },
    include: { actualSupplier: { select: { displayName: true } } },
  });
  if (!order) return err("Order not found", 404);

  const stage = orderStage(order.paymentStatus, order.supplierStatus);
  return ok({
    reference: order.publicReference,
    sku: order.sku,
    network: order.network,
    capacityGb: order.capacityGb,
    amountMinor: order.sellingPriceMinor,
    currency: order.currency,
    recipient: maskPhone(order.recipient),
    paymentStatus: order.paymentStatus,
    supplierStatus: order.supplierStatus,
    stage,
    progress: stageProgress(stage),
    supplierName: order.actualSupplier?.displayName ?? null,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  });
});
