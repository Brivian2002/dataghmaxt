import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";

/** GET /api/reseller/dashboard - summary metrics for the reseller's own business. */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const [customers, orders, earnings] = await Promise.all([
    db.customer.count({ where: { resellerId: reseller.id } }),
    db.internalOrder.findMany({ where: { resellerId: reseller.id }, orderBy: { createdAt: "desc" } }),
    db.resellerEarningsLedger.aggregate({
      where: { resellerId: reseller.id },
      _sum: { creditMinor: true },
    }),
  ]);

  const completed = orders.filter((o) => o.supplierStatus === "completed");
  const grossMinor = completed.reduce((acc, o) => acc + o.sellingPriceMinor, 0);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const monthCompleted = completed.filter((o) => o.createdAt >= monthStart);

  return ok({
    customers,
    orders: orders.length,
    completedOrders: completed.length,
    pendingOrders: orders.filter((o) => !["completed", "supplier_failed", "cancelled"].includes(o.supplierStatus)).length,
    grossSalesMinor: grossMinor,
    monthSalesMinor: monthCompleted.reduce((acc, o) => acc + o.sellingPriceMinor, 0),
    earningsTotalMinor: earnings._sum.creditMinor ?? 0,
    commissionBp: reseller.commissionBp,
  });
}, ["reseller"]);
