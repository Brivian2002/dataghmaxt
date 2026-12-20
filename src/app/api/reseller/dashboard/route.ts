import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { repairCompletedOrderFinancials, repairMissingResellerProfits } from "@/lib/routing";
import { resellerRealizedOrderLedgerRows } from "@/lib/profit";

/** GET /api/reseller/dashboard - summary metrics for the reseller's own business. */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();
  await repairCompletedOrderFinancials(20, reseller.id).catch(() => null);
  await repairMissingResellerProfits(100, reseller.id).catch(() => null);

  const [customers, orders] = await Promise.all([
    db.customer.count({ where: { resellerId: reseller.id } }),
    db.internalOrder.findMany({ where: { resellerId: reseller.id }, orderBy: { createdAt: "desc" } }),
  ]);
  const completed = orders.filter((order) => order.paymentStatus === "payment_verified" && order.supplierStatus === "completed");
  const [orderEarnings, nonOrderEarnings] = await Promise.all([
    resellerRealizedOrderLedgerRows(reseller.id),
    db.resellerEarningsLedger.aggregate({
      where: { resellerId: reseller.id, orderId: null, status: { in: ["available", "held", "withdrawn"] } },
      _sum: { creditMinor: true, debitMinor: true },
    }),
  ]);

  const grossMinor = completed.reduce((acc, order) => acc + order.sellingPriceMinor, 0);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const monthCompleted = completed.filter((order) => order.createdAt >= monthStart);
  const earningsTotalMinor = orderEarnings.reduce((sum, row) => sum + row.creditMinor - row.debitMinor, 0)
    + (nonOrderEarnings._sum.creditMinor ?? 0) - (nonOrderEarnings._sum.debitMinor ?? 0);

  return ok({
    customers,
    orders: orders.length,
    completedOrders: completed.length,
    pendingOrders: orders.filter((order) => !["completed", "supplier_failed", "cancelled"].includes(order.supplierStatus)).length,
    grossSalesMinor: grossMinor,
    monthSalesMinor: monthCompleted.reduce((acc, order) => acc + order.sellingPriceMinor, 0),
    earningsTotalMinor,
    commissionBp: reseller.commissionBp,
  });
}, ["reseller"]);
