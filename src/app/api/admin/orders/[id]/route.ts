import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

const SAFE_PAYMENT_STATUSES = ["created", "awaiting_payment", "payment_failed", "abandoned"];
const SAFE_SUPPLIER_STATUSES = ["none", "cancelled", "supplier_failed"];
const SAFE_INTENT_STATUSES = ["payment_failed", "abandoned"];
const PENDING_AGE_MS = 24 * 60 * 60 * 1000;

export const DELETE = withAuth<{ params: Promise<{ id: string }> }>(async (req: NextRequest, { params, user }) => {
  const { id } = await params;
  const body = await readJson<{ reason?: string }>(req);
  const result = await db.$transaction(async (tx) => {
    const order = await tx.internalOrder.findUnique({ where: { id }, include: { attempts: { select: { status: true } }, intents: { select: { status: true } } } });
    if (!order) return { error: "not_found" as const };
    if (order.adminDeletedAt) return { error: "already_deleted" as const };

    const staleUnpaid = ["created", "awaiting_payment"].includes(order.paymentStatus) && Date.now() - order.createdAt.getTime() >= PENDING_AGE_MS;
    const safePaymentState = ["payment_failed", "abandoned"].includes(order.paymentStatus) || staleUnpaid;
    const safeSupplierState = SAFE_SUPPLIER_STATUSES.includes(order.supplierStatus);
    const safeAttempts = order.attempts.every((attempt) => ["failed", "cancelled"].includes(attempt.status));
    const safePaymentIntents = order.intents.every((intent) => SAFE_INTENT_STATUSES.includes(intent.status));
    if (!safePaymentState || !safeSupplierState || !safeAttempts || !safePaymentIntents) return { error: "not_safe" as const };

    const deleted = await tx.internalOrder.updateMany({
      where: {
        id,
        adminDeletedAt: null,
        paymentStatus: order.paymentStatus,
        supplierStatus: order.supplierStatus,
      },
      data: {
        adminDeletedAt: new Date(),
        adminDeletedBy: user.id,
        adminDeleteReason: body.reason?.trim().slice(0, 500) || "Removed from admin order queue by an administrator",
      },
    });
    if (deleted.count !== 1) return { error: "changed" as const };
    return { error: null, publicReference: order.publicReference, paymentStatus: order.paymentStatus, supplierStatus: order.supplierStatus };
  }, { isolationLevel: "Serializable" });

  if (result.error === "not_found") return err("Order not found", 404, "order_not_found");
  if (result.error === "already_deleted") return err("Order is already removed from the active order list", 409, "already_deleted");
  if (result.error === "changed") return err("Order changed while you were reviewing it. Refresh and try again.", 409, "order_changed");
  if (result.error === "not_safe") return err("Only failed/abandoned orders or unpaid orders older than 24 hours with no active payment or supplier attempt can be removed. Verified, pending, and in-fulfilment records are preserved.", 409, "order_not_safely_removable");

  await writeAudit({
    actorId: user.id,
    action: "order.admin_removed",
    entityType: "internal_order",
    entityId: id,
    newValue: { publicReference: result.publicReference, paymentStatus: result.paymentStatus, supplierStatus: result.supplierStatus, reason: body.reason?.trim() ?? null },
  });
  return ok({ id, removed: true, detail: "Order removed from the active list; financial and fulfilment history is retained." });
}, ["super_admin", "admin"]);
