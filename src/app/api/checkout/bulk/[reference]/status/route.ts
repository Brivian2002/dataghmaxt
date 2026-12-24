import { NextRequest } from "next/server";
import { err, ok, withPublic } from "@/lib/api";
import { db } from "@/lib/db";
import { maskPhone } from "@/lib/phone";
import { refreshPaidOrderStatus } from "@/lib/routing";

export const GET = withPublic<{ params: Promise<{ reference: string }> }>(async (_req: NextRequest, { params }) => {
  const reference = decodeURIComponent((await params).reference);
  const bulk = await db.bulkCheckout.findUnique({ where: { publicReference: reference }, include: { reseller: { select: { username: true, storeName: true } }, items: { orderBy: { createdAt: "asc" }, include: { internalOrder: { include: { actualSupplier: { select: { displayName: true } } } } } } } });
  if (!bulk) return err("Bulk checkout not found", 404);
  await Promise.all(bulk.items.map((item) => refreshPaidOrderStatus(item.internalOrder.publicReference).catch(() => undefined)));
  const fresh = await db.bulkCheckout.findUnique({ where: { id: bulk.id }, include: { reseller: { select: { username: true, storeName: true } }, items: { orderBy: { createdAt: "asc" }, include: { internalOrder: { include: { actualSupplier: { select: { displayName: true } } } } } } } });
  if (!fresh) return err("Bulk checkout not found", 404);
  return ok({ reference: fresh.publicReference, amountMinor: fresh.amountMinor, currency: fresh.currency, paymentStatus: fresh.paymentStatus, fulfilmentStatus: fresh.fulfilmentStatus, expiresAt: null, store: fresh.reseller, items: fresh.items.map(({ internalOrder: order, recipientName }) => ({ reference: order.publicReference, sku: order.sku, network: order.network, capacityGb: order.capacityGb, amountMinor: order.sellingPriceMinor, recipient: maskPhone(order.recipient), recipientName, paymentStatus: order.paymentStatus, supplierStatus: order.supplierStatus, supplierName: order.actualSupplier?.displayName ?? null, createdAt: order.createdAt, updatedAt: order.updatedAt })) , autoRefresh: fresh.paymentStatus !== "payment_failed" && fresh.paymentStatus !== "refunded" && fresh.items.some(({ internalOrder: order }) => !["completed", "cancelled"].includes(order.supplierStatus)) });
});
