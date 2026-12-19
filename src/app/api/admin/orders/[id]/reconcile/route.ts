import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { fulfilPaidOrder, reconcileOutstandingOrders } from "@/lib/routing";
import { writeAudit } from "@/lib/audit";

/**
 * POST /api/admin/orders/:id/reconcile - manually request reconciliation of
 * unresolved supplier attempts for one order (section 8).
 */
export const POST = withAuth<{ params: Promise<{ id: string }> }>(async (_req, { params, user }) => {
  const { id } = await params;
  const order = await db.internalOrder.findUnique({ where: { id } });
  if (!order) return err("Order not found", 404);

  const attempts = await db.supplierOrderAttempt.findMany({
    where: { internalOrderId: id, status: { in: ["ambiguous", "duplicate_pending", "submitted"] } },
    orderBy: { submittedAt: "asc" },
  });
  if (attempts.length === 0) {
    if (order.paymentStatus === "payment_verified" && order.supplierStatus === "dispatch_pending") {
      const fulfilment = await fulfilPaidOrder(order.id);
      await writeAudit({ actorId: user.id, action: "order.dispatch_retry", entityType: "internal_order", entityId: id, newValue: fulfilment });
      return ok({ processed: 1, note: `Dispatch retry: ${fulfilment.outcome}${"reason" in fulfilment ? ` — ${fulfilment.reason}` : ""}`, fulfilment });
    }
    // Nothing unresolved on the supplier side: offer the refund path if applicable.
    return ok({ processed: 0, note: "No unresolved supplier attempts for this order" });
  }

  const result = await reconcileOutstandingOrders(5);
  await writeAudit({ actorId: user.id, action: "order.reconcile", entityType: "internal_order", entityId: id, newValue: result });
  return ok(result);
}, ["super_admin", "admin"]);
